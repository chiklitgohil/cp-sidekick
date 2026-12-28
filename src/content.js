// Problem-page content script: one button, one click.
// Click -> read the problem -> build the prompt from saved settings ->
// copy it (backup) -> open the AI chat, which fills itself in (providerContent.js),
// or for Google AI Mode, open it with the prompt in the URL.
//
// Works on single-page apps (LeetCode): the URL is watched, and the button is
// shown, hidden and re-checked whenever it changes.
//
// The button adapts to the site's theme: it reads the actual background color
// behind it, so it stays visible on light pages, dark modes and Dark Reader.
(function () {
  const NS = globalThis.CPSidekick;
  if (!NS?.platforms || !NS.buildPrompt || !NS.settings || !NS.providers || !NS.sendMessage) return;

  // ---- Page theme detection (pure helpers, exported for tests) ----

  const parseColor = (value) => {
    const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i.exec(value || "");
    if (!match) return null;
    let alpha = match[4] === undefined ? 1 : parseFloat(match[4]);
    if (String(match[4]).endsWith("%")) alpha /= 100;
    return { r: +match[1], g: +match[2], b: +match[3], a: alpha };
  };

  // WCAG relative luminance, 0 (black) .. 1 (white).
  const luminance = ({ r, g, b }) => {
    const channel = (v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };

  const DARK_THRESHOLD = 0.4;

  // First mostly-opaque background color on el or its ancestors.
  const backgroundOf = (el, win) => {
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const color = parseColor(win.getComputedStyle(node).backgroundColor);
      if (color && color.a >= 0.5) return color;
    }
    return null;
  };

  const detectPageTheme = (doc = document, win = window, ownButton = null) => {
    let color = null;

    // What is actually painted where the button sits (bottom-right corner).
    if (typeof doc.elementsFromPoint === "function") {
      const x = Math.max(0, win.innerWidth - 60);
      const y = Math.max(0, win.innerHeight - 30);
      const behind = doc.elementsFromPoint(x, y).find((el) => el !== ownButton && !ownButton?.contains(el));
      if (behind) color = backgroundOf(behind, win);
    }
    if (!color) color = backgroundOf(doc.body, win) || backgroundOf(doc.documentElement, win);
    if (!color) {
      const prefersDark = win.matchMedia?.("(prefers-color-scheme: dark)").matches;
      return prefersDark ? "on-dark" : "on-light";
    }
    return luminance(color) < DARK_THRESHOLD ? "on-dark" : "on-light";
  };

  NS._contentTest = { parseColor, luminance, detectPageTheme };
  if (NS._contentTestOnly) return;

  // ---- Button ----

  if (document.getElementById("cp-sidekick-button")) return;

  const MESSAGE_MS = 4000;

  // Why Debug / Refine couldn't attach the user's code, shown on the button after
  // opening, only when the cause isn't visible: the chat's empty "My code:" line already
  // says to paste.
  const ATTACH_NOTES = {
    "not-signed-in": "sign in to attach your code",
    off: "attaching your code is off in settings"
  };
  const URL_POLL_MS = 1000;

  let settings = { ...NS.settings.DEFAULTS };
  let platform = null;
  let currentUrl = "";
  // Contest check result: false (fine), "live", "virtual", or "unknown" (couldn't check:
  // the button offers a retry and stays off until the check succeeds).
  let contestState = false;
  // This problem's clock and "try first" state (tryFirst.js): time spent, paused,
  // unlocked by a submission, and which modes were asked.
  const NO_LOCK = { key: null, firstSeen: undefined, spentMs: 0, lastTick: undefined, paused: false, unlocked: false, modes: {} };
  let lock = { ...NO_LOCK };
  let logForm = null; // the open "Log this problem" form, if any
  let busy = false;
  let messageTimer = null;

  const findPlatform = (url) => Object.values(NS.platforms).find((p) => p.matches(url)) || null;

  // Split button, fixed in the bottom-right corner:
  //   [ Hint · Claude | ▾ ]   main part: ask now (one click, as always)
  //                           ▾: menu of help modes; picking one asks right away in that
  //                              mode and keeps it as the new default.
  const root = document.createElement("div");
  root.id = "cp-sidekick";
  root.dataset.theme = "on-light";

  const button = document.createElement("button");
  button.id = "cp-sidekick-button";
  button.className = "cp-sidekick-main";
  button.type = "button";

  const label = document.createElement("span");
  label.className = "cp-sidekick-label";
  button.appendChild(label);

  const toggle = document.createElement("button");
  toggle.className = "cp-sidekick-toggle";
  toggle.type = "button";
  toggle.textContent = "▾";
  toggle.setAttribute("aria-label", "Choose how it should help");
  toggle.setAttribute("aria-haspopup", "menu");
  toggle.setAttribute("aria-expanded", "false");

  const menu = document.createElement("div");
  menu.className = "cp-sidekick-menu";
  menu.setAttribute("role", "menu");
  menu.hidden = true;

  const bar = document.createElement("div");
  bar.className = "cp-sidekick-bar";
  bar.append(button, toggle);

  // Timer pill, left of the button: time spent on this problem (while it's open,
  // added up across visits). Click to pause or resume. Left, not above (the ▾ menu
  // opens upward) or inside (the label is busy enough): the row is pinned to the
  // right, so the button never moves as the pill appears or grows.
  const timer = document.createElement("button");
  timer.type = "button";
  timer.className = "cp-sidekick-timer";
  timer.hidden = true;

  const row = document.createElement("div");
  row.className = "cp-sidekick-row";
  row.append(timer, bar);
  root.append(menu, row);

  const aiName = () => NS.providers.buttonName(settings.provider);

  // How Solution unlocks here: "submit" needs a judge that can check your submissions
  // (Codeforces, AtCoder, LeetCode); on the others the time rule applies.
  // The mode in use: the saved one if it's switched on, else the first one that is.
  const currentMode = () => NS.pickEnabled(settings.mode);
  const modeName = (mode) => NS.modeFor(mode).short;

  const lockRule = () => (settings.solutionUnlock === "submit" && platform?.latestSubmission ? "submit" : "time");
  // Milliseconds until Solution unlocks by time (0 = available).
  const spentMs = () => (NS.tryFirst ? NS.tryFirst.liveSpentMs(lock) : 0);
  const solutionLockMs = () =>
    NS.tryFirst
      ? NS.tryFirst.remainingMs({ spentMs: spentMs(), minutes: settings.solutionLockMinutes, unlocked: lock.unlocked })
      : 0;
  const lockMinutes = () => NS.tryFirst.minutesLeft(solutionLockMs());
  // Solution, and any of your own buttons marked "Lock until I've tried".
  const isLocked = (mode) => {
    if (!NS.modeFor(mode)?.locked || !NS.tryFirst || lock.unlocked) return false;
    return lockRule() === "submit" || solutionLockMs() > 0;
  };
  const lockedFor = () => (lockRule() === "submit" ? "until your first submission" : `for ${lockMinutes()} more min`);

  const updateTimer = () => {
    const show = Boolean(platform && NS.tryFirst && Number.isFinite(lock.firstSeen));
    timer.hidden = !show;
    if (show) {
      const elapsed = NS.tryFirst.formatElapsed(spentMs());
      timer.textContent = `${lock.paused ? "⏸" : "⏱"} ${elapsed}`;
      timer.dataset.paused = String(lock.paused);
      timer.setAttribute("aria-pressed", String(lock.paused));
      timer.setAttribute("aria-label", `${elapsed} spent on this problem${lock.paused ? ", paused" : ""}. Click to ${lock.paused ? "resume" : "pause"}.`);
      timer.title = lock.paused
        ? "Timer paused. Click to resume."
        : "Time spent on this problem: counts while it's open, across visits. Click to pause.";
    }
  };

  const CONTEST_OFF = {
    live: ["AI off: contest is live", "CP Sidekick is off while this contest is running. Please follow the contest's rules."],
    virtual: ["AI off: virtual contest running", "CP Sidekick is off while your virtual participation in this contest is running."]
  };

  const render = () => {
    root.hidden = !platform;
    if (!platform) closeMenu();
    updateTimer();
    if (messageTimer) return;
    root.removeAttribute("data-locked");
    if (CONTEST_OFF[contestState]) {
      closeMenu();
      [label.textContent, button.title] = CONTEST_OFF[contestState];
      button.disabled = true;
      toggle.disabled = true;
      return;
    }
    if (contestState === "unknown") {
      // Fail closed: no asking until we know the contest isn't live. Clicking retries.
      closeMenu();
      label.textContent = "Can't check contest status · Retry";
      button.title = "CP Sidekick couldn't check whether this contest is running, so it's off for now. Click to check again.";
      button.disabled = false;
      toggle.disabled = true;
      return;
    }
    button.disabled = false;
    toggle.disabled = false;
    const mode = currentMode();
    if (isLocked(mode)) {
      root.dataset.locked = "true";
      const name = modeName(mode);
      label.textContent = lockRule() === "submit" ? `🔒 ${name} · submit first` : `🔒 ${name} · ${lockMinutes()} min`;
      button.title =
        lockRule() === "submit"
          ? `${name} unlocks after your first submission for this problem. Already submitted? Click to check. Use ▾ for a hint meanwhile.`
          : `${name} unlocks after ${settings.solutionLockMinutes} minutes on this problem. Use ▾ for a hint meanwhile.`;
      return;
    }
    label.textContent = NS.buttonLabel(mode, aiName());
    button.title = `Ask ${NS.providers.get(settings.provider).label} (${NS.modeFor(mode).label}). Use ▾ to pick another mode.`;
  };

  // ---- Mode menu ----

  const menuItems = () => Array.from(menu.querySelectorAll("[role='menuitemradio']"));

  // The ⚙ settings icon (same drawing as the popup's and settings page's).
  const SVG = "http://www.w3.org/2000/svg";
  const GEAR_PATH =
    "M19.14 12.94a7.07 7.07 0 0 0 .06-.94 7.07 7.07 0 0 0-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.65 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.12.22.38.3.6.22l2.39-.96c.5.38 1.04.7 1.63.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.63-.94l2.39.96c.22.08.48 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z";
  const gearIcon = () => {
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", GEAR_PATH);
    path.setAttribute("fill", "currentColor");
    svg.appendChild(path);
    return svg;
  };

  function closeMenu({ focusToggle = false } = {}) {
    if (menu.hidden) return;
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (focusToggle) toggle.focus();
  }

  const buildMenu = () => {
    const current = currentMode();
    menu.replaceChildren();

    const heading = document.createElement("div");
    heading.className = "cp-sidekick-menu-heading";
    heading.textContent = `Ask ${aiName()} to…`;
    menu.appendChild(heading);

    // The modes switched on, in the user's order. Keys 1-9 pick them while the menu is open.
    NS.enabledModes().forEach((id, index) => {
      const mode = NS.promptModes[id];
      const item = document.createElement("button");
      item.type = "button";
      item.className = "cp-sidekick-item";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(id === current));
      item.dataset.mode = id;

      // One line per mode: name and a short hint. The full description is the tooltip.
      const locked = isLocked(id);
      const name = document.createElement("span");
      name.className = "cp-sidekick-item-name";
      name.textContent = mode.label;
      const desc = document.createElement("span");
      desc.className = "cp-sidekick-item-desc";
      desc.textContent = mode.hint || "";
      item.title = mode.description;
      item.append(name, desc);
      if (locked) {
        const badge = document.createElement("span");
        badge.className = "cp-sidekick-lock";
        badge.textContent = lockRule() === "submit" ? "🔒 submit first" : `🔒 ${lockMinutes()} min`;
        item.appendChild(badge);
        item.dataset.locked = "true";
        item.title = `Locked ${lockedFor()}. Try a hint first. ${mode.description}`;
        item.setAttribute("aria-description", `Locked ${lockedFor()}`);
      }
      const key = document.createElement("kbd");
      key.className = "cp-sidekick-key";
      key.textContent = String(index + 1);
      key.setAttribute("aria-hidden", "true");
      item.setAttribute("aria-keyshortcuts", String(index + 1));
      item.appendChild(key);
      menu.appendChild(item);
    });

    // Footer: the log on the left, all settings (⚙) on the right.
    const foot = document.createElement("div");
    foot.className = "cp-sidekick-menu-foot";
    if (NS.problemLog && NS.logForm) {
      const log = document.createElement("button");
      log.type = "button";
      log.className = "cp-sidekick-more cp-sidekick-log-item";
      log.textContent = "📋 Log this problem";
      log.title = "Add this problem to your practice log (and your Google Sheet, if connected)";
      log.dataset.action = "log";
      foot.appendChild(log);
    }
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = "cp-sidekick-gear";
    gear.dataset.action = "settings";
    gear.title = "All settings: modes, prompts, AI, problem log";
    gear.setAttribute("aria-label", "All settings");
    gear.appendChild(gearIcon());
    foot.appendChild(gear);
    menu.appendChild(foot);
  };

  const openMenu = () => {
    if (toggle.disabled || busy) return;
    logForm?.close();
    buildMenu();
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    (menu.querySelector("[aria-checked='true']") || menuItems()[0])?.focus();
  };

  const pickMode = (modeId) => {
    // Focus goes back to the ▾, where you were.
    closeMenu({ focusToggle: true });
    if (!NS.enabledModes().includes(modeId)) return;
    // Becomes the new default, so the button keeps showing what you last used.
    settings = { ...settings, mode: modeId };
    NS.settings.save({ mode: modeId });
    render();
    onClick();
  };

  const flash = (text) => {
    clearTimeout(messageTimer);
    label.textContent = text;
    messageTimer = setTimeout(() => {
      messageTimer = null;
      render();
    }, MESSAGE_MS);
  };

  let themeTimer = null;
  const updateTheme = () => {
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => {
      try {
        root.dataset.theme = detectPageTheme(document, window, root);
      } catch (_error) {
        // Keep the current theme.
      }
    }, 150);
  };

  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_error) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (_err) {
        ok = false;
      }
      area.remove();
      return ok;
    }
  };

  // "submit" rule: unlocks once the judge shows a submission of yours for this problem.
  const unlockBySubmission = async () => {
    label.textContent = "Checking your submissions…";
    const found = await platform.latestSubmission(document, location.href, { want: "latest" }).catch(() => null);
    if (!found?.ok) return found || { ok: false };
    lock = { ...lock, unlocked: true };
    if (lock.key) NS.tryFirst.markUnlocked(lock.key).catch(() => {});
    return found;
  };

  // Returns true when Solution may be asked now; otherwise explains on the button.
  const passLock = async (mode) => {
    if (!isLocked(mode)) return true;
    const name = modeName(mode);
    if (lockRule() === "time") {
      flash(`${name} unlocks in ${lockMinutes()} min. Try a hint (▾) meanwhile.`);
      return false;
    }
    const found = await unlockBySubmission();
    if (found.ok) return true;
    flash(
      found.reason === "not-signed-in"
        ? `${name} unlocks after your first submission. Sign in so it can be checked.`
        : `${name} unlocks after your first submission. Try a hint (▾) meanwhile.`
    );
    return false;
  };

  const onClick = async () => {
    if (busy || !platform) return;
    if (contestState === "unknown") {
      checkContest(currentUrl);
      return;
    }
    if (contestState) return;
    busy = true;
    closeMenu();
    try {
      await settingsReady;
      const { codeLanguage } = settings;
      const mode = currentMode();

      if (!(await passLock(mode))) return;
      // Fast: extractors cache network results from the prefetch on page load.
      const problem = await platform.extract(document, location.href, { codeLanguage });
      if (!problem.ok) {
        flash(problem.reason);
        return;
      }

      // Debug / Refine: attach the user's latest submission for this problem, if the
      // judge supports it and the setting is on. Fetched on click (never cached), so it's
      // always the newest. Anything that fails falls back to "paste your code".
      // Hint also attaches your latest attempt when there is one, as context only:
      // nothing is said when there's none, and it never waits for a paste.
      let submission = null;
      let attachNote = "";
      const forHint = !NS.needsCode(mode);
      if (NS.needsCode(mode) && !settings.attachSubmission && platform.latestSubmission) {
        // Say so, otherwise it looks like attaching is broken.
        attachNote = ATTACH_NOTES.off;
      } else if (NS.usesCode(mode) && settings.attachSubmission && platform.latestSubmission) {
        label.textContent = forHint ? "Looking for your attempt…" : "Getting your code…";
        const found = await platform
          .latestSubmission(document, location.href, { want: NS.modeFor(mode).want || (NS.needsCode(mode) ? "failing" : "latest") })
          .catch(() => null);
        if (found?.ok) {
          submission = found;
        } else if (!forHint) {
          attachNote = ATTACH_NOTES[found?.reason] || "";
          console.info("[CP Sidekick] Code not attached:", found?.reason || "error", found?.detail || "");
        }
      }

      const provider = NS.providers.get(settings.provider);
      const prompt = NS.buildPrompt({ problem, mode, submission, codeLanguage });
      // The clipboard always gets the full prompt, even when the URL gets a compact one.
      const copied = await copyToClipboard(prompt);
      const sentPrompt = NS.providers.usesUrlHandoff(provider.id)
        ? NS.buildPrompt({ problem, mode, submission, codeLanguage, compact: true, maxChars: provider.maxPromptChars })
        : prompt;

      // Debug / Refine without attached code end with "My code:": never auto-send,
      // wait for the user's paste. With code attached the prompt is complete.
      const waitForCode = NS.needsCode(mode) && !submission;

      const result = await NS.sendMessage({
        type: NS.MSG.OPEN_CHAT,
        provider: provider.id,
        autoSend: settings.autoSend && !waitForCode,
        waitForCode,
        copied,
        prompt: sentPrompt
      });

      // After the extension is reloaded or updated, scripts in already-open pages lose
      // their connection to it (chrome.runtime.id becomes undefined).
      const disconnected = !globalThis.chrome?.runtime?.id;

      if (result?.ok) {
        // "Help used" in the problem log.
        if (lock.key && NS.tryFirst) {
          const key = lock.key;
          NS.tryFirst
            .recordAsk(key, NS.resolveMode(mode))
            .then((state) => {
              if (lock.key === key) lock = { ...lock, ...state };
            })
            .catch(() => {});
        }
        flash(
          submission
            ? `Opened ${provider.label} with your ${forHint ? "attempt" : "code"}`
            : attachNote
              ? `Opened ${provider.label} (${attachNote})`
              : `Opened ${provider.label}`
        );
      } else if (disconnected) {
        flash(`CP Sidekick was updated. Refresh this page.${copied ? " (Prompt copied.)" : ""}`);
      } else if (copied) {
        flash("Couldn't open the chat. The prompt is copied, so paste it in manually.");
      } else {
        flash("Couldn't open the chat. Refresh the page and try again.");
      }
    } catch (error) {
      console.error("[CP Sidekick]", error);
      flash("Something went wrong. Refresh the page and try again.");
    } finally {
      busy = false;
    }
  };

  // Normalizes what a platform's liveContest returns (true is the older "live").
  const toContestState = (value) =>
    value === true ? "live" : ["live", "virtual", "unknown"].includes(value) ? value : false;

  const checkContest = (checkedUrl) => {
    if (!platform?.liveContest) return;
    if (contestState === "unknown") label.textContent = "Checking contest status…";
    Promise.resolve(platform.liveContest(document, checkedUrl))
      .then((value) => toContestState(value))
      .catch(() => "unknown")
      .then((state) => {
        if (checkedUrl !== currentUrl) return;
        contestState = state;
        render();
      });
  };

  // Called on load and whenever the URL changes.
  const onUrlChange = () => {
    if (location.href === currentUrl) return;
    currentUrl = location.href;
    platform = findPlatform(currentUrl);
    contestState = false;
    lock = { ...NO_LOCK };
    logForm?.close();
    render();
    updateTheme();
    if (!platform) return;

    const checkedUrl = currentUrl;
    // Warm the extractor cache so the click itself is instant.
    settingsReady
      .then(() => platform.extract(document, checkedUrl, { codeLanguage: settings.codeLanguage }))
      .catch(() => {});
    checkContest(checkedUrl);

    // Start (or continue) this problem's clock; also remembers the first visit.
    if (NS.tryFirst) {
      const key = NS.tryFirst.problemKey(platform, checkedUrl);
      NS.tryFirst
        .recordSeen(key)
        .then((seen) => {
          if (checkedUrl !== currentUrl) return;
          lock = { key, ...seen };
          render();
        })
        .catch(() => {});
    }
  };

  button.addEventListener("click", () => {
    closeMenu();
    onClick();
  });

  toggle.addEventListener("click", () => (menu.hidden ? openMenu() : closeMenu()));

  // Pill: pause or resume the clock.
  timer.addEventListener("click", () => {
    if (!lock.key || !NS.tryFirst) return;
    const key = lock.key;
    const paused = !lock.paused;
    lock = { ...lock, spentMs: spentMs(), lastTick: Date.now(), paused };
    updateTimer();
    NS.tryFirst
      .setPaused(key, paused)
      .then((state) => {
        if (lock.key === key) {
          lock = { ...lock, ...state };
          render();
        }
      })
      .catch(() => {});
  });

  // ---- Problem log ----

  const LOG_RESULT = {
    sent: "Logged ✓ Added to your sheet",
    saved: "Logged ✓",
    queued: "Logged ✓ Couldn't reach your sheet; it will retry"
  };

  const problemUrl = () => {
    const url = new URL(location.href);
    url.hash = "";
    return url.href;
  };

  const openLogForm = async () => {
    closeMenu();
    if (logForm || !platform || !NS.problemLog || !NS.logForm) return;
    const log = NS.problemLog;
    const [fields, rows, info] = await Promise.all([
      log.loadFields(),
      log.loadRows(),
      Promise.resolve(platform.logInfo?.(document, location.href)).catch(() => null)
    ]);
    if (logForm || !platform) return;
    const values = log.autoValues({
      // The page's title, unless the judge's titles say nothing (every USACO page is "USACO").
      title: platform.logTitle?.(document) || document.title,
      url: problemUrl(),
      platform: platform.name,
      rating: info?.rating,
      tags: info?.tags,
      spentMs: spentMs(),
      modes: lock.modes
    });
    root.dataset.logOpen = "true";
    logForm = NS.logForm.open({
      container: root,
      fields: log.enabledFields(fields),
      values,
      topics: log.pastTopics(rows),
      onSave: async (filled) => {
        const row = await log.addRow(filled);
        if (!row) throw new Error("Couldn't save. Try again.");
        const result = await NS.sendMessage({ type: NS.MSG.LOG_FLUSH }).catch(() => null);
        const note = !result?.connected ? LOG_RESULT.saved : result.ok ? LOG_RESULT.sent : LOG_RESULT.queued;
        flash(note);
        return note;
      },
      onClose: () => {
        logForm = null;
        delete root.dataset.logOpen;
        button.focus();
      }
    });
  };

  menu.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.action === "log") {
      openLogForm();
      return;
    }
    if (target.dataset.action === "settings") {
      closeMenu();
      NS.sendMessage({ type: NS.MSG.OPEN_SETTINGS });
      return;
    }
    if (target.dataset.mode) pickMode(target.dataset.mode);
  });

  // Keyboard: arrows move, Enter/Space picks (native buttons), Escape closes.
  root.addEventListener("keydown", (event) => {
    if (menu.hidden) {
      if (event.target === toggle && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    const focusable = Array.from(menu.querySelectorAll("button"));
    const index = focusable.indexOf(document.activeElement);
    const number = /^[1-9]$/.test(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey ? Number(event.key) : 0;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu({ focusToggle: true });
    } else if (number) {
      const id = NS.enabledModes()[number - 1];
      if (id) {
        event.preventDefault();
        pickMode(id);
      }
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      focusable[(index + step + focusable.length) % focusable.length]?.focus();
    } else if (event.key === "Tab") {
      closeMenu();
    }
  });

  // Click anywhere else closes the menu.
  document.addEventListener(
    "mousedown",
    (event) => {
      if (!menu.hidden && !root.contains(event.target)) closeMenu();
    },
    true
  );

  // Keyboard shortcut (Alt+K by default; Ctrl+Shift+K on Mac): the background script forwards the
  // command to the active tab. Same flow as a click.
  try {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === NS.MSG.TRIGGER && platform && !root.hidden) onClick();
    });
  } catch (_error) {
    // Not available (tests).
  }
  document.body.appendChild(root);

  // Your buttons (on/off, order, edited prompts, your own) load with the settings.
  const settingsReady = Promise.all([NS.settings.load(), NS.modes ? NS.modes.load().catch(() => null) : null]).then(([loaded]) => {
    settings = loaded;
    render();
  });
  NS.settings.onChange((loaded) => {
    settings = loaded;
    render();
  });
  NS.modes?.onChange(() => {
    if (!menu.hidden) buildMenu();
    render();
  });

  onUrlChange();
  window.addEventListener("popstate", onUrlChange);
  setInterval(onUrlChange, URL_POLL_MS);
  // The pill updates every second; the clock is stored every few seconds (any tab of
  // this problem adds only the time since the last stored tick); the lock countdown
  // on the button refreshes every 30 seconds.
  const STORE_EVERY = 5;
  let ticks = 0;
  setInterval(() => {
    updateTimer();
    ticks = (ticks + 1) % 30;
    if (ticks % STORE_EVERY === 0 && lock.key && !lock.paused && NS.tryFirst) {
      const key = lock.key;
      NS.tryFirst
        .tick(key)
        .then((state) => {
          if (lock.key === key) lock = { ...lock, ...state };
        })
        .catch(() => {});
    }
    if (ticks === 0 && !busy && platform) render();
  }, 1000);

  // Re-check the theme when the site switches theme (class/style/data attributes),
  // when stylesheets are added (e.g. Dark Reader), or when the OS theme changes.
  const observer = new MutationObserver(updateTheme);
  const watchAttributes = { attributes: true, attributeFilter: ["class", "style", "data-theme", "data-color-mode"] };
  observer.observe(document.documentElement, watchAttributes);
  observer.observe(document.body, watchAttributes);
  if (document.head) observer.observe(document.head, { childList: true });
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", updateTheme);
  window.addEventListener("load", updateTheme);
})();
