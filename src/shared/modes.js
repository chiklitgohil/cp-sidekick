// The user's buttons: which built-in modes are on, their order, edited instructions,
// and the user's own buttons. Requires promptBuilder.js (it installs the result with
// NS.setActiveModes).
//
// chrome.storage.sync:
//   "modes" -> { order: [ids], on: { <id>: true|false }, custom: [{ id, label, hint, code, lock }] }
//   "prompt:<id>" -> the instruction text, only when the user changed it (one key per
//                    prompt: sync storage allows 8 KB per item)
// A built-in the user hasn't edited keeps getting the extension's own improvements.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  const CONFIG_KEY = "modes";
  const PROMPT_PREFIX = "prompt:";
  const LIMITS = Object.freeze({ custom: 5, enabled: 9, label: 20, hint: 40, prompt: 2000 });

  // "Your code" for a custom button.
  const CODE_OPTIONS = Object.freeze({
    none: "Don't include",
    attempt: "My latest attempt, if any",
    code: "My failing code, or wait for a paste"
  });

  const builtIns = () => NS.BUILT_IN_MODES || {};
  const isCustomId = (id) => /^u_[a-z0-9]{1,16}$/.test(String(id || ""));

  const cleanLine = (value, max) =>
    String(value ?? "")
      .replace(/[\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max);
  const cleanPrompt = (value) =>
    String(value ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000b-\u001f]/g, "")
      .trim()
      .slice(0, LIMITS.prompt);

  // Validates the stored setup: known ids only, at most LIMITS.custom custom buttons,
  // at most LIMITS.enabled switched on (in order), and at least one on.
  const sanitizeConfig = (raw = {}) => {
    const custom = [];
    const seen = new Set();
    for (const entry of Array.isArray(raw?.custom) ? raw.custom : []) {
      if (!entry || !isCustomId(entry.id) || seen.has(entry.id) || custom.length >= LIMITS.custom) continue;
      const label = cleanLine(entry.label, LIMITS.label);
      if (!label) continue;
      seen.add(entry.id);
      custom.push({
        id: entry.id,
        label,
        hint: cleanLine(entry.hint, LIMITS.hint),
        code: CODE_OPTIONS[entry.code] ? entry.code : "none",
        lock: entry.lock === true
      });
    }
    const known = [...Object.keys(builtIns()), ...custom.map((c) => c.id)];
    const order = [];
    for (const id of Array.isArray(raw?.order) ? raw.order : []) if (known.includes(id) && !order.includes(id)) order.push(id);
    for (const id of known) if (!order.includes(id)) order.push(id);

    const rawOn = raw?.on && typeof raw.on === "object" ? raw.on : {};
    const isOn = (id) => (typeof rawOn[id] === "boolean" ? rawOn[id] : !builtIns()[id]?.off);
    const on = {};
    let count = 0;
    for (const id of order) {
      on[id] = isOn(id) && count < LIMITS.enabled;
      if (on[id]) count += 1;
    }
    if (!count) on[order.includes("hints") ? "hints" : order[0]] = true;
    return { order, on, custom };
  };

  // A custom button as a mode, like the built-ins.
  const customMode = (c, instruction) => ({
    label: c.label,
    short: c.label,
    hint: c.hint,
    description: c.hint || "Your own prompt.",
    instruction: instruction || "",
    needsCode: c.code === "code",
    usesAttempt: c.code === "attempt",
    want: c.code === "code" ? "failing" : "latest",
    attemptInstruction: c.code === "attempt" ? "My latest attempt is at the end of this message." : "",
    writesCode: true,
    locked: c.lock,
    custom: true
  });

  // The full mode map and the ordered ids that are on, from the setup and edited prompts.
  const resolve = (config, prompts = {}) => {
    const setup = sanitizeConfig(config);
    const modes = {};
    for (const id of setup.order) {
      const builtIn = builtIns()[id];
      const edited = cleanPrompt(prompts[id]);
      if (builtIn) {
        modes[id] = edited ? { ...builtIn, instruction: edited, edited: true } : { ...builtIn };
      } else {
        const c = setup.custom.find((x) => x.id === id);
        modes[id] = customMode(c, edited);
      }
    }
    return { modes, enabled: setup.order.filter((id) => setup.on[id]), setup };
  };

  // Installs a resolved setup for this page (button, menu, prompts).
  const apply = ({ modes, enabled }) => {
    NS.setActiveModes?.(modes, enabled);
  };

  const sync = () => {
    try {
      return globalThis.chrome?.storage?.sync || null;
    } catch (_error) {
      return null;
    }
  };

  // Everything in one read: the setup and every edited prompt.
  const readAll = () =>
    new Promise((resolve) => {
      const area = sync();
      if (!area) return resolve({ config: {}, prompts: {} });
      try {
        area.get(null, (items) => {
          const all = globalThis.chrome?.runtime?.lastError ? {} : items || {};
          const prompts = {};
          for (const [key, value] of Object.entries(all)) if (key.startsWith(PROMPT_PREFIX)) prompts[key.slice(PROMPT_PREFIX.length)] = value;
          resolve({ config: all[CONFIG_KEY] || {}, prompts });
        });
      } catch (_error) {
        resolve({ config: {}, prompts: {} });
      }
    });

  const load = async () => {
    const { config, prompts } = await readAll();
    const result = resolve(config, prompts);
    apply(result);
    return { ...result, prompts };
  };

  const write = (patch) =>
    new Promise((resolve) => {
      const area = sync();
      if (!area) return resolve(false);
      try {
        area.set(patch, () => resolve(!globalThis.chrome?.runtime?.lastError));
      } catch (_error) {
        resolve(false);
      }
    });
  const remove = (keys) =>
    new Promise((resolve) => {
      const area = sync();
      if (!area?.remove) return resolve(false);
      try {
        area.remove(keys, () => resolve(!globalThis.chrome?.runtime?.lastError));
      } catch (_error) {
        resolve(false);
      }
    });

  const saveConfig = (config) => write({ [CONFIG_KEY]: sanitizeConfig(config) });

  // Saves an instruction. For a built-in, its own default text (or nothing) clears the edit.
  const savePrompt = (id, text) => {
    const value = cleanPrompt(text);
    const builtIn = builtIns()[id];
    if (!value || (builtIn && value === builtIn.instruction)) return remove([PROMPT_PREFIX + id]);
    return write({ [PROMPT_PREFIX + id]: value });
  };

  const removeCustom = async (config, id) => {
    const next = { ...config, custom: (config.custom || []).filter((c) => c.id !== id), order: (config.order || []).filter((x) => x !== id) };
    await remove([PROMPT_PREFIX + id]);
    return saveConfig(next);
  };

  const newCustomId = () => `u_${Math.random().toString(36).slice(2, 10)}`;

  // Re-applies (and calls back) whenever the setup or a prompt changes.
  const onChange = (callback) => {
    try {
      globalThis.chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== "sync") return;
        if (Object.keys(changes).some((key) => key === CONFIG_KEY || key.startsWith(PROMPT_PREFIX))) load().then(callback);
      });
    } catch (_error) {
      // Applies on the next page load.
    }
  };

  NS.modes = {
    CONFIG_KEY,
    PROMPT_PREFIX,
    LIMITS,
    CODE_OPTIONS,
    isCustomId,
    sanitizeConfig,
    resolve,
    apply,
    load,
    saveConfig,
    savePrompt,
    removeCustom,
    newCustomId,
    onChange
  };

  if (typeof module !== "undefined") module.exports = NS.modes;
})();
