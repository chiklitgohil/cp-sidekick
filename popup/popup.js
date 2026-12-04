// Settings page (toolbar popup, options page, and the welcome tab on install).
// Saves on every change.
(function () {
  const NS = globalThis.CPSidekick;
  const statusNode = document.getElementById("status");
  const previewNode = document.getElementById("preview");
  const autoSend = document.getElementById("autoSend");
  const autoSendRow = document.getElementById("autoSendRow");
  const autoSendNote = document.getElementById("autoSendNote");
  const attach = document.getElementById("attachSubmission");
  const attachRow = document.getElementById("attachRow");
  const codeLanguage = document.getElementById("codeLanguage");

  // "Rate" link for the store this browser installs from. Chrome: once it's listed.
  const STORE_LINKS = {
    firefox: "https://addons.mozilla.org/en-US/firefox/addon/cp-sidekick/",
    edge: "https://microsoftedge.microsoft.com/addons/detail/cp-sidekick/ejicalcnpbjmmajghkgaegfdjcdclfhg"
  };
  const ua = navigator.userAgent || "";
  const isFirefox = /Firefox\//.test(ua);
  const isEdge = /Edg\//.test(ua);
  const storeLink = isFirefox ? STORE_LINKS.firefox : isEdge ? STORE_LINKS.edge : "";
  if (storeLink) {
    const rate = document.getElementById("rateLink");
    rate.href = storeLink;
    rate.hidden = false;
  }

  // Keyboard shortcut. Browsers don't always apply the suggested key: Chrome skips it on
  // a conflict with another extension, and often on updates (only fresh installs get it).
  // So show what's really set, and link to the browser's shortcut page to set or change it.
  const shortcutState = document.getElementById("shortcutState");
  const shortcutButton = document.getElementById("shortcutButton");

  const openShortcutSettings = () => {
    const api = globalThis.browser || globalThis.chrome;
    try {
      if (isFirefox) {
        if (typeof api?.commands?.openShortcutSettings === "function") return api.commands.openShortcutSettings();
        shortcutState.textContent = "In Firefox: Add-ons page, gear menu, Manage Extension Shortcuts.";
        return undefined;
      }
      chrome.tabs.create({ url: isEdge ? "edge://extensions/shortcuts" : "chrome://extensions/shortcuts" });
    } catch (_error) {
      shortcutState.textContent = "Open your browser's extension keyboard shortcuts page to set one.";
    }
    return undefined;
  };
  shortcutButton.addEventListener("click", openShortcutSettings);

  try {
    chrome.commands.getAll((commands) => {
      const shortcut = (commands || []).find((c) => c.name === "ask-sidekick")?.shortcut;
      shortcutButton.hidden = false;
      if (shortcut) {
        shortcutState.textContent = `${shortcut} does the same as clicking the button.`;
        shortcutButton.textContent = "Change";
        document.getElementById("shortcutHint").textContent = ` (or press ${shortcut})`;
      } else {
        shortcutState.textContent = "Not set. Your browser didn't assign one (it may clash with another shortcut).";
        shortcutButton.textContent = "Set a shortcut";
      }
    });
  } catch (_error) {
    shortcutState.textContent = "Not available in this browser.";
  }
  let statusTimer = null;
  let current = null;

  if (new URLSearchParams(location.search).has("welcome")) {
    document.getElementById("welcome").hidden = false;
    document.getElementById("hint").hidden = true;
    document.body.classList.add("tab");
  }

  const showStatus = (text) => {
    statusNode.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      statusNode.textContent = "";
    }, 1500);
  };

  const render = () => {
    previewNode.textContent = NS.buttonLabel(current.mode, NS.providers.buttonName(current.provider));

    // Google AI Mode runs as soon as it opens, so the auto-send toggle doesn't apply.
    // Debug / Refine: auto-send applies only when the code is attached; without it they
    // always wait for the user's paste.
    const urlHandoff = NS.providers.usesUrlHandoff(current.provider);
    const codeMode = NS.needsCode(current.mode);
    const modeLabel = NS.promptModes[NS.resolveMode(current.mode)].label;
    attachRow.hidden = !codeMode;
    autoSend.disabled = urlHandoff || (codeMode && !current.attachSubmission);
    autoSendRow.classList.toggle("disabled", autoSend.disabled);
    autoSendNote.textContent = urlHandoff
      ? "Google AI Mode always runs right away."
      : codeMode && !current.attachSubmission
        ? `${modeLabel} never sends: it waits for you to paste your code.`
        : codeMode
          ? `Applies when your code is attached. If it can't be found, ${modeLabel} waits for your paste.`
          : "Off: the prompt is filled in and you press Enter.";
  };

  const radioGroup = (container, name, options, selected) => {
    container.replaceChildren();
    options.forEach(({ value, label, description }) => {
      const row = document.createElement("label");
      row.className = "option";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.value = value;
      input.checked = value === selected;

      const text = document.createElement("span");
      const title = document.createElement("span");
      title.className = "option-title";
      title.textContent = label;
      text.appendChild(title);
      if (description) {
        const desc = document.createElement("span");
        desc.className = "option-desc";
        desc.textContent = description;
        text.appendChild(desc);
      }

      row.append(input, text);
      container.appendChild(row);
    });
  };

  const save = async (patch) => {
    current = { ...current, ...patch };
    render();
    const ok = await NS.settings.save(patch);
    showStatus(ok ? "Saved" : "Could not save settings");
  };

  NS.settings.load().then((settings) => {
    current = settings;
    radioGroup(
      document.getElementById("modes"),
      "mode",
      Object.entries(NS.promptModes).map(([value, mode]) => ({
        value,
        label: mode.label,
        description: mode.description
      })),
      settings.mode
    );
    radioGroup(
      document.getElementById("providers"),
      "provider",
      Object.values(NS.providers.all).map((p) => ({ value: p.id, label: p.label, description: p.note })),
      settings.provider
    );

    autoSend.checked = settings.autoSend;
    attach.checked = settings.attachSubmission;

    const none = document.createElement("option");
    none.value = "";
    none.textContent = "No preference";
    codeLanguage.appendChild(none);
    NS.settings.CODE_LANGUAGES.forEach((lang) => {
      const option = document.createElement("option");
      option.value = lang;
      option.textContent = lang;
      codeLanguage.appendChild(option);
    });
    codeLanguage.value = settings.codeLanguage;

    render();

    document.addEventListener("change", (event) => {
      const target = event.target;
      if (target.name === "provider") save({ provider: target.value });
      else if (target.name === "mode") save({ mode: target.value });
      else if (target.id === "autoSend") save({ autoSend: target.checked });
      else if (target.id === "attachSubmission") save({ attachSubmission: target.checked });
      else if (target.id === "codeLanguage") save({ codeLanguage: target.value });
    });
  });
})();
