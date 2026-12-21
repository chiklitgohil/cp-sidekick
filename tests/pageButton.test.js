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
  const wants = []; // what each latestSubmission call asked for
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

  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js", "src/shared/tryFirst.js", "src/platforms/submissions.js"]) {
    window.eval(read(file));
  }
  window.CPSidekick.platforms = {
    test: {
      id: "test",
      matches: (url) => url.startsWith("https://judge.test/problem/"),
      extract: async () => PROBLEM,
      liveContest: async () => (typeof live === "function" ? live() : live),
      ...(latest === undefined
        ? {}
        : {
            latestSubmission: async (_doc, _url, options) => {
              wants.push(options?.want);
              return latest;
            }
          })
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
  return { window, doc, el, saved, sent, local, wants, openChats, settle };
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
  const { window, doc, el } = await setup({ stored: { mode: "intuition" }, seenAgoMs: 60 * 60000 });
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

// ---- 1.3.0: Hint attaches your latest attempt ----

test("Hint attaches your latest attempt when there is one, and still sends in one click", async (t) => {
  const latest = { ok: true, code: "int main(){ return 1; }", lang: "C++", verdict: "Wrong answer" };
  const { window, el, wants, openChats, settle } = await setup({ stored: { autoSend: true }, latest });
  t.after(() => window.close());
  el.main.click();
  await settle();
  assert.deepEqual(wants, ["latest"]);
  const [chat] = openChats();
  assert.match(chat.prompt, /My current attempt is at the end/);
  assert.match(chat.prompt, /int main\(\)\{ return 1; \}/);
  assert.equal(chat.autoSend, true, "never waits for a paste");
  assert.equal(chat.waitForCode, false);
  assert.match(el.main.textContent, /with your attempt/);
});

test("Hint with no attempt (or signed out) is the plain Hint, with no complaint", async (t) => {
  const { window, el, openChats, settle } = await setup({ latest: { ok: false, reason: "not-signed-in" } });
  t.after(() => window.close());
  el.main.click();
  await settle();
  const [chat] = openChats();
  assert.doesNotMatch(chat.prompt, /My code|My current attempt/);
  assert.equal(chat.waitForCode, false);
  assert.equal(el.main.textContent, "Opened Claude");
});

test("Hint doesn't look for your attempt when attaching is off", async (t) => {
  const latest = { ok: true, code: "x" };
  const { window, el, wants, openChats, settle } = await setup({ stored: { attachSubmission: false }, latest });
  t.after(() => window.close());
  el.main.click();
  await settle();
  assert.deepEqual(wants, []);
  assert.doesNotMatch(openChats()[0].prompt, /My code/);
  assert.equal(el.main.textContent, "Opened Claude");
});

// ---- 1.3.0: try-first Solution lock and timer pill ----

test("time rule: Solution is locked on a fresh problem; the button looks locked and a click doesn't ask", async (t) => {
  const { window, el, openChats, settle } = await setup({ stored: { mode: "solution" } });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "🔒 Solution · 20 min");
  assert.equal(el.root.dataset.locked, "true");
  el.main.click();
  await settle();
  assert.equal(openChats().length, 0);
  assert.match(el.main.textContent, /Solution unlocks in 20 min/);
});

test("time rule: the minutes come from settings, and it unlocks when they're up", async (t) => {
  const custom = await setup({ stored: { mode: "solution", solutionLockMinutes: 45 }, seenAgoMs: 5 * 60000 });
  t.after(() => custom.window.close());
  assert.equal(custom.el.main.textContent, "🔒 Solution · 40 min");

  const later = await setup({ stored: { mode: "solution" }, seenAgoMs: 21 * 60000 });
  t.after(() => later.window.close());
  assert.equal(later.el.main.textContent, "Solution · Claude");
  assert.equal(later.el.root.dataset.locked, undefined);
  later.el.main.click();
  await later.settle();
  assert.equal(later.openChats().length, 1);
});

test("time rule: a submission does not unlock early", async (t) => {
  const latest = { ok: true, code: "x", verdict: "OK" };
  const { window, el, openChats, settle } = await setup({ stored: { mode: "solution" }, latest });
  t.after(() => window.close());
  el.main.click();
  await settle();
  assert.equal(openChats().length, 0);
});

test("the ▾ menu shows Solution dimmed with a Locked badge; other modes still ask", async (t) => {
  const { window, el, openChats, settle } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  const solution = el.menu.querySelector("[data-mode='solution']");
  assert.equal(solution.dataset.locked, "true");
  assert.equal(solution.querySelector(".cp-sidekick-lock").textContent, "🔒 20 min");
  assert.match(solution.title, /Locked for 20 more min/);
  // One line per mode: a short hint, with the full description in the tooltip.
  const hint = el.menu.querySelector("[data-mode='hints']");
  assert.equal(hint.querySelector(".cp-sidekick-item-desc").textContent, "one nudge at a time");
  assert.match(hint.title, /Small nudges/);
  el.menu.querySelector("[data-mode='hints']").click();
  await settle();
  assert.equal(openChats().length, 1);
});

test("submit rule: locked until your first submission, then unlocked and remembered", async (t) => {
  const latest = { ok: true, code: "int main(){}", verdict: "Wrong answer" };
  const { window, el, local, openChats, settle } = await setup({
    stored: { mode: "solution", solutionUnlock: "submit" },
    seenAgoMs: 60 * 60000,
    latest
  });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "🔒 Solution · submit first", "time doesn't unlock it");
  el.main.click();
  await settle();
  assert.equal(openChats().length, 1);
  assert.match(openChats()[0].prompt, /Explain the optimal approach/);
  assert.equal(local.tryFirst["test:judge.test/problem/A"].u, true);
});

test("submit rule: no submission yet, or signed out, keeps it locked with a reason", async (t) => {
  const none = await setup({ stored: { mode: "solution", solutionUnlock: "submit" }, latest: { ok: false, reason: "no-submissions" } });
  t.after(() => none.window.close());
  none.el.main.click();
  await none.settle();
  assert.equal(none.openChats().length, 0);
  assert.match(none.el.main.textContent, /after your first submission/);

  const out = await setup({ stored: { mode: "solution", solutionUnlock: "submit" }, latest: { ok: false, reason: "not-signed-in" } });
  t.after(() => out.window.close());
  out.el.main.click();
  await out.settle();
  assert.match(out.el.main.textContent, /Sign in so it can be checked/);
});

test("submit rule on a judge that can't check submissions falls back to the time rule", async (t) => {
  const { window, el } = await setup({ stored: { mode: "solution", solutionUnlock: "submit" } });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "🔒 Solution · 20 min");
});

test("timer pill shows the time since the problem was first opened", async (t) => {
  const { window, doc } = await setup({ seenAgoMs: (12 * 60 + 5) * 1000 });
  t.after(() => window.close());
  const pill = doc.querySelector(".cp-sidekick-timer");
  assert.equal(pill.hidden, false);
  assert.match(pill.textContent, /^⏱ 12:0[5-6]$/);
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
