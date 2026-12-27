const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const URL_OK = "https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec";

const loadPage = async ({ local = {}, sync = {}, grant = true, testReply = { ok: true } } = {}) => {
  const html = fs.readFileSync(path.join(root, "options", "settings.html"), "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://ext.test/options/settings.html", runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  const store = { local: { ...local }, sync: { ...sync } };
  const area = (name) => ({
    get: (defaults, cb) => cb({ ...defaults, ...JSON.parse(JSON.stringify(store[name])) }),
    set: (patch, cb) => {
      Object.assign(store[name], JSON.parse(JSON.stringify(patch)));
      cb && cb();
    }
  });
  const messages = [];
  const copied = [];
  window.chrome = {
    runtime: {
      lastError: undefined,
      sendMessage: (message, cb) => {
        messages.push(message);
        cb(message.type === "CP_SIDEKICK_LOG_TEST" ? testReply : { ok: true, connected: true, sent: 0 });
      }
    },
    storage: { local: area("local"), sync: area("sync"), onChanged: { addListener() {} } },
    permissions: { request: (_q, cb) => cb(grant) }
  };
  Object.defineProperty(window.navigator, "clipboard", { value: { writeText: async (text) => copied.push(text) } });
  window.CSS = window.CSS || { escape: (s) => s };
  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/problemLog.js", "options/log.js"]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  const settle = () => new Promise((r) => setTimeout(r, 20));
  await settle();
  return { window, doc: window.document, store, messages, copied, settle };
};

const row = (at, status) => ({
  id: `r${at}`,
  at,
  values: { date: "2026-12-21", problem: { text: `Problem - ${at}A - Codeforces`, url: `https://codeforces.com/problemset/problem/${at}/A` }, status }
});

test("log page: columns listed with Auto badges; a secret key is made for the script", async () => {
  const { doc, store } = await loadPage();
  const items = doc.querySelectorAll("#fields .field");
  assert.equal(items.length, 15);
  assert.equal(items[0].querySelector(".field-name").value, "Date");
  assert.equal(items[0].querySelector(".badge").textContent, "Auto");
  assert.equal(items[1].querySelector(".switch").disabled, true, "Problem is always on");
  assert.match(store.local.logConnection.token, /^[0-9a-f]{36}$/);
  assert.match(doc.getElementById("scriptPreview").textContent, new RegExp(`const TOKEN = "${store.local.logConnection.token}"`));
  assert.equal(doc.getElementById("logSummary").textContent, "Nothing logged yet.");
});

test("log page: add, rename, reorder and switch off columns; saved to settings", async () => {
  const { window, doc, store } = await loadPage();
  doc.getElementById("newFieldName").value = "Time complexity";
  doc.getElementById("newFieldType").value = "text";
  doc.getElementById("addField").dispatchEvent(new window.Event("submit", { cancelable: true }));
  await new Promise((r) => setTimeout(r, 10));
  const custom = store.sync.logFields.at(-1);
  assert.equal(custom.label, "Time complexity");
  assert.match(custom.id, /^c_/);

  const first = doc.querySelector("#fields .field .field-name");
  first.value = "Day";
  first.dispatchEvent(new window.Event("change"));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.sync.logFields[0].label, "Day");

  doc.querySelector("#fields .field button[aria-label='Move Day down']").click();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(store.sync.logFields.slice(0, 2).map((f) => f.id), ["problem", "date"]);

  const review = Array.from(doc.querySelectorAll("#fields .field")).find((li) => li.querySelector(".field-name").value === "Review");
  review.querySelector(".switch").checked = false;
  review.querySelector(".switch").dispatchEvent(new window.Event("change"));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.sync.logFields.find((f) => f.id === "review").enabled, false);
});

test("log page: Copy rows copies everything first, then only new rows without the header", async () => {
  const { doc, copied, store, settle } = await loadPage({ local: { problemLog: [row(1, "Solved"), row(2, "Unsolved")] } });
  assert.match(doc.getElementById("logSummary").textContent, /2 problems logged/);
  doc.getElementById("copyRows").click();
  await settle();
  assert.match(copied[0], /^Date\tProblem\t/);
  assert.match(copied[0], /=HYPERLINK\("https:\/\/codeforces\.com\/problemset\/problem\/1\/A","Problem - 1A - Codeforces"\)/);
  assert.equal(copied[0].split("\r\n").length, 3);

  store.local.problemLog.push(row(Date.now() + 1000, "Solved"));
  store.local.logLastCopied = Date.now();
  const again = await loadPage({ local: store.local });
  assert.equal(again.doc.getElementById("copyRows").textContent, "Copy 1 new row");
  again.doc.getElementById("copyRows").click();
  await again.settle();
  assert.equal(again.copied[0].split("\r\n").length, 1, "just the new row, no header");
});

test("log page: Connect checks the URL, asks permission, tests, then sends earlier rows", async () => {
  const bad = await loadPage();
  bad.doc.getElementById("webAppUrl").value = "https://docs.google.com/spreadsheets/d/abc";
  bad.doc.getElementById("connect").click();
  await bad.settle();
  assert.match(bad.doc.getElementById("sheetStatus").textContent, /isn't a web app URL/);

  const denied = await loadPage({ grant: false });
  denied.doc.getElementById("webAppUrl").value = URL_OK;
  denied.doc.getElementById("connect").click();
  await denied.settle();
  assert.match(denied.doc.getElementById("sheetStatus").textContent, /wasn't allowed/);
  assert.equal(denied.store.local.logConnection.url, "");

  const signIn = await loadPage({ testReply: { ok: false, error: "access" } });
  signIn.doc.getElementById("webAppUrl").value = URL_OK;
  signIn.doc.getElementById("connect").click();
  await signIn.settle();
  assert.match(signIn.doc.getElementById("sheetStatus").textContent, /Who has access/);

  const ok = await loadPage();
  ok.doc.getElementById("webAppUrl").value = URL_OK;
  ok.doc.getElementById("connect").click();
  await ok.settle();
  assert.equal(ok.store.local.logConnection.url, URL_OK);
  assert.deepEqual(
    ok.messages.map((m) => m.type),
    ["CP_SIDEKICK_LOG_TEST", "CP_SIDEKICK_LOG_FLUSH"]
  );
  assert.equal(ok.doc.getElementById("setupSteps").hidden, true);
  assert.match(ok.doc.getElementById("sheetState").textContent, /Connected ✓/);
});

test("log page: Clear needs a second click", async () => {
  const { doc, store, settle } = await loadPage({ local: { problemLog: [row(1, "Solved")] } });
  doc.getElementById("clearLog").click();
  await settle();
  assert.equal(store.local.problemLog.length, 1);
  assert.match(doc.getElementById("clearLog").textContent, /Click again to delete 1 row/);
  doc.getElementById("clearLog").click();
  await settle();
  assert.equal(store.local.problemLog.length, 0);
});
