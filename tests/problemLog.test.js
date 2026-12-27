const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");

// Storage + permissions mock, shared by the log module and the background script.
const store = { sync: {}, local: {} };
let granted = true;
const area = (name) => ({
  get: (defaults, cb) => cb({ ...defaults, ...JSON.parse(JSON.stringify(store[name])) }),
  set: (patch, cb) => {
    Object.assign(store[name], JSON.parse(JSON.stringify(patch)));
    cb && cb();
  }
});
global.chrome = {
  runtime: { onMessage: { addListener() {} }, lastError: undefined },
  tabs: { onRemoved: { addListener() {} } },
  storage: { sync: area("sync"), local: area("local") },
  permissions: { contains: (_query, cb) => cb(granted) }
};

require("../src/shared/providers.js");
require("../src/promptBuilder.js");
const log = require("../src/shared/problemLog.js");
const { flushLog, testSheet } = require("../src/background.js");

const reset = () => {
  store.sync = {};
  store.local = {};
  granted = true;
};

const CF = {
  title: "Problem - 835A - Codeforces",
  url: "https://codeforces.com/problemset/problem/835/A",
  platform: "Codeforces",
  rating: 800,
  tags: ["math"],
  spentMs: 31 * 60000 + 20000,
  modes: { hints: 2, debug: 1 }
};
const DAY = new Date(2026, 11, 21, 15, 30);

// ---- Columns ----

test("default columns follow the practice-log layout; extras start off", () => {
  const on = log.DEFAULT_FIELDS.filter((f) => f.enabled).map((f) => f.label);
  assert.deepEqual(on, [
    "Date",
    "Problem",
    "Platform",
    "Perceived Difficulty",
    "Rating",
    "Topic",
    "Status",
    "Review",
    "Duration (min)",
    "Mistake",
    "Key Insight",
    "Help used"
  ]);
  const off = log.DEFAULT_FIELDS.filter((f) => !f.enabled).map((f) => f.id);
  assert.deepEqual(off, ["tags", "learnt", "complexity"]);
});

test("columns: renamed, reordered, turned off, custom added; bad entries dropped; names unique", () => {
  const fields = log.sanitizeFields([
    { id: "status", label: "Result", options: "AC, WA, TLE" },
    { id: "date", enabled: false },
    { id: "problem", enabled: false },
    { id: "c_mood1", label: "Mood", type: "choice", options: ["ok", "OK", "bad"] },
    { id: "c_bad", label: "", type: "text" },
    { id: "c_x", label: "Weird", type: "html" },
    { id: "nope", label: "Unknown" },
    { id: "c_dup", label: "Topic", type: "text" }
  ]);
  assert.deepEqual(fields.slice(0, 5).map((f) => f.label), ["Result", "Date", "Problem", "Mood", "Topic"]);
  assert.deepEqual(fields[0].options, ["AC", "WA", "TLE"]);
  assert.equal(fields[1].enabled, false);
  assert.equal(fields[2].enabled, true, "Problem is always included");
  assert.deepEqual(fields[3].options, ["ok", "bad"], "duplicate choices removed");
  assert.equal(fields.find((f) => f.id === "topic").label, "Topic (2)", "the built-in Topic yields to the user's column");
  assert.equal(fields.length, log.BUILT_IN.length + 2, "missing built-ins are appended");
  assert.ok(!fields.some((f) => ["c_bad", "c_x", "nope"].includes(f.id)));
});

test("storing columns keeps only the user's choices", () => {
  const stored = log.storableFields(log.DEFAULT_FIELDS);
  assert.deepEqual(stored[0], { id: "date", label: "Date", enabled: true });
  assert.deepEqual(stored[3], {
    id: "difficulty",
    label: "Perceived Difficulty",
    enabled: true,
    options: ["Very Easy", "Easy", "Medium", "Hard", "Very Hard"]
  });
});

// ---- Values and export ----

test("auto values: date, the page title linked to the problem, minutes, help used", () => {
  const values = log.autoValues(CF, DAY);
  assert.equal(values.date, "2026-12-21");
  assert.deepEqual(values.problem, { text: "Problem - 835A - Codeforces", url: CF.url });
  assert.equal(values.platform, "Codeforces");
  assert.equal(values.rating, "800");
  assert.equal(values.duration, 31);
  assert.equal(values.help, "Hint ×2, Debug");
  assert.equal(values.tags, "math");
});

test("Copy rows: the Problem cell is the page title, linked (one cell); text is safe to paste", () => {
  const values = {
    ...log.autoValues({ ...CF, title: 'Say "hi" - 1A - Codeforces' }, DAY),
    status: "Solved",
    topic: "=IMPORTXML(1)",
    mistake: "line one\nline two\twith a tab"
  };
  const tsv = log.toTsv([{ values }], log.DEFAULT_FIELDS);
  const [header, row] = tsv.split("\r\n");
  assert.equal(header.split("\t")[1], "Problem");
  const cells = row.split("\t");
  assert.equal(cells[1], `=HYPERLINK("${CF.url}","Say ""hi"" - 1A - Codeforces")`);
  assert.equal(cells[5], "'=IMPORTXML(1)", "a formula typed as text stays text");
  assert.match(tsv, /"line one\nline two\twith a tab"/, "cells with line breaks or tabs are quoted");
  assert.equal(log.toTsv([{ values }], log.DEFAULT_FIELDS, { header: false }).split("\r\n")[0].split("\t")[0], "2026-12-21");
});

test("CSV: BOM for Excel, commas quoted, same linked Problem cell", () => {
  const values = { ...log.autoValues(CF, DAY), topic: "greedy, math" };
  const csv = log.toCsv([{ values }], log.DEFAULT_FIELDS);
  assert.ok(csv.startsWith("\ufeffDate,Problem,"));
  assert.match(csv, /"=HYPERLINK\(""https:\/\/codeforces\.com\/problemset\/problem\/835\/A"",""Problem - 835A - Codeforces""\)"/);
  assert.match(csv, /,"greedy, math",/);
});

test("sheet row: headers from column names, link and kinds for the script", () => {
  const values = { ...log.autoValues(CF, DAY), status: "Solved" };
  const cells = log.sheetRow({ values }, log.DEFAULT_FIELDS);
  assert.deepEqual(cells[0], { h: "Date", v: "2026-12-21", k: "date" });
  assert.deepEqual(cells[1], { h: "Problem", v: "Problem - 835A - Codeforces", url: CF.url });
  assert.deepEqual(cells.find((c) => c.h === "Rating"), { h: "Rating", v: "800", k: "number" });
  assert.deepEqual(cells.find((c) => c.h === "Duration (min)"), { h: "Duration (min)", v: "31", k: "number" });
  assert.equal(cells.length, 12, "only enabled columns");
});

test("past topics feed the Topic suggestions, newest first, without repeats", () => {
  const rows = [{ values: { topic: "math, Greedy" } }, { values: { topic: "dp" } }, { values: { topic: "greedy, bits" } }];
  assert.deepEqual(log.pastTopics(rows), ["greedy", "bits", "dp", "math"]);
});

test("only Apps Script web app URLs are accepted", () => {
  assert.ok(log.isWebAppUrl("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec"));
  assert.ok(!log.isWebAppUrl("https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/dev"));
  assert.ok(!log.isWebAppUrl("https://evil.example/macros/s/AKfycbx1234567890abcdefghij/exec"));
  assert.ok(!log.isWebAppUrl("http://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec"));
});

// ---- The Apps Script, run against a fake spreadsheet ----

const fakeSpreadsheet = (initial = {}) => {
  const sheets = {};
  for (const [name, grid] of Object.entries(initial)) sheets[name] = grid.map((r) => r.slice());
  const makeSheet = (grid) => {
    const cell = (r, c) => ({
      setValue(v) {
        while (grid.length < r) grid.push([]);
        grid[r - 1][c - 1] = v;
        return this;
      },
      setRichTextValue(rt) {
        return this.setValue({ text: rt.text, link: rt.link });
      },
      setFontWeight() {
        return this;
      },
      setNumberFormat(f) {
        grid[r - 1][c - 1] = { date: grid[r - 1][c - 1], format: f };
        return this;
      }
    });
    return {
      getLastColumn: () => (grid[0] ? grid[0].filter((v) => v !== undefined).length : 0),
      getLastRow: () => grid.length,
      getRange: (r, c, rows, cols) =>
        rows ? { getValues: () => [grid[r - 1].slice(c - 1, c - 1 + cols)] } : cell(r, c)
    };
  };
  const book = {
    getSheetByName: (name) => (sheets[name] ? makeSheet(sheets[name]) : null),
    insertSheet: (name) => makeSheet((sheets[name] = []))
  };
  const env = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => book,
      newRichTextValue: () => {
        const rt = {};
        const builder = {
          setText: (t) => ((rt.text = t), builder),
          setLinkUrl: (l) => ((rt.link = l), builder),
          build: () => rt
        };
        return builder;
      }
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }
  };
  return { sheets, env };
};

const runScript = (source, env, body) => {
  // eslint-disable-next-line no-new-func
  const doPost = new Function(...Object.keys(env), `${source}\nreturn doPost;`)(...Object.values(env));
  return doPost({ postData: { contents: JSON.stringify(body) } });
};

test("Apps Script: appends by header name into the user's own columns, adds missing ones", () => {
  const { sheets, env } = fakeSpreadsheet({
    "My log": [["Problem", "Date", "Status", "Notes"]]
  });
  const source = log.appsScript({ token: "secret", sheet: "My log" });
  const values = { ...log.autoValues(CF, DAY), status: "Solved", topic: "=1+1" };
  const keep = ["date", "problem", "status", "topic", "duration"];
  const fields = log.sanitizeFields([]).map((f) => ({ ...f, enabled: keep.includes(f.id) }));
  const reply = runScript(source, env, { token: "secret", rows: [log.sheetRow({ values }, fields)] });
  assert.deepEqual(reply, { ok: true, added: 1 });
  const [header, row] = sheets["My log"];
  assert.deepEqual(header, ["Problem", "Date", "Status", "Notes", "Topic", "Duration (min)"]);
  assert.deepEqual(row[0], { text: "Problem - 835A - Codeforces", link: CF.url }, "title, linked, in one cell");
  assert.equal(row[1].format, "dd-mmm-yyyy");
  assert.equal(row[1].date.getDate(), 21);
  assert.equal(row[2], "Solved");
  assert.equal(row[3], undefined, "the user's own column is left alone");
  assert.equal(row[4], "'=1+1", "formula-looking text stays text");
  assert.equal(row[5], 31);
});

test("Apps Script: wrong token is refused; a test call writes nothing; a new tab gets headers", () => {
  const { sheets, env } = fakeSpreadsheet();
  const source = log.appsScript({ token: "secret" });
  assert.deepEqual(runScript(source, env, { token: "nope", rows: [[{ h: "A", v: "1" }]] }), { ok: false, error: "bad-token" });
  assert.deepEqual(runScript(source, env, { token: "secret", test: true }), { ok: true, sheet: log.DEFAULT_SHEET });
  assert.equal(sheets[log.DEFAULT_SHEET], undefined);
  runScript(source, env, { token: "secret", rows: [[{ h: "A", v: "1" }, { h: "B", v: "x" }]] });
  assert.deepEqual(sheets[log.DEFAULT_SHEET], [["A", "B"], ["1", "x"]]);
});

// ---- Sending (background) ----

const URL_OK = "https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec";
const reply = (body, ok = true) => async () => ({ ok, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });

test("not connected: rows stay in the log and nothing is sent", async () => {
  reset();
  await log.addRow({ date: "2026-12-21" });
  let called = false;
  const result = await flushLog(async () => {
    called = true;
  });
  assert.deepEqual(result, { ok: true, connected: false });
  assert.equal(called, false);
});

test("connected: unsent rows are posted once, oldest first, then marked sent", async () => {
  reset();
  await log.saveConnection({ url: URL_OK, token: "secret", sheet: "Log" });
  await log.addRow({ ...log.autoValues(CF, DAY), status: "Solved" }, 1);
  await log.addRow({ ...log.autoValues(CF, DAY), status: "Unsolved" }, 2);
  const bodies = [];
  const fetchImpl = async (url, init) => {
    assert.equal(url, URL_OK);
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "omit");
    bodies.push(JSON.parse(init.body));
    return { ok: true, text: async () => JSON.stringify({ ok: true, added: 2 }) };
  };
  const result = await flushLog(fetchImpl);
  assert.deepEqual(result, { ok: true, connected: true, sent: 2, pending: 0 });
  assert.equal(bodies[0].token, "secret");
  assert.deepEqual(bodies[0].rows.map((r) => r.find((c) => c.h === "Status").v), ["Solved", "Unsolved"]);
  assert.ok((await log.loadRows()).every((r) => r.sent));
  const again = await flushLog(fetchImpl);
  assert.equal(again.sent, 0);
  assert.equal(bodies.length, 1, "nothing sent twice");
});

test("send failures keep rows queued and say why", async () => {
  reset();
  await log.saveConnection({ url: URL_OK, token: "secret" });
  await log.addRow({ status: "Solved" });
  assert.equal((await flushLog(reply("<html>Sign in</html>"))).error, "access");
  assert.equal((await flushLog(reply({ ok: false, error: "bad-token" }))).error, "token");
  const failed = await flushLog(async () => {
    throw new Error("offline");
  });
  assert.deepEqual(failed, { ok: false, connected: true, sent: 0, pending: 1, error: "network" });
  granted = false;
  assert.equal((await flushLog(reply({ ok: true }))).error, "permission");
  assert.equal((await log.loadRows())[0].sent, undefined);
});

test("connection test: checks the URL and the token without adding rows", async () => {
  reset();
  assert.deepEqual(await testSheet({ url: "https://example.com", token: "t" }), { ok: false, error: "url" });
  let body = null;
  const ok = await testSheet({ url: URL_OK, token: "t" }, async (_u, init) => {
    body = JSON.parse(init.body);
    return { ok: true, text: async () => JSON.stringify({ ok: true, sheet: "Log" }) };
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(body, { token: "t", test: true });
});

// ---- Rating and tags from the judges (log only) ----

test("judges give the log their rating and tags", async () => {
  require("../src/platforms/domText.js");
  require("../src/platforms/submissions.js");
  const codeforces = require("../src/platforms/codeforces.js");
  const atcoder = require("../src/platforms/atcoder.js");
  const codechef = require("../src/platforms/codechef.js");

  const cf = new JSDOM(
    `<div class="roundbox"><span class="tag-box" title="Mathematics">math</span><span class="tag-box" title="Brute force">brute force</span><span class="tag-box" title="Difficulty">*800</span></div>`
  ).window.document;
  assert.deepEqual(await codeforces.logInfo(cf), { rating: 800, tags: ["math", "brute force"] });

  const at = new JSDOM(fs.readFileSync(path.join(root, "tests/fixtures/atcoder-task.html"), "utf8")).window.document;
  const atInfo = await atcoder.logInfo(at);
  assert.match(atInfo.rating, /^\d+ pts$/);

  const json = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/codechef-problem.json"), "utf8"));
  codechef._clearCache();
  const ccInfo = await codechef.logInfo(null, "https://www.codechef.com/problems/" + json.problem_code, {
    fetchImpl: async () => ({ ok: true, json: async () => json })
  });
  assert.equal(ccInfo.rating, Number(json.difficulty_rating));
  assert.deepEqual(ccInfo.tags, json.computed_tags);
});
