// The page button: one click asks; the ▾ menu picks a mode and asks right away.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const PROBLEM = {
  ok: true,
  platform: "TestJudge",
  title: "A. Test",
  url: "https://judge.test/problem/A",
  limits: {},
  statement: "Find x.",
  examples: []
};

const setup = async ({ stored = {}, live = false } = {}) => {
  const dom = new JSDOM("<!doctype html><html><body><main>problem</main></body></html>", {
    url: "https://judge.test/problem/A",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });
  const { window } = dom;
  const saved = { mode: "hints", provider: "claude", ...stored };
  const sent = [];
  window.chrome = {
    runtime: {
      id: "test",
      lastError: undefined,
      sendMessage: (message, cb) => {
        sent.push(message);
        if (message.type === "CP_SIDEKICK_OPEN_CHAT") cb({ ok: true });
        else cb({ ok: true });
      },
      onMessage: { addListener() {} }
    },
    storage: {
      sync: {
        get: (defaults, cb) => cb({ ...defaults, ...saved }),
        set: (patch, cb) => {
          Object.assign(saved, patch);
          cb && cb();
        }
      },
      onChanged: { addListener() {} }
    }
  };
  window.document.execCommand = () => true; // clipboard fallback

  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js"]) window.eval(read(file));
  window.CPSidekick.platforms = {
    test: {
      id: "test",
      matches: (url) => url.startsWith("https://judge.test/problem/"),
      extract: async () => PROBLEM,
      liveContest: async () => live
    }
  };
  window.eval(read("src/content.js"));
  await new Promise((r) => setTimeout(r, 30)); // settings load + live check

  const doc = window.document;
  const el = {
    root: doc.getElementById("cp-sidekick"),
    main: doc.getElementById("cp-sidekick-button"),
    toggle: doc.querySelector(".cp-sidekick-toggle"),
    menu: doc.querySelector(".cp-sidekick-menu")
  };
  const openChats = () => sent.filter((m) => m.type === "CP_SIDEKICK_OPEN_CHAT");
  const settle = () => new Promise((r) => setTimeout(r, 30));
  return { window, doc, el, saved, sent, openChats, settle };
};

test("split button: label shows mode and AI; menu is closed", async (t) => {
  const { window, el } = await setup();
  t.after(() => window.close());
  assert.equal(el.main.textContent, "Hint · Claude");
  assert.equal(el.menu.hidden, true);
  assert.equal(el.toggle.getAttribute("aria-expanded"), "false");
});

test("main click asks with the current mode, in one click", async (t) => {
  const { window, el, openChats, settle } = await setup();
  t.after(() => window.close());
  el.main.click();
  await settle();
  assert.equal(openChats().length, 1);
  assert.match(openChats()[0].prompt, /Give me hints only/);
  assert.equal(el.menu.hidden, true);
});

test("▾ opens the mode menu with all modes and the current one checked", async (t) => {
  const { window, doc, el } = await setup({ stored: { mode: "intuition" } });
  t.after(() => window.close());
  el.toggle.click();
  assert.equal(el.menu.hidden, false);
  assert.equal(el.toggle.getAttribute("aria-expanded"), "true");
  const items = Array.from(el.menu.querySelectorAll("[role='menuitemradio']"));
  assert.deepEqual(
    items.map((i) => i.querySelector(".cp-sidekick-item-name").textContent),
    ["Understand", "Hint", "Intuition", "Debug", "Refine", "Solution"]
  );
  assert.deepEqual(
    items.filter((i) => i.getAttribute("aria-checked") === "true").map((i) => i.dataset.mode),
    ["intuition"]
  );
  assert.equal(doc.activeElement, items[2], "focus starts on the current mode");
  assert.match(el.menu.textContent, /Ask Claude to…/);
});

test("picking a mode asks right away in that mode and keeps it as the default", async (t) => {
  const { window, el, saved, openChats, settle } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  el.menu.querySelector("[data-mode='understand']").click();
  await settle();
  assert.equal(el.menu.hidden, true);
  assert.equal(saved.mode, "understand");
  assert.equal(openChats().length, 1);
  assert.match(openChats()[0].prompt, /Help me understand the problem only/);
});

test("menu keyboard: arrows move, Escape closes and returns focus to ▾", async (t) => {
  const { window, doc, el } = await setup();
  t.after(() => window.close());
  const key = (target, k) => target.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));

  el.toggle.focus();
  key(el.toggle, "ArrowUp");
  assert.equal(el.menu.hidden, false, "arrow on ▾ opens");
  const items = Array.from(el.menu.querySelectorAll("button"));
  const start = items.indexOf(doc.activeElement);
  key(doc.activeElement, "ArrowDown");
  assert.equal(items.indexOf(doc.activeElement), start + 1);
  key(doc.activeElement, "Escape");
  assert.equal(el.menu.hidden, true);
  assert.equal(doc.activeElement, el.toggle);
});

test("clicking outside closes the menu", async (t) => {
  const { window, doc, el } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  doc.querySelector("main").dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
  assert.equal(el.menu.hidden, true);
});

test("'other settings' opens the settings tab via the background", async (t) => {
  const { window, el, sent } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  el.menu.querySelector("[data-action='settings']").click();
  assert.equal(sent.at(-1).type, "CP_SIDEKICK_OPEN_SETTINGS");
  assert.equal(el.menu.hidden, true);
});

test("live contest: both halves are disabled and the menu can't open", async (t) => {
  const { window, el } = await setup({ live: true });
  t.after(() => window.close());
  assert.equal(el.main.disabled, true);
  assert.equal(el.toggle.disabled, true);
  assert.equal(el.main.textContent, "AI off: contest is live");
  el.toggle.click();
  assert.equal(el.menu.hidden, true);
});
