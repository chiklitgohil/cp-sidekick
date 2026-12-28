// Quick settings: the toolbar popup, the welcome tab on install, and the settings
// page's "AI & sending" panel (which has the same controls, minus the mode tiles and
// the button preview). Every element is optional. Saves on every change.
(function () {
  const NS = globalThis.CPSidekick;
  const $ = (id) => document.getElementById(id);

  const els = {
    modes: $("modes"),
    modeDesc: $("modeDesc"),
    providers: $("providers"),
    providerNote: $("providerNote"),
    autoSend: $("autoSend"),
    autoSendRow: $("autoSendRow"),
    autoSendNote: $("autoSendNote"),
    attach: $("attachSubmission"),
    attachRow: $("attachRow"),
    attachNote: $("attachNote"),
    solutionUnlock: $("solutionUnlock"),
    unlockLine: $("unlockLine"),
    solutionLockMinutes: $("solutionLockMinutes"),
    lockMinutesField: $("lockMinutesField"),
    shortcutState: $("shortcutState"),
    shortcutNote: $("shortcutNote"),
    shortcutButton: $("shortcutButton"),
    preview: $("preview"),
    status: $("status")
  };

  let current = null;
  let statusTimer = null;

  // ---- Browser detection: store link and shortcut page ----

  const ua = navigator.userAgent || "";
  const isFirefox = /Firefox\//.test(ua);
  const isEdge = /Edg\//.test(ua);

  // "Rate" link for the store this browser installs from. Chrome: once it's listed.
  const STORE_LINKS = {
    firefox: "https://addons.mozilla.org/en-US/firefox/addon/cp-sidekick/",
    edge: "https://microsoftedge.microsoft.com/addons/detail/cp-sidekick/ejicalcnpbjmmajghkgaegfdjcdclfhg"
  };
  const storeLink = isFirefox ? STORE_LINKS.firefox : isEdge ? STORE_LINKS.edge : "";
  if (storeLink && $("rateLink")) {
    $("rateLink").href = storeLink;
    $("rateLink").hidden = false;
  }

  // ?welcome=1: first install. ?tab=1: opened from the page button's menu. Both are full tabs.
  const params = new URLSearchParams(location.search);
  if (params.has("welcome") && $("welcome")) $("welcome").hidden = false;
  if (params.has("welcome") || params.has("tab")) document.body.classList.add("tab");

  // ---- Keyboard shortcut ----
  // Browsers don't always apply the suggested key: they skip it on a conflict, and
  // often on updates (only fresh installs get it). Show what's really set.

  const openShortcutSettings = () => {
    const api = globalThis.browser || globalThis.chrome;
    try {
      if (isFirefox) {
        if (typeof api?.commands?.openShortcutSettings === "function") return api.commands.openShortcutSettings();
        els.shortcutNote.hidden = false;
        els.shortcutNote.textContent = "Firefox: Add-ons page, gear menu, Manage Extension Shortcuts.";
        return undefined;
      }
      chrome.tabs.create({ url: isEdge ? "edge://extensions/shortcuts" : "chrome://extensions/shortcuts" });
    } catch (_error) {
      els.shortcutNote.hidden = false;
      els.shortcutNote.textContent = "Open your browser's extension keyboard shortcuts page to set one.";
    }
    return undefined;
  };
  els.shortcutButton.addEventListener("click", openShortcutSettings);

  const showShortcut = (shortcut) => {
    els.shortcutButton.hidden = false;
    els.shortcutState.replaceChildren();
    if (shortcut) {
      const key = document.createElement("kbd");
      key.textContent = shortcut;
      key.title = "Does the same as clicking the button";
      els.shortcutState.append(key);
      els.shortcutButton.textContent = "Change";
      document.querySelectorAll(".shortcut-inline").forEach((el) => {
        el.textContent = ` (or press ${shortcut})`;
      });
    } else {
      els.shortcutNote.hidden = false;
      els.shortcutNote.textContent = "Not set (it may clash with another).";
      els.shortcutButton.textContent = "Set one";
    }
  };

  try {
    chrome.commands.getAll((commands) => {
      showShortcut((commands || []).find((c) => c.name === "ask-sidekick")?.shortcut || "");
    });
  } catch (_error) {
    els.shortcutState.textContent = "Not available";
  }

  // ---- Choice groups (mode tiles, AI segmented control) ----

  const choiceGroup = (container, name, options, selected) => {
    container.replaceChildren();
    options.forEach(({ value, label, title }) => {
      const choice = document.createElement("label");
      choice.className = "choice";
      if (title) choice.title = title;

      const input = document.createElement("input");
      input.type = "radio";
      input.className = "sr-only";
      input.name = name;
      input.value = value;
      input.checked = value === selected;

      const text = document.createElement("span");
      text.textContent = label;

      choice.append(input, text);
      container.appendChild(choice);
    });
  };

  // ---- Render everything that depends on the current settings ----

  const render = () => {
    const modeId = NS.pickEnabled(current.mode);
    const mode = NS.modeFor(modeId);
    const provider = NS.providers.get(current.provider);
    const codeMode = NS.needsCode(modeId);
    const urlHandoff = NS.providers.usesUrlHandoff(provider.id);

    if (els.modeDesc) els.modeDesc.textContent = mode.description;
    if (els.preview) els.preview.textContent = NS.buttonLabel(modeId, NS.providers.buttonName(provider.id));

    els.providerNote.hidden = !provider.note;
    els.providerNote.textContent = provider.note || "";

    // Attach: Hint, Debug and Refine use it. Kept visible (so it's discoverable), dimmed otherwise.
    const attachMode = NS.usesCode(modeId);
    els.attachRow.classList.toggle("disabled", !attachMode);
    els.attach.disabled = !attachMode;
    els.attachNote.textContent = !attachMode
      ? "Used by modes that read your code."
      : codeMode
        ? "Your newest code here, when you're signed in."
        : "Your latest attempt, if any.";
    els.attachRow.title =
      "Codeforces, AtCoder and LeetCode: Hint adds your latest attempt (if any) to aim its nudges, Debug your newest failing submission, Refine your newest accepted one.";

    // Auto-send: Google AI Mode always runs right away; Debug/Refine without attached
    // code always wait for the user's paste.
    // Solution lock: the minutes field only matters for the time rule. Hidden when no
    // locked button (Solution, or your own) is switched on.
    els.unlockLine.hidden = !NS.enabledModes().some((id) => NS.modeFor(id).locked);
    const byTime = current.solutionUnlock === "time";
    els.lockMinutesField.hidden = !byTime;
    els.unlockLine.title = byTime
      ? "Solution stays locked on each problem until you've spent this long on it. A nudge to try first."
      : `Checked when you click Solution. CSES, CodeChef and USACO can't be checked, so they unlock after ${current.solutionLockMinutes} min.`;

    els.autoSend.disabled = urlHandoff || (codeMode && !current.attachSubmission);
    els.autoSendRow.classList.toggle("disabled", els.autoSend.disabled);
    els.autoSendNote.textContent = urlHandoff
      ? "Not used: Google runs right away."
      : codeMode && !current.attachSubmission
        ? `Not used: ${mode.label} waits for your paste.`
        : codeMode
          ? "Only when your code is attached."
          : current.autoSend
            ? "The prompt is sent for you."
            : "The prompt is filled in; you press Enter.";
  };

  const showStatus = (text) => {
    if (!els.status) return;
    els.status.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      els.status.textContent = "";
    }, 1500);
  };

  const save = async (patch) => {
    current = { ...current, ...patch };
    render();
    const ok = await NS.settings.save(patch);
    showStatus(ok ? "Saved ✓" : "Couldn't save");
  };

  // ---- Initial load ----

  // The modes switched on (settings page), in their order.
  const modeTiles = () => {
    if (!els.modes) return;
    const ids = NS.enabledModes();
    els.modes.dataset.count = String(ids.length);
    choiceGroup(
      els.modes,
      "mode",
      ids.map((value) => ({ value, label: NS.modeFor(value).label, title: NS.modeFor(value).description })),
      NS.pickEnabled(current.mode)
    );
  };

  const ready = Promise.all([NS.settings.load(), NS.modes ? NS.modes.load() : null]).then(([settings]) => {
    current = settings;

    modeTiles();
    NS.modes?.onChange(() => {
      modeTiles();
      render();
    });
    choiceGroup(
      els.providers,
      "provider",
      Object.values(NS.providers.all).map((p) => ({ value: p.id, label: p.shortLabel || p.label, title: p.label })),
      settings.provider
    );

    els.autoSend.checked = settings.autoSend;
    els.attach.checked = settings.attachSubmission;

    els.solutionUnlock.value = settings.solutionUnlock;
    els.solutionLockMinutes.value = String(settings.solutionLockMinutes);

    render();

    document.addEventListener("change", (event) => {
      const target = event.target;
      if (target.name === "provider") save({ provider: target.value });
      else if (target.name === "mode") save({ mode: target.value });
      else if (target.id === "autoSend") save({ autoSend: target.checked });
      else if (target.id === "attachSubmission") save({ attachSubmission: target.checked });
      else if (target.id === "solutionUnlock") save({ solutionUnlock: target.value });
      else if (target.id === "solutionLockMinutes") {
        // Any whole number of minutes from 1 to 240; out-of-range values are clamped.
        const minutes = NS.settings.clampMinutes(target.value) ?? current.solutionLockMinutes;
        target.value = String(minutes);
        save({ solutionLockMinutes: minutes });
      }
    });
  });

  // Judges the browser hasn't allowed (e.g. CSES after an update on Firefox).
  if (NS.access && $("accessBanner")) NS.access.mountBanner($("accessBanner")).catch(() => {});

  // For tests.
  NS._popupReady = ready;
})();
