const test = require("node:test");
const assert = require("node:assert/strict");

// chrome.storage.sync mock (get(null) returns everything, like the real one).
const sync = {};
let granted = new Set(["https://codeforces.com/*", "https://*.codeforces.com/*", "https://atcoder.jp/*", "https://leetcode.com/*"]);
let requested = null;
global.chrome = {
  runtime: { lastError: undefined },
  storage: {
    sync: {
      get: (defaults, cb) => cb(defaults === null ? JSON.parse(JSON.stringify(sync)) : { ...defaults, ...JSON.parse(JSON.stringify(sync)) }),
      set: (patch, cb) => {
        Object.assign(sync, JSON.parse(JSON.stringify(patch)));
        cb && cb();
      },
      remove: (keys, cb) => {
        for (const key of [].concat(keys)) delete sync[key];
        cb && cb();
      }
    },
    onChanged: { addListener() {} }
  },
  permissions: {
    contains: ({ origins }, cb) => cb(origins.every((o) => granted.has(o))),
    request: ({ origins }, cb) => {
      requested = origins;
      origins.forEach((o) => granted.add(o));
      cb(true);
    }
  }
};

require("../src/shared/providers.js");
const pb = require("../src/promptBuilder.js");
const settings = require("../src/shared/settings.js");
const modes = require("../src/shared/modes.js");
const access = require("../src/shared/access.js");

const reset = () => {
  for (const key of Object.keys(sync)) delete sync[key];
  pb.setActiveModes(null);
};

const problem = {
  ok: true,
  platform: "Codeforces",
  title: "A. Test",
  url: "https://codeforces.com/problemset/problem/1/A",
  statement: "Do the thing.",
  examples: [],
  images: [],
  extraSections: []
};
const submission = { lang: "C++", verdict: "Wrong answer", code: "int main() {}" };

// ---- Setup rules ----

test("default setup: 6 built-ins on, Socratic off, in the built-in order", () => {
  const { order, on, custom } = modes.sanitizeConfig({});
  assert.deepEqual(order, ["understand", "hints", "socratic", "intuition", "debug", "refine", "solution"]);
  assert.deepEqual(
    order.filter((id) => on[id]),
    ["understand", "hints", "intuition", "debug", "refine", "solution"]
  );
  assert.deepEqual(custom, []);
});

test("setup limits: 5 of your own, 9 on at once, at least one on; bad entries dropped", () => {
  const custom = Array.from({ length: 7 }, (_, i) => ({ id: `u_${i}`, label: `B${i}`, code: "attempt", lock: true }));
  const setup = modes.sanitizeConfig({
    custom: [...custom, { id: "nope", label: "x" }, { id: "u_blank", label: "  " }],
    on: Object.fromEntries([...custom.map((c) => [c.id, true]), ["socratic", true]])
  });
  assert.equal(setup.custom.length, modes.LIMITS.custom);
  assert.deepEqual(setup.custom.map((c) => c.id), ["u_0", "u_1", "u_2", "u_3", "u_4"]);
  assert.equal(setup.order.filter((id) => setup.on[id]).length, modes.LIMITS.enabled);
  assert.equal(setup.on.u_4, false, "the 10th switched-on button stays off");

  const none = modes.sanitizeConfig({ on: Object.fromEntries(Object.keys(pb.MODES).map((id) => [id, false])) });
  assert.deepEqual(
    none.order.filter((id) => none.on[id]),
    ["hints"],
    "at least one stays on"
  );

  const tidy = modes.sanitizeConfig({ custom: [{ id: "u_a", label: " Edge   cases tester extra long name ", hint: "x".repeat(99), code: "weird" }] });
  assert.equal(tidy.custom[0].label, "Edge cases tester ex");
  assert.equal(tidy.custom[0].hint.length, modes.LIMITS.hint);
  assert.equal(tidy.custom[0].code, "none");
  assert.equal(tidy.custom[0].lock, false);
});

test("order: saved order first, unknown ids dropped, new ones appended", () => {
  const { order } = modes.sanitizeConfig({ order: ["solution", "ghost", "hints", "solution"] });
  assert.deepEqual(order.slice(0, 2), ["solution", "hints"]);
  assert.equal(order.length, 7);
});

// ---- Prompts ----

test("an edited built-in prompt replaces only the instruction; the rest is still added", () => {
  reset();
  const resolved = modes.resolve({}, { hints: "Give me one tiny hint." });
  modes.apply(resolved);
  assert.equal(resolved.modes.hints.edited, true);
  const prompt = pb.buildPrompt({ problem, mode: "hints" });
  assert.match(prompt, /^I'm practicing competitive programming\. Give me one tiny hint\./);
  assert.match(prompt, /Statement:\nDo the thing\./);
  assert.doesNotMatch(prompt, /Give me hints only/);
  assert.equal(modes.resolve({}, {}).modes.hints.edited, undefined);
});

test("your own buttons: 'Your code' decides what's attached; the name is on the button", () => {
  reset();
  const config = {
    custom: [
      { id: "u_none", label: "Edge cases", hint: "tests to try", code: "none" },
      { id: "u_try", label: "Review", code: "attempt" },
      { id: "u_code", label: "Fix it", code: "code", lock: true }
    ],
    on: { u_none: true, u_try: true, u_code: true }
  };
  const resolved = modes.resolve(config, { u_none: "List edge cases to test.", u_try: "Review my approach.", u_code: "Fix my code." });
  modes.apply(resolved);

  assert.equal(pb.buttonLabel("u_none", "Claude"), "Edge cases · Claude");
  const none = pb.buildPrompt({ problem, mode: "u_none", submission });
  assert.match(none, /List edge cases to test\./);
  assert.doesNotMatch(none, /My code/, "never sees your code");

  const attempt = pb.buildPrompt({ problem, mode: "u_try", submission });
  assert.match(attempt, /Review my approach\. My latest attempt is at the end of this message\./);
  assert.ok(attempt.trimEnd().endsWith("int main() {}"));
  assert.doesNotMatch(pb.buildPrompt({ problem, mode: "u_try" }), /My code|latest attempt/, "no attempt: plain prompt");

  assert.equal(pb.needsCode("u_code"), true);
  assert.match(pb.buildPrompt({ problem, mode: "u_code" }), /My code:\n$/, "waits for a paste");
  assert.equal(resolved.modes.u_code.locked, true);
  assert.equal(resolved.modes.u_code.want, "failing");
  assert.equal(resolved.modes.u_try.want, "latest");
});

test("a switched-off mode falls back to the first one on", () => {
  reset();
  modes.apply(modes.resolve({ on: { hints: false, understand: false } }));
  assert.equal(pb.pickEnabled("hints"), "intuition");
  assert.equal(pb.pickEnabled("debug"), "debug");
  modes.apply(modes.resolve({ on: { socratic: true } }));
  assert.equal(pb.pickEnabled("socratic"), "socratic");
});

test("saving: default text clears an edit; custom prompts are their own keys; deleting removes both", async () => {
  reset();
  await modes.savePrompt("hints", "Tiny hints please.");
  assert.equal(sync["prompt:hints"], "Tiny hints please.");
  await modes.savePrompt("hints", pb.MODES.hints.instruction);
  assert.equal(sync["prompt:hints"], undefined, "back to the built-in, so it gets future improvements");

  const config = { custom: [{ id: "u_x", label: "Mine", code: "none" }], on: { u_x: true } };
  await modes.saveConfig(config);
  await modes.savePrompt("u_x", "Do my thing.\r\nTwo lines.");
  assert.equal(sync["prompt:u_x"], "Do my thing.\nTwo lines.");
  const loaded = await modes.load();
  assert.equal(loaded.modes.u_x.instruction, "Do my thing.\nTwo lines.");
  assert.ok(loaded.enabled.includes("u_x"));

  await modes.removeCustom(loaded.setup, "u_x");
  assert.equal(sync["prompt:u_x"], undefined);
  assert.deepEqual(sync.modes.custom, []);
});

// ---- Settings migration ----

test("1.0's saved 'socratic' (today's Hint) becomes Hint once; a new Socratic choice sticks", async () => {
  reset();
  sync.mode = "socratic";
  assert.equal((await settings.load()).mode, "hints");
  assert.equal(sync.mode, "hints");
  assert.equal(sync.modesV, 2);

  sync.mode = "socratic"; // chosen after updating
  assert.equal((await settings.load()).mode, "socratic");
});

// ---- Site access (the CSES bug) ----

test("site access: finds judges the browser hasn't allowed and asks for exactly those", async () => {
  const missing = await access.missingJudges();
  assert.deepEqual(missing.map((j) => j.name), ["CSES", "CodeChef", "USACO"]);
  assert.equal(access.names(missing), "CSES, CodeChef and USACO");
  assert.equal(await access.requestJudges(missing), true);
  assert.deepEqual(requested, ["https://cses.fi/*", "https://www.codechef.com/*", "https://usaco.org/*"]);
  assert.deepEqual(await access.missingJudges(), []);
});
