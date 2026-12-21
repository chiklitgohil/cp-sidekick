// Problem log: one row per "📋 Log this problem", kept in the extension and, if the
// user connects one, appended to their own Google Sheet through an Apps Script web app
// they deploy themselves. Copy rows / CSV work without any connection.
//
// Storage:
//   sync  "logFields"     -> [{ id, label, enabled, type?, options?, custom? }]  (column setup)
//   local "problemLog"    -> [{ id, at, values: { <fieldId>: value }, sent?: true }]
//   local "logConnection" -> { url, token, sheet }
// Values are keyed by field id, so renaming or reordering columns keeps old rows.
// The "problem" value is { text, url }: the page's title, linked to the problem.
//
// Nothing here is ever put into an AI prompt (ratings and tags are spoilers there).
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  const FIELDS_KEY = "logFields";
  const ROWS_KEY = "problemLog";
  const CONNECTION_KEY = "logConnection";
  const MAX_ROWS = 5000;
  const DEFAULT_SHEET = "CP Sidekick log";

  // Types a user can pick for their own fields. Auto fields are filled from the page.
  const FIELD_TYPES = {
    text: "Short text",
    longtext: "Long text",
    choice: "Choice",
    number: "Number"
  };

  // Defaults follow a common practice-log layout; every field can be renamed,
  // reordered or turned off, and users can add their own.
  const BUILT_IN = [
    { id: "date", label: "Date", auto: true, kind: "date" },
    { id: "problem", label: "Problem", auto: true, kind: "link", locked: true },
    { id: "platform", label: "Platform", auto: true },
    {
      id: "difficulty",
      label: "Perceived Difficulty",
      type: "choice",
      options: ["Very Easy", "Easy", "Medium", "Hard", "Very Hard"]
    },
    { id: "rating", label: "Rating", auto: true },
    { id: "topic", label: "Topic", type: "text", placeholder: "e.g. greedy, math" },
    { id: "status", label: "Status", type: "choice", options: ["Solved", "Unsolved"] },
    { id: "review", label: "Review", type: "choice", options: ["Not due", "Due"] },
    { id: "duration", label: "Duration (min)", auto: true, kind: "number" },
    { id: "mistake", label: "Mistake", type: "longtext", placeholder: "What went wrong? What would you do differently?" },
    { id: "insight", label: "Key Insight", type: "longtext", placeholder: "What unlocked it?" },
    { id: "help", label: "Help used", auto: true },
    { id: "tags", label: "Judge tags", auto: true, enabled: false },
    { id: "learnt", label: "What I learnt", type: "longtext", enabled: false, placeholder: "A trick, a function, a pattern" },
    { id: "complexity", label: "Complexity", type: "text", enabled: false, placeholder: "e.g. O(n log n) time, O(n) space" }
  ];
  const BUILT_IN_BY_ID = Object.fromEntries(BUILT_IN.map((f) => [f.id, f]));

  const LIMITS = { label: 60, options: 20, option: 40, fields: 40 };

  const cleanText = (value, max) =>
    String(value ?? "")
      .replace(/[\u0000-\u001f]/g, " ")
      .trim()
      .slice(0, max);

  const cleanOptions = (list) => {
    const seen = new Set();
    return (Array.isArray(list) ? list : String(list || "").split(","))
      .map((o) => cleanText(o, LIMITS.option))
      .filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()))
      .slice(0, LIMITS.options);
  };

  // Full field definition: the built-in (or custom) definition plus the user's choices.
  const withDefaults = (f) => {
    const base = BUILT_IN_BY_ID[f.id];
    if (base) {
      return {
        ...base,
        label: f.label || base.label,
        enabled: base.locked ? true : f.enabled ?? base.enabled ?? true,
        ...(base.type === "choice" ? { options: f.options?.length ? f.options : base.options } : {})
      };
    }
    return { ...f };
  };

  // Validates a stored field list: known built-ins in the user's order (missing ones
  // appended), valid custom fields, unique column names (they're the sheet's headers).
  const sanitizeFields = (raw) => {
    const out = [];
    const used = new Set();
    for (const entry of Array.isArray(raw) ? raw : []) {
      if (!entry || typeof entry !== "object" || used.has(entry.id)) continue;
      const base = BUILT_IN_BY_ID[entry.id];
      if (base) {
        const field = { id: base.id, label: cleanText(entry.label, LIMITS.label) || base.label, enabled: entry.enabled !== false };
        if (base.type === "choice") field.options = cleanOptions(entry.options).length ? cleanOptions(entry.options) : base.options;
        out.push(field);
      } else if (/^c_[a-z0-9]{1,16}$/.test(entry.id) && FIELD_TYPES[entry.type]) {
        const label = cleanText(entry.label, LIMITS.label);
        if (!label) continue;
        const field = { id: entry.id, label, enabled: entry.enabled !== false, type: entry.type, custom: true };
        if (entry.type === "choice") field.options = cleanOptions(entry.options);
        out.push(field);
      } else {
        continue;
      }
      used.add(entry.id);
    }
    for (const base of BUILT_IN) {
      if (used.has(base.id)) continue;
      const field = { id: base.id, label: base.label, enabled: base.enabled !== false };
      if (base.type === "choice") field.options = base.options;
      out.push(field);
    }
    // Column names double as sheet headers: keep them unique.
    const labels = new Set();
    for (const field of out) {
      let label = field.label;
      for (let n = 2; labels.has(label.toLowerCase()); n += 1) label = `${field.label} (${n})`;
      field.label = label;
      labels.add(label.toLowerCase());
    }
    return out.slice(0, LIMITS.fields).map(withDefaults);
  };

  const DEFAULT_FIELDS = sanitizeFields([]);

  // What's stored: only the user's choices, not the built-in definitions.
  const storableFields = (fields) =>
    sanitizeFields(fields).map((f) => {
      const stored = { id: f.id, label: f.label, enabled: f.enabled };
      if (f.custom) Object.assign(stored, { type: f.type, custom: true });
      if (f.type === "choice") stored.options = f.options;
      return stored;
    });

  const newFieldId = () => `c_${Math.random().toString(36).slice(2, 10)}`;

  // ---- Values ----

  const pad = (n) => String(n).padStart(2, "0");
  const today = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  // "Hint ×2, Debug" from { hints: 2, debug: 1 }, in the modes' own order.
  const formatHelp = (modes = {}) => {
    const all = NS.promptModes || {};
    const order = Object.keys(all).length ? Object.keys(all) : Object.keys(modes);
    return order
      .filter((id) => modes[id] > 0)
      .map((id) => `${all[id]?.short || id}${modes[id] > 1 ? ` ×${modes[id]}` : ""}`)
      .join(", ");
  };

  // Values filled in from the page and the extension.
  // page: { title, url, platform, rating, tags, spentMs, modes }
  const autoValues = (page, now = new Date()) => ({
    date: today(now),
    problem: { text: cleanText(page.title, 300) || page.url || "", url: page.url || "" },
    platform: page.platform || "",
    rating: page.rating == null ? "" : String(page.rating),
    duration: Number.isFinite(page.spentMs) ? Math.round(page.spentMs / 60000) : "",
    help: formatHelp(page.modes),
    tags: (page.tags || []).join(", ")
  });

  // Plain text of one cell (what the sheet shows).
  const textOf = (field, value) => {
    if (value == null) return "";
    if (field.id === "problem" && typeof value === "object") return value.text || value.url || "";
    return String(value);
  };

  // ---- Export: Copy rows (TSV) and CSV ----

  // Text that a spreadsheet would run as a formula is kept as text.
  const FORMULA_START = /^[=+@]|^-[^\d\s.]/;
  const guard = (text) => (FORMULA_START.test(text) ? `'${text}` : text);
  const quoteFormula = (text) => `"${String(text).replace(/"/g, '""')}"`;

  // One cell for paste/CSV. The Problem cell is a HYPERLINK formula: the title, linked.
  const exportCell = (field, value) => {
    if (field.id === "problem" && value && typeof value === "object" && value.url) {
      return `=HYPERLINK(${quoteFormula(value.url)},${quoteFormula(value.text || value.url)})`;
    }
    return guard(textOf(field, value));
  };

  const enabledFields = (fields) => sanitizeFields(fields).filter((f) => f.enabled);

  // [header, ...rows] as arrays of strings, oldest row first.
  const toTable = (rows, fields) => {
    const columns = enabledFields(fields);
    return [columns.map((f) => f.label), ...rows.map((row) => columns.map((f) => exportCell(f, row.values?.[f.id])))];
  };

  // CSV quotes cells with commas, quotes or line breaks. Tab-separated paste quotes only
  // cells with tabs or line breaks (or a leading quote), so the HYPERLINK formula's own
  // quotes reach the spreadsheet untouched.
  const NEEDS_QUOTES = { ",": /[",\r\n]/, "\t": /[\t\r\n]|^"/ };
  const delimited = (table, sep) =>
    table
      .map((cells) => cells.map((cell) => (NEEDS_QUOTES[sep].test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(sep))
      .join("\r\n");

  // Tab-separated: pastes into Google Sheets or Excel as cells.
  const toTsv = (rows, fields, { header = true } = {}) => {
    const table = toTable(rows, fields);
    return delimited(header ? table : table.slice(1), "\t");
  };
  // CSV with a UTF-8 BOM so Excel reads non-English text correctly.
  const toCsv = (rows, fields) => `\ufeff${delimited(toTable(rows, fields), ",")}\r\n`;

  // ---- Sheet payload (Apps Script) ----

  // One row as [{ h: header, v: text, url?, k? }] for the user's Apps Script.
  const sheetRow = (row, fields) =>
    enabledFields(fields).map((f) => {
      const value = row.values?.[f.id];
      const cell = { h: f.label, v: textOf(f, value) };
      if (f.id === "problem" && value?.url) cell.url = value.url;
      if (f.id === "date") cell.k = "date";
      else if (f.id === "duration" || f.type === "number" || (f.id === "rating" && /^\d+$/.test(cell.v))) cell.k = "number";
      return cell;
    });

  const newToken = () => {
    const bytes = new Uint8Array(18);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  };

  const jsString = (value) => JSON.stringify(String(value));

  // The script the user pastes into their sheet (Extensions -> Apps Script). It only
  // appends rows: columns are matched by header name (missing ones are added), so the
  // user can reorder or add columns in the sheet freely. The token keeps others out.
  const appsScript = ({ token, sheet = DEFAULT_SHEET }) => `// CP Sidekick: adds your logged problems to this spreadsheet.
// Deploy: Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
// Then paste the web app URL into CP Sidekick's Problem log settings.
// The token below is the key: anyone with it and the URL can add rows, so keep both private.
const TOKEN = ${jsString(token)};
const SHEET = ${jsString(sheet)};

function doPost(e) {
  const reply = (body) => ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: "bad-request" });
  }
  if (!body || body.token !== TOKEN) return reply({ ok: false, error: "bad-token" });
  if (body.test) return reply({ ok: true, sheet: SHEET });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = book.getSheetByName(SHEET) || book.insertSheet(SHEET);
    const width = sheet.getLastColumn();
    const headers = width ? sheet.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
    let added = 0;
    (body.rows || []).forEach(function (row) {
      row.forEach(function (cell) {
        if (headers.indexOf(cell.h) === -1) {
          headers.push(cell.h);
          sheet.getRange(1, headers.length).setValue(cell.h).setFontWeight("bold");
        }
      });
      const r = Math.max(sheet.getLastRow(), 1) + 1;
      row.forEach(function (cell) {
        const range = sheet.getRange(r, headers.indexOf(cell.h) + 1);
        const text = String(cell.v == null ? "" : cell.v);
        if (cell.url) {
          range.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(text || cell.url).setLinkUrl(cell.url).build());
        } else if (cell.k === "date" && /^\\d{4}-\\d{2}-\\d{2}$/.test(text)) {
          const p = text.split("-");
          range.setValue(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).setNumberFormat("dd-mmm-yyyy");
        } else if (cell.k === "number" && text !== "" && !isNaN(Number(text))) {
          range.setValue(Number(text));
        } else {
          // A leading apostrophe keeps text that looks like a formula as plain text.
          range.setValue(/^[=+\\-@]/.test(text) ? "'" + text : text);
        }
      });
      added += 1;
    });
    return reply({ ok: true, added: added });
  } finally {
    lock.releaseLock();
  }
}
`;

  // Only Apps Script web app URLs are accepted (the extension asks permission for these hosts).
  const SHEET_ORIGINS = ["https://script.google.com/*", "https://script.googleusercontent.com/*"];
  const isWebAppUrl = (url) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec(?:\?.*)?$/.test(String(url || "").trim());

  // ---- Storage ----

  const area = (name) => {
    try {
      return globalThis.chrome?.storage?.[name] || null;
    } catch (_error) {
      return null;
    }
  };

  const get = (name, key, fallback) =>
    new Promise((resolve) => {
      const store = area(name);
      if (!store) return resolve(fallback);
      try {
        store.get({ [key]: fallback }, (items) => resolve(globalThis.chrome?.runtime?.lastError ? fallback : items?.[key] ?? fallback));
      } catch (_error) {
        resolve(fallback);
      }
    });

  const set = (name, key, value) =>
    new Promise((resolve) => {
      const store = area(name);
      if (!store) return resolve(false);
      try {
        store.set({ [key]: value }, () => resolve(!globalThis.chrome?.runtime?.lastError));
      } catch (_error) {
        resolve(false);
      }
    });

  const loadFields = async () => sanitizeFields(await get("sync", FIELDS_KEY, []));
  const saveFields = (fields) => set("sync", FIELDS_KEY, storableFields(fields));

  const loadRows = async () => {
    const rows = await get("local", ROWS_KEY, []);
    return Array.isArray(rows) ? rows.filter((r) => r && typeof r === "object" && r.values) : [];
  };
  const saveRows = (rows) => set("local", ROWS_KEY, rows.slice(-MAX_ROWS));

  const addRow = async (values, now = Date.now()) => {
    const rows = await loadRows();
    const row = { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now, values };
    rows.push(row);
    await saveRows(rows);
    return row;
  };

  const markSent = async (ids) => {
    const wanted = new Set(ids);
    const rows = await loadRows();
    for (const row of rows) if (wanted.has(row.id)) row.sent = true;
    await saveRows(rows);
  };

  const loadConnection = async () => {
    const value = await get("local", CONNECTION_KEY, {});
    return {
      url: isWebAppUrl(value?.url) ? value.url.trim() : "",
      token: typeof value?.token === "string" ? value.token : "",
      sheet: cleanText(value?.sheet, 100) || DEFAULT_SHEET
    };
  };
  const saveConnection = (connection) => set("local", CONNECTION_KEY, connection);

  // Topics used before, newest first, for suggestions in the form.
  const pastTopics = (rows, limit = 50) => {
    const seen = new Set();
    const out = [];
    for (let i = rows.length - 1; i >= 0 && out.length < limit; i -= 1) {
      for (const part of String(rows[i].values?.topic || "").split(",")) {
        const topic = part.trim();
        if (topic && !seen.has(topic.toLowerCase())) {
          seen.add(topic.toLowerCase());
          out.push(topic);
        }
      }
    }
    return out;
  };

  NS.problemLog = {
    FIELDS_KEY,
    ROWS_KEY,
    CONNECTION_KEY,
    MAX_ROWS,
    DEFAULT_SHEET,
    FIELD_TYPES,
    BUILT_IN,
    DEFAULT_FIELDS,
    SHEET_ORIGINS,
    sanitizeFields,
    storableFields,
    enabledFields,
    newFieldId,
    today,
    formatHelp,
    autoValues,
    textOf,
    exportCell,
    toTable,
    toTsv,
    toCsv,
    sheetRow,
    newToken,
    appsScript,
    isWebAppUrl,
    loadFields,
    saveFields,
    loadRows,
    saveRows,
    addRow,
    markSent,
    loadConnection,
    saveConnection,
    pastTopics
  };

  if (typeof module !== "undefined") module.exports = NS.problemLog;
})();
