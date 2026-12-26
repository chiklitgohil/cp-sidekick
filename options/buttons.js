// Settings page: Buttons & prompts (on/off, order, edit prompts, your own buttons),
// "More" (code language), and the site-access banner. The Problem log is log.js.
// Requires providers.js, promptBuilder.js, settings.js, modes.js and access.js.
(function () {
  const NS = globalThis.CPSidekick;
  const M = NS.modes;
  const $ = (id) => document.getElementById(id);

  // A made-up problem for the prompt preview.
  const SAMPLE_PROBLEM = {
    ok: true,
    platform: "Codeforces",
    title: "A. Sample Problem",
    url: "https://codeforces.com/problemset/problem/1/A",
    limits: { time: "1 second", memory: "256 megabytes" },
    statement: "(The problem statement is added here.)",
    input: "(The input format.)",
    output: "(The output format.)",
    examples: [{ index: 1, input: "3\n1 2 3", output: "6" }],
    images: [],
    extraSections: []
  };
  const SAMPLE_SUBMISSION = { lang: "C++", verdict: "Wrong answer on test 2", code: "// Your latest submission is added here." };

  let config = M.sanitizeConfig({});
  let prompts = {};
  let modes = {};
  let enabled = [];
  const open = new Set(); // ids whose editor is open

  const say = (text, tone = "ok") => {
    $("buttonsStatus").textContent = text;
    $("buttonsStatus").dataset.tone = tone;
  };

  for (const [key, value] of Object.entries(M.LIMITS)) {
    document.querySelectorAll(`[data-limit="${key}"]`).forEach((el) => (el.textContent = String(value)));
  }

  const reload = async () => {
    const loaded = await M.load();
    config = loaded.setup;
    prompts = loaded.prompts;
    modes = loaded.modes;
    enabled = loaded.enabled;
  };

  const persist = async (next, message) => {
    const ok = await M.saveConfig(next);
    await reload();
    render();
    if (message) say(ok ? message : "Couldn't save. Try again.", ok ? "ok" : "error");
  };

  // Full prompt for a mode with a given instruction, on the sample problem.
  const previewFor = (id, instruction, overrides = {}) => {
    const mode = { ...modes[id], ...overrides, instruction };
    NS.setActiveModes({ ...modes, [id]: mode }, enabled);
    try {
      const usesCode = mode.needsCode || mode.usesAttempt;
      return NS.buildPrompt({ problem: SAMPLE_PROBLEM, mode: id, submission: usesCode ? SAMPLE_SUBMISSION : null });
    } finally {
      NS.setActiveModes(modes, enabled);
    }
  };

  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "className") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key === "on") for (const [type, fn] of Object.entries(value)) node.addEventListener(type, fn);
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.filter(Boolean));
    return node;
  };

  const editor = (id) => {
    const mode = modes[id];
    const custom = config.custom.find((c) => c.id === id);
    const builtIn = NS.BUILT_IN_MODES[id];
    const box = el("div", { className: "editor" });

    const fields = {};
    if (custom) {
      fields.label = el("input", { type: "text", maxlength: String(M.LIMITS.label), value: custom.label, id: `name-${id}` });
      fields.hint = el("input", { type: "text", maxlength: String(M.LIMITS.hint), value: custom.hint, id: `hint-${id}`, placeholder: "e.g. edge cases to test" });
      fields.code = el(
        "select",
        { id: `code-${id}` },
        Object.entries(M.CODE_OPTIONS).map(([value, text]) => {
          const option = el("option", { value, text });
          option.selected = value === custom.code;
          return option;
        })
      );
      fields.lock = el("input", { type: "checkbox", id: `lock-${id}` });
      fields.lock.checked = custom.lock;
      box.append(
        el("div", { className: "grid" }, [
          el("label", { for: `name-${id}` }, [el("span", { text: "Button name" }), fields.label]),
          el("label", { for: `hint-${id}` }, [el("span", { text: "Short hint (menu)" }), fields.hint]),
          el("label", { for: `code-${id}` }, [el("span", { text: "Your code" }), fields.code]),
          el("label", { className: "check", for: `lock-${id}` }, [fields.lock, el("span", { text: "Lock until I've tried (same rule as Solution)" })])
        ])
      );
    }

    const textarea = el("textarea", { id: `prompt-${id}`, rows: "6", maxlength: String(M.LIMITS.prompt) });
    textarea.value = mode.instruction || "";
    if (custom && !mode.instruction) textarea.placeholder = "What should the AI do? e.g. List the edge cases I should test, without solving the problem.";
    const counter = el("span", { className: "counter" });
    const preview = el("pre", { className: "preview", tabindex: "0" });
    const overridesNow = () =>
      custom
        ? { needsCode: fields.code.value === "code", usesAttempt: fields.code.value === "attempt", attemptInstruction: fields.code.value === "attempt" ? "My latest attempt is at the end of this message." : "" }
        : {};
    const refresh = () => {
      counter.textContent = `${textarea.value.length} / ${M.LIMITS.prompt}`;
      preview.textContent = previewFor(id, textarea.value.trim() || "(your instructions)", overridesNow());
    };
    textarea.addEventListener("input", refresh);
    fields.code?.addEventListener("change", refresh);

    box.append(
      el("label", { className: "prompt-label", for: `prompt-${id}` }, [
        el("span", { text: "What it asks" }),
        el("span", { className: "note", text: "The problem, samples and limits (and your code, if this button uses it) are added after this." })
      ]),
      textarea,
      counter,
      el("details", {}, [el("summary", { text: "Preview the full prompt" }), preview])
    );

    const save = el("button", {
      type: "button",
      className: "primary",
      text: "Save",
      on: {
        click: async () => {
          if (custom) {
            const label = fields.label.value.trim();
            if (!label) return say("Give the button a name.", "error");
            const next = {
              ...config,
              custom: config.custom.map((c) =>
                c.id === id ? { ...c, label, hint: fields.hint.value.trim(), code: fields.code.value, lock: fields.lock.checked } : c
              )
            };
            await M.savePrompt(id, textarea.value);
            return persist(next, `${label} saved.`);
          }
          const ok = await M.savePrompt(id, textarea.value);
          await reload();
          render();
          return say(ok ? `${mode.label} prompt saved.` : "Couldn't save. Try again.", ok ? "ok" : "error");
        }
      }
    });
    const actions = el("div", { className: "actions" }, [save]);
    if (builtIn) {
      const reset = el("button", {
        type: "button",
        text: "Reset to default",
        disabled: !mode.edited,
        on: {
          click: async () => {
            await M.savePrompt(id, "");
            await reload();
            render();
            say(`${mode.label} is back to the built-in prompt.`);
          }
        }
      });
      actions.append(reset);
    } else {
      const remove = el("button", { type: "button", className: "danger", text: "Delete button" });
      let armed = null;
      remove.addEventListener("click", async () => {
        if (!armed) {
          remove.textContent = "Click again to delete";
          remove.dataset.armed = "true";
          armed = setTimeout(() => {
            armed = null;
            remove.textContent = "Delete button";
            delete remove.dataset.armed;
          }, 4000);
          return;
        }
        clearTimeout(armed);
        open.delete(id);
        await M.removeCustom(config, id);
        await reload();
        render();
        say(`${custom.label} deleted.`);
      });
      actions.append(remove);
    }
    box.append(actions);
    refresh();
    return box;
  };

  const render = () => {
    const list = $("modeList");
    const focusKey = document.activeElement?.dataset?.key;
    list.replaceChildren();
    const onCount = enabled.length;
    $("buttonsSummary").textContent = `${onCount} of ${M.LIMITS.enabled} buttons on · ${config.custom.length} of ${M.LIMITS.custom} of your own`;
    $("addButton").disabled = config.custom.length >= M.LIMITS.custom;
    $("addButton").title = config.custom.length >= M.LIMITS.custom ? `You can have up to ${M.LIMITS.custom} of your own buttons.` : "";

    config.order.forEach((id, index) => {
      const mode = modes[id];
      const isOn = enabled.includes(id);
      const row = el("li", { className: "mode", "data-on": String(isOn) });

      const toggle = el("input", { type: "checkbox", className: "switch", "aria-label": `Show ${mode.label}`, "data-key": `on-${id}` });
      toggle.checked = isOn;
      const atLimit = !isOn && onCount >= M.LIMITS.enabled;
      const lastOne = isOn && onCount <= 1;
      toggle.disabled = atLimit || lastOne;
      if (atLimit) toggle.title = `Up to ${M.LIMITS.enabled} buttons can be on. Turn one off first.`;
      if (lastOne) toggle.title = "At least one button stays on.";
      toggle.addEventListener("change", () =>
        persist({ ...config, on: { ...config.on, [id]: toggle.checked } }, `${mode.label} ${toggle.checked ? "on" : "off"}.`)
      );

      const kind = mode.custom ? "Your own" : mode.edited ? "Edited" : "Built-in";
      const name = el("div", { className: "mode-name" }, [
        el("strong", { text: mode.label }),
        mode.locked ? el("span", { className: "lock", title: "Locked until you've tried", text: "🔒" }) : null,
        el("span", { className: `badge${mode.custom ? " own" : mode.edited ? " edited" : ""}`, text: kind }),
        el("span", { className: "note", text: mode.hint || "" })
      ]);

      const move = (step, arrow) => {
        const b = el("button", { type: "button", className: "icon", text: arrow, "aria-label": `Move ${mode.label} ${step < 0 ? "up" : "down"}`, "data-key": `${arrow}-${id}` });
        b.disabled = index + step < 0 || index + step >= config.order.length;
        b.addEventListener("click", () => {
          const order = config.order.slice();
          const [moved] = order.splice(index, 1);
          order.splice(index + step, 0, moved);
          persist({ ...config, order }, "Order saved.");
        });
        return b;
      };
      const edit = el("button", {
        type: "button",
        text: open.has(id) ? "Close" : "Edit",
        "aria-expanded": String(open.has(id)),
        "data-key": `edit-${id}`,
        on: {
          click: () => {
            if (open.has(id)) open.delete(id);
            else open.add(id);
            render();
          }
        }
      });
      row.append(el("div", { className: "mode-row" }, [toggle, name, el("span", { className: "tools" }, [move(-1, "↑"), move(1, "↓"), edit])]));
      if (open.has(id)) row.append(editor(id));
      list.appendChild(row);
    });
    if (focusKey) list.querySelector(`[data-key="${focusKey}"]`)?.focus();
  };

  $("addButton").addEventListener("click", async () => {
    if (config.custom.length >= M.LIMITS.custom) return;
    const id = M.newCustomId();
    const room = enabled.length < M.LIMITS.enabled;
    open.add(id);
    await persist(
      {
        ...config,
        custom: [...config.custom, { id, label: `My button ${config.custom.length + 1}`, hint: "", code: "none", lock: false }],
        order: [...config.order, id],
        on: { ...config.on, [id]: room }
      },
      room ? "Button added. Name it and write its prompt." : `Button added but off: up to ${M.LIMITS.enabled} can be on.`
    );
    $(`name-${id}`)?.select();
  });

  // ---- More: code language ----

  const language = $("codeLanguage");
  language.append(el("option", { value: "", text: "No preference" }), ...NS.settings.CODE_LANGUAGES.map((l) => el("option", { value: l, text: l })));
  NS.settings.load().then((settings) => {
    language.value = settings.codeLanguage;
  });
  language.addEventListener("change", async () => {
    const ok = await NS.settings.save({ codeLanguage: language.value });
    $("generalStatus").textContent = ok ? "Saved ✓" : "Couldn't save.";
  });

  // ---- Site access ----

  NS.access?.mountBanner($("accessBanner")).catch(() => {});

  const ready = reload().then(render);
  NS._buttonsReady = ready;
})();
