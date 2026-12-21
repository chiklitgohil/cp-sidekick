// Problem log page: the log (copy / CSV / clear), the optional Google Sheet connection,
// and the column setup. Requires providers.js, promptBuilder.js and problemLog.js.
(function () {
  const NS = globalThis.CPSidekick;
  const log = NS.problemLog;
  const $ = (id) => document.getElementById(id);

  const LAST_COPY_KEY = "logLastCopied";
  const ERRORS = {
    url: "That isn't a web app URL. It looks like https://script.google.com/macros/s/…/exec",
    permission: "CP Sidekick wasn't allowed to reach script.google.com, so it can't send rows.",
    token:
      "The script's key doesn't match. Copy the script again, paste it over the old one, then Deploy → Manage deployments → edit → New version.",
    access: "Google asked for a sign-in. In the deployment, set \"Who has access\" to Anyone, and deploy again.",
    script: "The script answered with an error. Make sure the latest script is saved and deployed as a new version.",
    network: "Couldn't reach Google. Check your connection and try again.",
    http: "Couldn't reach Google. Check your connection and try again."
  };

  let fields = [];
  let rows = [];
  let connection = { url: "", token: "", sheet: log.DEFAULT_SHEET };

  const say = (id, text, tone = "") => {
    const node = $(id);
    node.textContent = text;
    node.dataset.tone = tone;
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_error) {
      return false;
    }
  };

  const local = {
    get: (key, fallback) => new Promise((resolve) => chrome.storage.local.get({ [key]: fallback }, (items) => resolve(items[key]))),
    set: (key, value) => new Promise((resolve) => chrome.storage.local.set({ [key]: value }, () => resolve()))
  };

  // Two clicks for anything destructive (no browser dialogs).
  const confirmTwice = (button, label, action) => {
    let armed = null;
    const original = button.textContent;
    button.addEventListener("click", async () => {
      if (!armed) {
        button.textContent = label();
        button.dataset.armed = "true";
        armed = setTimeout(() => {
          armed = null;
          button.textContent = original;
          delete button.dataset.armed;
        }, 4000);
        return;
      }
      clearTimeout(armed);
      armed = null;
      button.textContent = original;
      delete button.dataset.armed;
      await action();
    });
  };

  // ---- Your log ----

  const renderLog = async () => {
    const unsent = rows.filter((r) => !r.sent).length;
    const connected = Boolean(connection.url);
    $("logSummary").textContent = rows.length
      ? `${rows.length} problem${rows.length === 1 ? "" : "s"} logged${connected && unsent ? ` · ${unsent} waiting to go to your sheet` : ""}.`
      : "Nothing logged yet.";
    $("sendNow").hidden = !(connected && unsent);
    $("copyRows").disabled = !rows.length;
    $("downloadCsv").disabled = !rows.length;
    $("clearLog").disabled = !rows.length;

    const lastCopied = await local.get(LAST_COPY_KEY, 0);
    const fresh = rows.filter((r) => r.at > lastCopied).length;
    $("copyRows").textContent = lastCopied && fresh < rows.length ? `Copy ${fresh} new row${fresh === 1 ? "" : "s"}` : "Copy rows";
    $("copyRows").disabled = !rows.length || (lastCopied && fresh === 0);
    $("copyRows").title = lastCopied
      ? "Rows logged since your last copy, without the header, ready to paste under your existing rows. Shift-click copies everything with the header."
      : "All rows with a header row, ready to paste into a sheet.";

    const tbody = $("recent").querySelector("tbody");
    tbody.replaceChildren();
    const byId = Object.fromEntries(log.DEFAULT_FIELDS.map((f) => [f.id, f]));
    for (const row of rows.slice(-10).reverse()) {
      const tr = document.createElement("tr");
      const problem = row.values.problem || {};
      const link = document.createElement("a");
      link.href = problem.url || "#";
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = problem.text || problem.url || "";
      const cells = [log.textOf(byId.date, row.values.date), link, row.values.status || "", connected ? (row.sent ? "✓" : "waiting") : "–"];
      for (const cell of cells) {
        const td = document.createElement("td");
        td.append(cell);
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    $("recentWrap").hidden = !rows.length;
  };

  $("copyRows").addEventListener("click", async (event) => {
    const lastCopied = await local.get(LAST_COPY_KEY, 0);
    const all = event.shiftKey || !lastCopied;
    const picked = all ? rows : rows.filter((r) => r.at > lastCopied);
    const ok = await copyText(log.toTsv(picked, fields, { header: all }));
    if (ok) await local.set(LAST_COPY_KEY, Date.now());
    say("logStatus", ok ? `Copied ${picked.length} row${picked.length === 1 ? "" : "s"}${all ? " with the header" : ""}. Paste into your sheet.` : "Couldn't copy. Try again.", ok ? "ok" : "error");
    renderLog();
  });

  $("downloadCsv").addEventListener("click", () => {
    const blob = new Blob([log.toCsv(rows, fields)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `cp-sidekick-log-${log.today()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  const flush = async () => {
    const result = await NS.sendMessage({ type: NS.MSG.LOG_FLUSH });
    rows = await log.loadRows();
    renderLog();
    return result;
  };

  $("sendNow").addEventListener("click", async () => {
    say("logStatus", "Sending…");
    const result = await flush();
    if (result?.ok) say("logStatus", result.sent ? `Sent ${result.sent} row${result.sent === 1 ? "" : "s"} to your sheet.` : "Everything is already in your sheet.", "ok");
    else say("logStatus", ERRORS[result?.error] || ERRORS.network, "error");
  });

  confirmTwice(
    $("clearLog"),
    () => `Click again to delete ${rows.length} row${rows.length === 1 ? "" : "s"}`,
    async () => {
      rows = [];
      await log.saveRows(rows);
      await local.set(LAST_COPY_KEY, 0);
      say("logStatus", "Log cleared here. Your Google Sheet is not changed.", "ok");
      renderLog();
    }
  );

  // ---- Google Sheet ----

  const renderSheet = () => {
    const connected = Boolean(connection.url);
    $("sheetState").textContent = connected ? `Connected ✓ Rows go to the "${connection.sheet}" tab.` : "Not connected. Your log stays here; use Copy rows or CSV.";
    $("sheetState").dataset.tone = connected ? "ok" : "";
    $("connectedBox").hidden = !connected;
    $("setupSteps").hidden = connected;
    $("sheetTab").textContent = connection.sheet;
    $("sheetName").value = connection.sheet;
    $("webAppUrl").value = connection.url;
    $("scriptPreview").textContent = log.appsScript(connection);
  };

  const saveConnection = async (patch) => {
    connection = { ...connection, ...patch };
    await log.saveConnection(connection);
    renderSheet();
    renderLog();
  };

  $("sheetName").addEventListener("change", () => {
    const name = $("sheetName").value.trim() || log.DEFAULT_SHEET;
    saveConnection({ sheet: name });
    say("sheetStatus", "Tab name saved. Copy the script again so it uses this name.", "ok");
  });

  $("copyScript").addEventListener("click", async () => {
    const ok = await copyText(log.appsScript(connection));
    say("sheetStatus", ok ? "Script copied. Paste it into the Apps Script editor and save." : "Couldn't copy. Open \"Show the script\" and copy it from there.", ok ? "ok" : "error");
  });

  const requestPermission = () =>
    new Promise((resolve) => {
      try {
        chrome.permissions.request({ origins: log.SHEET_ORIGINS }, (granted) => resolve(!chrome.runtime.lastError && Boolean(granted)));
      } catch (_error) {
        resolve(false);
      }
    });

  $("connect").addEventListener("click", async () => {
    const url = $("webAppUrl").value.trim();
    if (!log.isWebAppUrl(url)) return say("sheetStatus", ERRORS.url, "error");
    // Asked on this click (browsers only allow it from a user action).
    if (!(await requestPermission())) return say("sheetStatus", ERRORS.permission, "error");
    say("sheetStatus", "Checking…");
    const result = await NS.sendMessage({ type: NS.MSG.LOG_TEST, url, token: connection.token });
    if (!result?.ok) return say("sheetStatus", ERRORS[result?.error] || ERRORS.network, "error");
    await saveConnection({ url });
    const sent = await flush();
    say("sheetStatus", sent?.sent ? `Connected. Sent ${sent.sent} earlier row${sent.sent === 1 ? "" : "s"} to your sheet.` : "Connected. New rows will go to your sheet.", "ok");
  });

  $("testConnection").addEventListener("click", async () => {
    say("sheetStatus", "Checking…");
    const result = await NS.sendMessage({ type: NS.MSG.LOG_TEST, url: connection.url, token: connection.token });
    say("sheetStatus", result?.ok ? "Connection works." : ERRORS[result?.error] || ERRORS.network, result?.ok ? "ok" : "error");
  });

  confirmTwice(
    $("disconnect"),
    () => "Click again to disconnect",
    async () => {
      await saveConnection({ url: "" });
      say("sheetStatus", "Disconnected. Your sheet keeps its rows; new rows stay here.", "ok");
    }
  );

  // ---- Columns ----

  const typeName = (field) => (field.auto ? "Auto" : log.FIELD_TYPES[field.type] || "Text");

  const saveFields = async (message = "Saved.") => {
    fields = log.sanitizeFields(fields);
    await log.saveFields(fields);
    renderFields();
    renderLog();
    say("fieldsStatus", message, "ok");
  };

  const renderFields = () => {
    const list = $("fields");
    const focused = document.activeElement?.dataset?.focusKey;
    list.replaceChildren();
    fields.forEach((field, index) => {
      const li = document.createElement("li");
      li.className = "field";
      li.dataset.enabled = String(field.enabled);

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.className = "switch";
      toggle.checked = field.enabled;
      toggle.disabled = Boolean(field.locked);
      toggle.setAttribute("aria-label", `Include ${field.label}`);
      if (field.locked) toggle.title = "The Problem column is always included.";
      toggle.addEventListener("change", () => {
        field.enabled = toggle.checked;
        saveFields(`${field.label} ${toggle.checked ? "on" : "off"}.`);
      });

      const name = document.createElement("input");
      name.type = "text";
      name.className = "field-name";
      name.value = field.label;
      name.maxLength = 60;
      name.dataset.focusKey = `name-${field.id}`;
      name.setAttribute("aria-label", "Column name");
      name.addEventListener("change", () => {
        field.label = name.value.trim() || field.label;
        saveFields("Column renamed. Your sheet gets a new column with this name.");
      });

      const badge = document.createElement("span");
      badge.className = `badge${field.auto ? " auto" : ""}`;
      badge.textContent = typeName(field);

      li.append(toggle, name, badge);

      if (field.type === "choice") {
        const options = document.createElement("input");
        options.type = "text";
        options.className = "field-options";
        options.value = (field.options || []).join(", ");
        options.dataset.focusKey = `opts-${field.id}`;
        options.setAttribute("aria-label", `${field.label} choices, separated by commas`);
        options.title = "Choices, separated by commas";
        options.addEventListener("change", () => {
          field.options = options.value.split(",").map((o) => o.trim()).filter(Boolean);
          saveFields("Choices saved.");
        });
        li.appendChild(options);
      }

      const tools = document.createElement("span");
      tools.className = "field-tools";
      const move = (step, text) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "icon";
        b.textContent = text;
        b.dataset.focusKey = `${text}-${field.id}`;
        b.setAttribute("aria-label", `Move ${field.label} ${step < 0 ? "up" : "down"}`);
        b.disabled = index + step < 0 || index + step >= fields.length;
        b.addEventListener("click", () => {
          const [moved] = fields.splice(index, 1);
          fields.splice(index + step, 0, moved);
          saveFields("Order saved.");
        });
        return b;
      };
      tools.append(move(-1, "↑"), move(1, "↓"));
      if (field.custom) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "icon";
        remove.textContent = "✕";
        remove.setAttribute("aria-label", `Remove ${field.label}`);
        remove.addEventListener("click", () => {
          fields.splice(index, 1);
          saveFields(`${field.label} removed. Rows already logged keep their values in the sheet.`);
        });
        tools.appendChild(remove);
      }
      li.appendChild(tools);
      list.appendChild(li);
    });
    if (focused) list.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`)?.focus();
  };

  for (const [value, text] of Object.entries(log.FIELD_TYPES)) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    $("newFieldType").appendChild(option);
  }

  $("addField").addEventListener("submit", (event) => {
    event.preventDefault();
    const label = $("newFieldName").value.trim();
    if (!label) return say("fieldsStatus", "Give the column a name first.", "error");
    const type = $("newFieldType").value;
    const field = { id: log.newFieldId(), label, type, enabled: true, custom: true };
    if (type === "choice") field.options = ["Yes", "No"];
    fields.push(field);
    $("newFieldName").value = "";
    saveFields(type === "choice" ? `${label} added. Edit its choices next to it.` : `${label} added.`);
  });

  confirmTwice(
    $("resetFields"),
    () => "Click again to reset columns",
    async () => {
      fields = log.sanitizeFields([]);
      await saveFields("Columns reset to the defaults.");
    }
  );

  // ---- Start ----

  const start = async () => {
    [fields, rows, connection] = await Promise.all([log.loadFields(), log.loadRows(), log.loadConnection()]);
    if (!connection.token) {
      connection.token = log.newToken();
      await log.saveConnection(connection);
    }
    renderSheet();
    renderFields();
    renderLog();
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[log.ROWS_KEY]) {
      log.loadRows().then((loaded) => {
        rows = loaded;
        renderLog();
      });
    }
  });

  start();
})();
