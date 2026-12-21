// "📋 Log this problem": a small form above the page button, prefilled from the page
// (date, problem, platform, rating, time spent, help used). The user fills in the rest
// (status, difficulty, topic, mistake, key insight, their own fields) and saves a row.
// Requires problemLog.js. Used by content.js.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  // Shown read-only at the top, not as inputs.
  const SUMMARY = new Set(["problem", "platform"]);
  // Choices with up to this many options are chips; longer lists are a dropdown.
  const CHIP_LIMIT = 5;

  let uid = 0;

  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null) continue;
      if (key === "className") node.className = value;
      else if (key === "text") node.textContent = value;
      else if (key in node && typeof value !== "string") node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  };

  // One input for a field. Returns { node, read() }.
  const control = (field, value, { topics }) => {
    const id = `cp-sidekick-log-${(uid += 1)}`;
    const labelNode = el("label", { className: "cp-sidekick-log-label", for: id, text: field.label });

    if (field.type === "choice" && field.options?.length && field.options.length <= CHIP_LIMIT) {
      let current = value || "";
      const group = el("div", { className: "cp-sidekick-chips", role: "group", "aria-labelledby": `${id}-l` });
      labelNode.id = `${id}-l`;
      labelNode.removeAttribute("for");
      for (const option of field.options) {
        const chip = el("button", { type: "button", className: "cp-sidekick-chip", text: option, "aria-pressed": String(option === current) });
        chip.addEventListener("click", () => {
          current = current === option ? "" : option;
          group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === current)));
        });
        group.appendChild(chip);
      }
      // Short choices (Status, Review) share a row.
      const half = field.options.length <= 3 ? " cp-sidekick-half" : "";
      return { node: el("div", { className: `cp-sidekick-log-field${half}` }, [labelNode, group]), read: () => current };
    }

    let input;
    if (field.type === "choice") {
      input = el("select", { id }, [el("option", { value: "", text: "—" }), ...field.options.map((o) => el("option", { value: o, text: o }))]);
      input.value = value || "";
    } else if (field.type === "longtext") {
      input = el("textarea", { id, rows: "2", placeholder: field.placeholder || "" });
      input.value = value || "";
    } else {
      const type = field.id === "date" ? "date" : field.id === "duration" || field.type === "number" ? "number" : "text";
      input = el("input", { id, type, placeholder: field.placeholder || "" });
      if (type === "number") {
        input.min = "0";
        input.step = "1";
        input.inputMode = "numeric";
      }
      input.value = value ?? "";
      if (field.id === "topic" && topics?.length) {
        const list = el("datalist", { id: `${id}-topics` }, topics.map((t) => el("option", { value: t })));
        input.setAttribute("list", list.id);
        return {
          node: el("div", { className: "cp-sidekick-log-field" }, [labelNode, input, list]),
          read: () => input.value.trim()
        };
      }
    }
    if (field.auto) input.classList.add("cp-sidekick-auto");
    return { node: el("div", { className: "cp-sidekick-log-field" }, [labelNode, input]), read: () => input.value.trim() };
  };

  // Opens the form inside container. options:
  //   fields: enabled fields (problemLog.enabledFields), values: prefilled values,
  //   topics: past topics, onSave(values) -> Promise<string message>, onClose().
  // Returns { panel, close }.
  const open = ({ container, fields, values, topics = [], onSave, onClose }) => {
    const panel = el("form", { className: "cp-sidekick-log", "aria-label": "Log this problem", novalidate: true, tabindex: "-1" });
    const problem = values.problem || {};
    const meta = [values.platform, values.rating].filter(Boolean).join(" · ");

    const close = () => {
      panel.remove();
      onClose?.();
    };

    const closeButton = el("button", { type: "button", className: "cp-sidekick-log-x", "aria-label": "Close", text: "×" });
    closeButton.addEventListener("click", close);
    const head = el("div", { className: "cp-sidekick-log-head" }, [el("strong", { text: "📋 Log this problem" }), closeButton]);
    const link = el("a", { href: problem.url || "#", target: "_blank", rel: "noopener", text: problem.text || problem.url || "This problem" });
    const summary = el("div", { className: "cp-sidekick-log-summary" }, [link, meta ? el("span", { text: meta }) : ""]);

    // What you fill in comes first; what was filled in for you (date, minutes, help
    // used…) sits below in a compact two-column block, still editable.
    const body = el("div", { className: "cp-sidekick-log-body" });
    const autoGrid = el("div", { className: "cp-sidekick-log-autogrid" });
    const readers = {};
    let touched = false;
    for (const field of fields) {
      if (SUMMARY.has(field.id) || (field.id === "rating" && values.rating)) continue;
      const { node, read } = control(field, values[field.id], { topics });
      readers[field.id] = read;
      (field.auto ? autoGrid : body).appendChild(node);
    }
    if (autoGrid.childElementCount) {
      body.append(el("div", { className: "cp-sidekick-log-autohead", text: "Filled in for you" }), autoGrid);
    }

    const status = el("span", { className: "cp-sidekick-log-status", role: "status" });
    const save = el("button", { type: "submit", className: "cp-sidekick-log-save", text: "Save" });
    const cancel = el("button", { type: "button", className: "cp-sidekick-log-cancel", text: "Cancel" });
    cancel.addEventListener("click", close);
    const foot = el("div", { className: "cp-sidekick-log-foot" }, [status, cancel, save]);

    panel.append(head, summary, body, foot);

    panel.addEventListener("input", () => {
      touched = true;
    });
    panel.addEventListener("click", (event) => {
      if (event.target.closest(".cp-sidekick-chip")) touched = true;
    });

    let saving = false;
    panel.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving) return;
      saving = true;
      save.disabled = true;
      status.textContent = "Saving…";
      const out = { ...values };
      for (const [id, read] of Object.entries(readers)) {
        const value = read();
        out[id] = id === "duration" && value !== "" ? Math.max(0, Math.round(Number(value))) : value;
      }
      try {
        const message = await onSave(out);
        close();
        return message;
      } catch (error) {
        status.textContent = error?.message || "Couldn't save. Try again.";
        save.disabled = false;
        saving = false;
      }
      return null;
    });

    // Keys typed here belong to the form, not to the site's own shortcuts.
    for (const type of ["keydown", "keyup", "keypress"]) {
      panel.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type !== "keydown") return;
        if (event.key === "Escape" && !touched) {
          event.preventDefault();
          close();
        } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          panel.requestSubmit ? panel.requestSubmit() : panel.dispatchEvent(new Event("submit", { cancelable: true }));
        }
      });
    }

    container.appendChild(panel);
    // Focus the form itself (Tab reaches the first field), so no choice looks picked.
    panel.focus();
    return { panel, close };
  };

  NS.logForm = { open };
})();
