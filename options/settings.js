// Settings page frame: the sidebar (one panel at a time, remembered in the address),
// code language, site access and About. The panels' own scripts: buttons.js (Modes
// & prompts), ../popup/popup.js (AI & sending), log.js (Problem log).
(function () {
  const NS = globalThis.CPSidekick;
  const $ = (id) => document.getElementById(id);

  // ---- Sidebar ----

  const PANELS = ["modes", "ai", "log", "access", "about"];
  // Addresses used by earlier versions.
  const OLD = { buttons: "modes", general: "ai" };

  const panelFor = (hash) => {
    const name = String(hash || "").replace(/^#/, "");
    const mapped = OLD[name] || name;
    return PANELS.includes(mapped) ? mapped : PANELS[0];
  };

  const show = (name, { focus = false } = {}) => {
    document.body.dataset.current = name;
    document.querySelectorAll(".panel[data-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.panel !== name;
    });
    document.querySelectorAll("[data-nav]").forEach((link) => {
      if (link.dataset.nav === name) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const title = document.querySelector(`[data-panel="${name}"] h2`);
    document.title = `${title ? title.textContent : "Settings"} · CP Sidekick`;
    // Keyboard and screen-reader users land on the panel they picked.
    if (focus) title?.focus();
  };

  window.addEventListener("hashchange", () => show(panelFor(location.hash), { focus: true }));
  show(panelFor(location.hash));
  NS.showPanel = (name) => {
    location.hash = name;
  };

  // ---- Code language (AI & sending) ----

  const language = $("codeLanguage");
  const option = (value, text) => {
    const node = document.createElement("option");
    node.value = value;
    node.textContent = text;
    return node;
  };
  language.append(option("", "No preference"), ...NS.settings.CODE_LANGUAGES.map((l) => option(l, l)));
  const languageReady = NS.settings.load().then((settings) => {
    language.value = settings.codeLanguage;
  });
  language.addEventListener("change", async () => {
    const ok = await NS.settings.save({ codeLanguage: language.value });
    $("status").textContent = ok ? "Saved ✓" : "Couldn't save.";
  });

  // ---- Site access ----

  const renderAccess = async () => {
    const missing = await NS.access.missingJudges();
    const missingNames = new Set(missing.map((j) => j.name));
    $("accessDot").hidden = !missing.length;
    const list = $("accessList");
    list.replaceChildren();
    for (const judge of NS.access.JUDGES) {
      const item = document.createElement("li");
      item.className = "judge";
      const name = document.createElement("strong");
      name.textContent = judge.name;
      const state = document.createElement("span");
      const allowed = !missingNames.has(judge.name);
      state.className = `badge ${allowed ? "ok" : "auto"}`;
      state.textContent = allowed ? "Allowed ✓" : "Not allowed";
      item.append(name, state);
      if (!allowed) {
        const allow = document.createElement("button");
        allow.type = "button";
        allow.className = "primary";
        allow.textContent = "Allow";
        allow.addEventListener("click", async () => {
          const granted = await NS.access.requestJudges([judge]);
          $("accessStatus").textContent = granted
            ? `Allowed ✓ Reload any open ${judge.name} page to see the button.`
            : "Not allowed. You can also allow it in your browser's extension settings (Site access / Permissions).";
          renderAccess();
        });
        item.appendChild(allow);
      }
      list.appendChild(item);
    }
    return missing;
  };
  const accessReady = NS.access ? renderAccess().catch(() => []) : Promise.resolve([]);
  try {
    chrome.permissions?.onAdded?.addListener(() => renderAccess());
    chrome.permissions?.onRemoved?.addListener(() => renderAccess());
  } catch (_error) {
    // Not available (tests).
  }

  // ---- About ----

  try {
    $("version").textContent = chrome.runtime.getManifest().version;
  } catch (_error) {
    $("version").textContent = "";
  }

  NS._settingsReady = Promise.all([languageReady, accessReady]);
})();
