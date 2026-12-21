// User settings, stored in chrome.storage.sync. Requires providers.js and promptBuilder.js.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  // Languages offered for "Code language". "" means no preference.
  const CODE_LANGUAGES = ["C++", "Python", "Java", "C", "C#", "JavaScript", "Go", "Rust", "Kotlin"];

  // "Try first": Solution unlocks either after a set time on the problem ("time"),
  // or after your first submission for it ("submit"). There's no "off".
  const SOLUTION_UNLOCK = ["time", "submit"];
  const LOCK_MINUTES = { min: 1, max: 240 };

  const clampMinutes = (value) => {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return null;
    return Math.min(LOCK_MINUTES.max, Math.max(LOCK_MINUTES.min, n));
  };

  const DEFAULTS = Object.freeze({
    provider: "chatgpt",
    mode: "hints",
    // Off by default: the prompt is filled in and the user presses Enter.
    autoSend: false,
    // Language the AI should write code in ("" = no preference).
    codeLanguage: "",
    // Debug / Refine: attach the user's latest submission for this problem.
    attachSubmission: true,
    // How Solution unlocks on a problem, and after how many minutes in "time" mode.
    solutionUnlock: "time",
    solutionLockMinutes: 20
  });

  const sanitize = (raw = {}) => ({
    provider: NS.providers?.isValid(raw.provider) ? raw.provider : DEFAULTS.provider,
    // resolveMode also maps modes from older versions (socratic -> hints, review -> debug).
    mode: NS.resolveMode ? NS.resolveMode(raw.mode) : DEFAULTS.mode,
    autoSend: typeof raw.autoSend === "boolean" ? raw.autoSend : DEFAULTS.autoSend,
    codeLanguage: CODE_LANGUAGES.includes(raw.codeLanguage) ? raw.codeLanguage : DEFAULTS.codeLanguage,
    attachSubmission: typeof raw.attachSubmission === "boolean" ? raw.attachSubmission : DEFAULTS.attachSubmission,
    solutionUnlock: SOLUTION_UNLOCK.includes(raw.solutionUnlock) ? raw.solutionUnlock : DEFAULTS.solutionUnlock,
    solutionLockMinutes: clampMinutes(raw.solutionLockMinutes) ?? DEFAULTS.solutionLockMinutes
  });

  const load = () =>
    new Promise((resolve) => {
      try {
        chrome.storage.sync.get({ ...DEFAULTS }, (items) => {
          resolve(sanitize(chrome.runtime.lastError ? {} : items));
        });
      } catch (_error) {
        resolve(sanitize({}));
      }
    });

  const save = (patch) =>
    new Promise((resolve) => {
      try {
        chrome.storage.sync.set(patch, () => resolve(!chrome.runtime.lastError));
      } catch (_error) {
        resolve(false);
      }
    });

  const onChange = (callback) => {
    try {
      chrome.storage.onChanged.addListener((_changes, area) => {
        if (area === "sync") load().then(callback);
      });
    } catch (_error) {
      // Settings changes will apply on next page load.
    }
  };

  NS.settings = { DEFAULTS, CODE_LANGUAGES, SOLUTION_UNLOCK, LOCK_MINUTES, clampMinutes, sanitize, load, save, onChange };

  if (typeof module !== "undefined") module.exports = NS.settings;
})();
