const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");

const mockChrome = (window, { sync = {}, local = {}, missing = [] } = {}) => {
  const store = { sync: { ...sync }, local: { ...local } };
  const area = (name) => ({
    get: (defaults, cb) =>
      cb(defaults === null ? JSON.parse(JSON.stringify(store[name])) : { ...defaults, ...JSON.parse(JSON.stringify(store[name])) }),
    set: (patch, cb) => {
      Object.assign(store[name], JSON.parse(JSON.stringify(patch)));
      cb && cb();
    },
    remove: (keys, cb) => {
      for (const key of [].concat(keys)) delete store[name][key];
      cb && cb();
    }
  });
  let requested = null;
  window.chrome = {
    runtime: { lastError: undefined, sendMessage: (_m, cb) => cb({ ok: true }) },
    storage: { sync: area("sync"), local: area("local"), onChanged: { addListener() {} } },
    permissions: {
      contains: ({ origins }, cb) => cb(!origins.some((o) => missing.some((m) => o.includes(m)))),
      request: ({ origins }, cb) => {
        requested = origins;
        cb(true);
      }
    },
    commands: { getAll: (cb) => cb([{ name: "ask-sidekick", shortcut: "Alt+K" }]) }
  };
  return { store, requested: () => requested };
};

const loadSettings = async (options) => {
  const html = fs.readFileSync(path.join(root, "options", "settings.html"), "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const { window } = new JSDOM(html, { url: "https://ext.test/options/settings.html", runScripts: "outside-only", pretendToBeVisual: true });
  const mock = mockChrome(window, options);
  window.CSS = window.CSS || { escape: (s) => s };
  for (const file of [
    "src/shared/providers.js",
    "src/promptBuilder.js",
    "src/shared/settings.js",
    "src/shared/modes.js",
    "src/shared/access.js",
    "src/shared/problemLog.js",
    "options/buttons.js",
    "options/log.js"
  ]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  await window.CPSidekick._buttonsReady;
  const settle = () => new Promise((r) => setTimeout(r, 20));
  await settle();
  const doc = window.document;
  const row = (label) => Array.from(doc.querySelectorAll("#modeList .mode")).find((li) => li.querySelector(".mode-name strong").textContent === label);
  const click = async (node) => {
    node.click();
    await settle();
  };
  return { window, doc, row, click, settle, ...mock };
};

test("settings page: every built-in listed in order; Socratic off; limits shown", async () => {
  const { doc, row } = await loadSettings();
  const names = Array.from(doc.querySelectorAll("#modeList .mode-name strong")).map((n) => n.textContent);
  assert.deepEqual(names, ["Understand", "Hint", "Socratic", "Intuition", "Debug", "Refine", "Solution"]);
  assert.equal(row("Socratic").querySelector(".switch").checked, false);
  assert.equal(row("Hint").querySelector(".switch").checked, true);
  assert.ok(row("Solution").querySelector(".lock"), "Solution shows its lock");
  assert.equal(doc.getElementById("buttonsSummary").textContent, "6 of 9 buttons on · 0 of 5 of your own");
});

test("settings page: switch Socratic on, reorder, and the last button can't be switched off", async () => {
  const { window, doc, row, store, settle } = await loadSettings();
  const toggle = row("Socratic").querySelector(".switch");
  toggle.checked = true;
  toggle.dispatchEvent(new window.Event("change"));
  await settle();
  assert.equal(store.sync.modes.on.socratic, true);

  row("Socratic").querySelector("[aria-label='Move Socratic up']").click();
  await settle();
  assert.deepEqual(store.sync.modes.order.slice(0, 3), ["understand", "socratic", "hints"]);

  const only = await loadSettings({ sync: { modes: { on: { understand: false, hints: true, intuition: false, debug: false, refine: false, solution: false } } } });
  assert.equal(only.row("Hint").querySelector(".switch").disabled, true);
  assert.equal(only.doc.getElementById("buttonsSummary").textContent.startsWith("1 of 9"), true);
});

test("settings page: edit a built-in prompt, see it marked Edited, reset it", async () => {
  const { doc, row, store, click } = await loadSettings();
  await click(row("Hint").querySelector("[data-key='edit-hints']"));
  const textarea = doc.getElementById("prompt-hints");
  assert.match(textarea.value, /^Give me hints only/);
  textarea.value = "One tiny hint only.";
  textarea.dispatchEvent(new doc.defaultView.Event("input"));
  assert.match(row("Hint").querySelector(".preview").textContent, /^I'm practicing competitive programming\. One tiny hint only\./);
  await click(Array.from(row("Hint").querySelectorAll("button")).find((b) => b.textContent === "Save"));
  assert.equal(store.sync["prompt:hints"], "One tiny hint only.");
  assert.equal(row("Hint").querySelector(".badge").textContent, "Edited");

  await click(Array.from(row("Hint").querySelectorAll("button")).find((b) => b.textContent === "Reset to default"));
  assert.equal(store.sync["prompt:hints"], undefined);
  assert.equal(row("Hint").querySelector(".badge").textContent, "Built-in");
});

test("settings page: add your own button, name it, choose code and lock, save, delete", async () => {
  const { doc, store, click, row } = await loadSettings();
  await click(doc.getElementById("addButton"));
  const custom = store.sync.modes.custom[0];
  assert.match(custom.id, /^u_/);
  assert.equal(store.sync.modes.on[custom.id], true);

  doc.getElementById(`name-${custom.id}`).value = "Edge cases";
  doc.getElementById(`hint-${custom.id}`).value = "tests to try";
  doc.getElementById(`code-${custom.id}`).value = "attempt";
  doc.getElementById(`lock-${custom.id}`).checked = true;
  doc.getElementById(`prompt-${custom.id}`).value = "List the edge cases I should test.";
  doc.getElementById(`code-${custom.id}`).dispatchEvent(new doc.defaultView.Event("change"));
  assert.match(row("My button 1").querySelector(".preview").textContent, /My latest attempt is at the end/);
  await click(Array.from(row("My button 1").querySelectorAll("button")).find((b) => b.textContent === "Save"));

  assert.deepEqual(store.sync.modes.custom[0], { id: custom.id, label: "Edge cases", hint: "tests to try", code: "attempt", lock: true });
  assert.equal(store.sync[`prompt:${custom.id}`], "List the edge cases I should test.");
  assert.equal(row("Edge cases").querySelector(".badge").textContent, "Your own");

  const remove = Array.from(row("Edge cases").querySelectorAll("button")).find((b) => b.textContent === "Delete button");
  await click(remove);
  assert.equal(store.sync.modes.custom.length, 1, "first click only asks");
  await click(remove);
  assert.equal(store.sync.modes.custom.length, 0);
  assert.equal(store.sync[`prompt:${custom.id}`], undefined);
});

test("settings page: at most 5 of your own; at most 9 on (new ones start off)", async () => {
  const custom = Array.from({ length: 4 }, (_, i) => ({ id: `u_${i}`, label: `B${i}`, code: "none" }));
  const { doc, store, click, row } = await loadSettings({ sync: { modes: { custom, on: { socratic: true } } } });
  assert.equal(doc.getElementById("buttonsSummary").textContent, "9 of 9 buttons on · 4 of 5 of your own");
  await click(doc.getElementById("addButton"));
  const added = store.sync.modes.custom[4];
  assert.equal(store.sync.modes.on[added.id], false, "no room: added switched off");
  assert.match(doc.getElementById("buttonsStatus").textContent, /up to 9 can be on/);
  assert.equal(doc.getElementById("addButton").disabled, true);
  assert.equal(row("My button 5").querySelector(".switch").disabled, true, "can't switch on a 10th");
});

test("settings page: code language lives here now", async () => {
  const { window, doc, store, settle } = await loadSettings({ sync: { codeLanguage: "Rust" } });
  const select = doc.getElementById("codeLanguage");
  assert.equal(select.value, "Rust");
  select.value = "Python";
  select.dispatchEvent(new window.Event("change"));
  await settle();
  assert.equal(store.sync.codeLanguage, "Python");
});

test("CSES bug: settings page and popup offer Allow when a judge isn't allowed", async () => {
  const page = await loadSettings({ missing: ["cses.fi"] });
  const banner = page.doc.getElementById("accessBanner");
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /Not allowed on CSES yet/);
  await page.click(banner.querySelector("button"));
  assert.deepEqual([...page.requested()], ["https://cses.fi/*"]);
  assert.match(banner.textContent, /Allowed ✓ Reload any open CSES page/);

  const fine = await loadSettings();
  assert.equal(fine.doc.getElementById("accessBanner").hidden, true);

  // The popup shows the same banner.
  const html = fs.readFileSync(path.join(root, "popup", "popup.html"), "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const { window } = new JSDOM(html, { url: "https://ext.test/popup/popup.html", runScripts: "outside-only" });
  mockChrome(window, { missing: ["codechef.com"] });
  window.chrome.tabs = { create() {} };
  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js", "src/shared/modes.js", "src/shared/access.js", "popup/popup.js"]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  await window.CPSidekick._popupReady;
  await new Promise((r) => setTimeout(r, 20));
  assert.match(window.document.getElementById("accessBanner").textContent, /CodeChef/);
  assert.equal(window.document.querySelectorAll("#modes .choice").length, 6);
});

test("popup: tiles follow your buttons (up to 9); the unlock line hides when nothing locked is on", async () => {
  const html = fs.readFileSync(path.join(root, "popup", "popup.html"), "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const { window } = new JSDOM(html, { url: "https://ext.test/popup/popup.html", runScripts: "outside-only" });
  mockChrome(window, {
    sync: {
      mode: "u_a",
      modes: {
        order: ["u_a", "socratic", "hints"],
        on: { socratic: true, solution: false, understand: false },
        custom: [{ id: "u_a", label: "Edge cases", code: "none" }]
      }
    }
  });
  window.chrome.tabs = { create() {} };
  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js", "src/shared/modes.js", "popup/popup.js"]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  await window.CPSidekick._popupReady;
  const doc = window.document;
  const tiles = Array.from(doc.querySelectorAll("#modes .choice")).map((c) => c.textContent);
  assert.deepEqual(tiles, ["Edge cases", "Socratic", "Hint", "Intuition", "Debug", "Refine"]);
  assert.equal(doc.querySelector("#modes input:checked").value, "u_a");
  assert.equal(doc.getElementById("preview").textContent, "Edge cases · ChatGPT");
  assert.equal(doc.getElementById("unlockLine").hidden, true);
  assert.equal(doc.getElementById("codeLanguage"), null, "moved to the settings page");
});
