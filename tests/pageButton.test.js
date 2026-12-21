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

// live: a value, or a function called on every check (for retries).
// seenAgoMs: the problem was first opened this long ago (Solution lock).
// latest: what latestSubmission returns (omit for a judge without it).
const setup = async ({ stored = {}, live = false, seenAgoMs = null, latest } = {}) => {
  const dom = new JSDOM("<!doctype html><html><body><main>problem</main></body></html>", {
    url: "https://judge.test/problem/A",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });
  const { window } = dom;
  const saved = { mode: "hints", provider: "claude", ...stored };
  const sent = [];
  const local = {};
  if (seenAgoMs !== null) local.tryFirst = { "test:judge.test/problem/A": { t: Date.now() - seenAgoMs } };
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
      local: {
        get: (defaults, cb) => cb({ ...defaults, ...local }),
        set: (patch, cb) => {
          Object.assign(local, patch);
          cb && cb();
        }
      },
      onChanged: { addListener() {} }
    }
  };
  window.document.execCommand = () => true; // clipboard fallback

  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js", "src/shared/tryFirst.js"]) {
    window.eval(read(file));
  }
  window.CPSidekick.platforms = {
    test: {
      id: "test",
      matches: (url) => url.startsWith("https://judge.test/problem/"),
      extract: async () => PROBLEM,
      liveContest: async () => (typeof live === "function" ? live() : live),
      ...(latest === undefined ? {} : { latestSubmission: async () => latest })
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
  return { window, doc, el, saved, sent, local, openChats, settle };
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
  const { window, doc, el } = await setup({ stored: { mode: "intuition", solutionLock: 0 } });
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

// ---- 1.3.0: try-first Solution lock ----

test("Solution is locked on a fresh problem: the button says so and a click doesn't ask", async (t) => {
  const { window, el, openChats, settle } = await setup({ stored: { mode: "solution" } });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "Solution locked · 20 min");
  el.main.click();
  await settle();
  assert.equal(openChats().length, 0);
  assert.match(el.main.textContent, /Solution unlocks in 20 min, or once you submit/);
});

test("the ▾ menu marks Solution as locked; other modes still ask", async (t) => {
  const { window, el, openChats, settle } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  const solution = el.menu.querySelector("[data-mode='solution']");
  assert.equal(solution.dataset.locked, "true");
  assert.match(solution.textContent, /Solution 🔒/);
  assert.match(solution.textContent, /Unlocks in 20 min/);
  el.menu.querySelector("[data-mode='hints']").click();
  await settle();
  assert.equal(openChats().length, 1);
});

test("Solution unlocks once you've submitted, and that's remembered", async (t) => {
  const latest = { ok: true, code: "int main(){}", verdict: "Wrong answer" };
  const { window, el, local, openChats, settle } = await setup({ stored: { mode: "solution" }, latest });
  t.after(() => window.close());
  el.main.click();
  await settle();
  assert.equal(openChats().length, 1);
  assert.match(openChats()[0].prompt, /Explain the optimal approach/);
  assert.equal(local.tryFirst["test:judge.test/problem/A"].u, true);
});

test("Solution unlocks after the set time, or right away when the lock is off", async (t) => {
  const later = await setup({ stored: { mode: "solution" }, seenAgoMs: 21 * 60000 });
  t.after(() => later.window.close());
  assert.equal(later.el.main.textContent, "Solution · Claude");

  const off = await setup({ stored: { mode: "solution", solutionLock: 0 } });
  t.after(() => off.window.close());
  off.el.main.click();
  await off.settle();
  assert.equal(off.openChats().length, 1);
});

// ---- 1.3.0: stricter contest guard ----

test("contest status unknown: the button stays off and offers a retry", async (t) => {
  let answer = "unknown";
  const { window, el, openChats, settle } = await setup({ live: () => answer });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "Can't check contest status · Retry");
  assert.equal(el.toggle.disabled, true);
  el.main.click();
  await settle();
  assert.equal(openChats().length, 0, "a retry never asks");
  assert.equal(el.main.textContent, "Can't check contest status · Retry");

  answer = false;
  el.main.click();
  await settle();
  assert.equal(el.main.textContent, "Hint · Claude");
  assert.equal(el.toggle.disabled, false);
});

test("running virtual contest: both halves are disabled", async (t) => {
  const { window, el } = await setup({ live: "virtual" });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "AI off: virtual contest running");
  assert.equal(el.main.disabled, true);
  assert.equal(el.toggle.disabled, true);
});
