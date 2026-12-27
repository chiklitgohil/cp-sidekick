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
// spentMs: time already spent on the problem (the clock; Solution lock).
// latest: what latestSubmission returns (omit for a judge without it).
const setup = async ({ stored = {}, live = false, spentMs = null, latest, flushReply = { ok: true, connected: false } } = {}) => {
  const dom = new JSDOM("<!doctype html><html><head><title>Problem - 1A - TestJudge</title></head><body><main>problem</main></body></html>", {
    url: "https://judge.test/problem/A",
    runScripts: "outside-only",
    pretendToBeVisual: true
  });
  const { window } = dom;
  const saved = { mode: "hints", provider: "claude", ...stored };
  const sent = [];
  const wants = []; // what each latestSubmission call asked for
  const local = {};
  if (spentMs !== null) {
    const now = Date.now();
    local.tryFirst = { "test:judge.test/problem/A": { t: now - spentMs - 3600000, a: spentMs, l: now } };
  }
  window.chrome = {
    runtime: {
      id: "test",
      lastError: undefined,
      sendMessage: (message, cb) => {
        sent.push(message);
        if (message.type === "CP_SIDEKICK_OPEN_CHAT") cb({ ok: true });
        else if (message.type === "CP_SIDEKICK_LOG_FLUSH") cb(flushReply);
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
        },
        remove: (keys, cb) => {
          for (const key of [].concat(keys)) delete saved[key];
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

  for (const file of [
    "src/shared/providers.js",
    "src/promptBuilder.js",
    "src/shared/settings.js",
    "src/shared/modes.js",
    "src/shared/tryFirst.js",
    "src/shared/problemLog.js",
    "src/platforms/submissions.js",
    "src/logForm.js"
  ]) {
    window.eval(read(file));
  }
  window.CPSidekick.platforms = {
    test: {
      id: "test",
      matches: (url) => url.startsWith("https://judge.test/problem/"),
      extract: async () => PROBLEM,
      name: "TestJudge",
      liveContest: async () => (typeof live === "function" ? live() : live),
      logInfo: async () => ({ rating: 1200, tags: ["greedy"] }),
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
  const { window, doc, el } = await setup({ stored: { mode: "intuition" }, spentMs: 60 * 60000 });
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

test("the menu's ⚙ opens all settings via the background", async (t) => {
  const { window, el, sent } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  const gear = el.menu.querySelector(".cp-sidekick-menu-foot [data-action='settings']");
  assert.equal(gear.getAttribute("aria-label"), "All settings");
  assert.ok(gear.querySelector("svg path"), "drawn as an icon");
  gear.click();
  assert.equal(sent.at(-1).type, "CP_SIDEKICK_OPEN_SETTINGS");
  assert.equal(el.menu.hidden, true);
});

test("menu: modes are numbered; a number key picks that mode and focus returns to ▾", async (t) => {
  const { window, doc, el, settle, openChats, saved } = await setup();
  t.after(() => window.close());
  el.toggle.click();
  const keys = Array.from(el.menu.querySelectorAll(".cp-sidekick-key")).map((k) => k.textContent);
  assert.deepEqual(keys, ["1", "2", "3", "4", "5", "6"]);
  doc.activeElement.dispatchEvent(new window.KeyboardEvent("keydown", { key: "3", bubbles: true }));
  await settle();
  assert.equal(el.menu.hidden, true);
  assert.equal(doc.activeElement, el.toggle);
  assert.equal(saved.mode, "intuition", "3 = Intuition");
  assert.equal(openChats().length, 1);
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
  const custom = await setup({ stored: { mode: "solution", solutionLockMinutes: 45 }, spentMs: 5 * 60000 });
  t.after(() => custom.window.close());
  assert.equal(custom.el.main.textContent, "🔒 Solution · 40 min");

  const later = await setup({ stored: { mode: "solution" }, spentMs: 21 * 60000 });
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
    spentMs: 60 * 60000,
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

test("timer pill shows the time spent on the problem", async (t) => {
  const { window, doc } = await setup({ spentMs: (12 * 60 + 5) * 1000 });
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

// ---- Problem log ----

const openLog = async (ctx) => {
  ctx.el.toggle.click();
  ctx.el.menu.querySelector("[data-action='log']").click();
  await ctx.settle();
  return ctx.doc.querySelector(".cp-sidekick-log");
};

test("📋 Log this problem: form prefilled from the page; Save stores a row with the title linked", async (t) => {
  const ctx = await setup({ spentMs: 31 * 60000 + 5000 });
  t.after(() => ctx.window.close());
  // Ask twice in Hint first: "Help used".
  ctx.el.main.click();
  await ctx.settle();
  ctx.el.main.click();
  await ctx.settle();

  const form = await openLog(ctx);
  assert.ok(form, "form opens");
  assert.equal(ctx.el.menu.hidden, true);
  const link = form.querySelector(".cp-sidekick-log-summary a");
  assert.equal(link.textContent, "Problem - 1A - TestJudge");
  assert.equal(link.href, "https://judge.test/problem/A");
  assert.match(form.querySelector(".cp-sidekick-log-summary span").textContent, /TestJudge · 1200/);

  const field = (label) =>
    Array.from(form.querySelectorAll(".cp-sidekick-log-field")).find((f) => f.querySelector(".cp-sidekick-log-label").textContent === label);
  assert.equal(field("Duration (min)").querySelector("input").value, "31");
  assert.equal(field("Help used").querySelector("input").value, "Hint ×2");
  assert.equal(field("Judge tags"), undefined, "off by default");

  Array.from(field("Status").querySelectorAll("button")).find((b) => b.textContent === "Solved").click();
  field("Mistake").querySelector("textarea").value = "forgot long long";
  field("Topic").querySelector("input").value = "greedy";
  form.querySelector(".cp-sidekick-log-save").click();
  await ctx.settle();

  assert.equal(ctx.doc.querySelector(".cp-sidekick-log"), null, "closes after saving");
  assert.equal(ctx.el.main.textContent, "Logged ✓");
  const [row] = JSON.parse(JSON.stringify(ctx.local.problemLog));
  assert.deepEqual(row.values.problem, { text: "Problem - 1A - TestJudge", url: "https://judge.test/problem/A" });
  assert.equal(row.values.status, "Solved");
  assert.equal(row.values.mistake, "forgot long long");
  assert.equal(row.values.topic, "greedy");
  assert.equal(row.values.rating, "1200");
  assert.equal(row.values.duration, 31);
  assert.equal(row.values.platform, "TestJudge");
  assert.ok(ctx.sent.some((m) => m.type === "CP_SIDEKICK_LOG_FLUSH"), "asks the background to send it");
});

test("log: the button says whether the row reached the sheet", async (t) => {
  const sent = await setup({ flushReply: { ok: true, connected: true, sent: 1 } });
  t.after(() => sent.window.close());
  (await openLog(sent)).querySelector(".cp-sidekick-log-save").click();
  await sent.settle();
  assert.equal(sent.el.main.textContent, "Logged ✓ Added to your sheet");

  const queued = await setup({ flushReply: { ok: false, connected: true, error: "network" } });
  t.after(() => queued.window.close());
  (await openLog(queued)).querySelector(".cp-sidekick-log-save").click();
  await queued.settle();
  assert.match(queued.el.main.textContent, /it will retry/);
});

test("log: Escape closes an untouched form; site shortcuts don't see keys typed in it", async (t) => {
  const ctx = await setup();
  t.after(() => ctx.window.close());
  let siteSawKey = false;
  ctx.doc.addEventListener("keydown", () => (siteSawKey = true));
  const form = await openLog(ctx);
  form.querySelector("textarea").dispatchEvent(new ctx.window.KeyboardEvent("keydown", { key: "a", bubbles: true }));
  assert.equal(siteSawKey, false);
  form.dispatchEvent(new ctx.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(ctx.doc.querySelector(".cp-sidekick-log"), null);
});

test("timer pill: click pauses and resumes the clock", async (t) => {
  const ctx = await setup({ spentMs: 5 * 60000 });
  t.after(() => ctx.window.close());
  const pill = ctx.doc.querySelector(".cp-sidekick-timer");
  assert.equal(pill.tagName, "BUTTON");
  assert.match(pill.textContent, /^⏱ 5:0\d$/);
  pill.click();
  await ctx.settle();
  assert.match(pill.textContent, /^⏸ 5:0\d$/);
  assert.equal(pill.getAttribute("aria-pressed"), "true");
  assert.equal(ctx.local.tryFirst["test:judge.test/problem/A"].p, true);
  pill.click();
  await ctx.settle();
  assert.match(pill.textContent, /^⏱/);
  assert.equal(ctx.local.tryFirst["test:judge.test/problem/A"].p, undefined);
});

// ---- Your buttons (1.5) ----

const MY_SETUP = {
  modes: {
    order: ["socratic", "u_edge", "hints", "understand", "intuition", "debug", "refine", "solution"],
    on: { socratic: true, u_edge: true, understand: false },
    custom: [{ id: "u_edge", label: "Edge cases", hint: "tests to try", code: "none", lock: false }]
  },
  "prompt:u_edge": "List the edge cases I should test, without solving it.",
  "prompt:hints": "One tiny hint only."
};

test("the ▾ menu shows your buttons, in your order; switched-off ones are gone", async (t) => {
  const { window, el } = await setup({ stored: MY_SETUP });
  t.after(() => window.close());
  el.toggle.click();
  const ids = Array.from(el.menu.querySelectorAll("[data-mode]")).map((b) => b.dataset.mode);
  assert.deepEqual(ids, ["socratic", "u_edge", "hints", "intuition", "debug", "refine", "solution"]);
  const edge = el.menu.querySelector("[data-mode='u_edge']");
  assert.equal(edge.querySelector(".cp-sidekick-item-name").textContent, "Edge cases");
  assert.equal(edge.querySelector(".cp-sidekick-item-desc").textContent, "tests to try");
});

test("your own button asks with your prompt; an edited built-in uses your text", async (t) => {
  const ctx = await setup({ stored: MY_SETUP });
  t.after(() => ctx.window.close());
  ctx.el.toggle.click();
  ctx.el.menu.querySelector("[data-mode='u_edge']").click();
  await ctx.settle();
  assert.equal(ctx.saved.mode, "u_edge", "becomes the default");
  assert.match(ctx.openChats()[0].prompt, /^I'm practicing competitive programming. List the edge cases I should test, without solving it./);
  await new Promise((r) => setTimeout(r, 4100)); // the "Opened" note clears
  assert.equal(ctx.el.main.textContent, "Edge cases · Claude");

  ctx.el.toggle.click();
  ctx.el.menu.querySelector("[data-mode='hints']").click();
  await ctx.settle();
  assert.match(ctx.openChats()[1].prompt, /One tiny hint only./);
});

test("a saved mode that's switched off falls back to the first one on", async (t) => {
  const { window, el } = await setup({ stored: { ...MY_SETUP, mode: "understand" } });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "Socratic · Claude");
});

test("your own button marked 'Lock until I've tried' is locked like Solution", async (t) => {
  const locked = {
    modes: { on: {}, custom: [{ id: "u_full", label: "Answer", code: "none", lock: true }] },
    "prompt:u_full": "Give me the full answer.",
    mode: "u_full"
  };
  const { window, el, openChats, settle } = await setup({ stored: locked });
  t.after(() => window.close());
  assert.equal(el.main.textContent, "🔒 Answer · 20 min");
  el.main.click();
  await settle();
  assert.equal(openChats().length, 0);
  assert.match(el.main.textContent, /Answer unlocks in 20 min/);
});
