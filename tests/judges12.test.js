// CSES and CodeChef (added in 1.2).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

require("../src/platforms/domText.js");
const cses = require("../src/platforms/cses.js");
const codechef = require("../src/platforms/codechef.js");
const { buildPrompt } = require("../src/promptBuilder.js");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");

// ---- CSES ----

const CSES_URL = "https://cses.fi/problemset/task/1068";
const csesDoc = () => new JSDOM(fixture("cses-task.html"), { url: CSES_URL }).window.document;

test("CSES: matches task URLs only", () => {
  assert.ok(cses.matches("https://cses.fi/problemset/task/1068"));
  assert.ok(cses.matches("https://cses.fi/problemset/task/1068/"));
  assert.ok(!cses.matches("https://cses.fi/problemset/"));
  assert.ok(!cses.matches("https://cses.fi/problemset/stats/1068/"));
});

test("CSES: title, limits, sections with TeX", async () => {
  const p = await cses.extract(csesDoc(), CSES_URL);
  assert.equal(p.ok, true);
  assert.equal(p.platform, "CSES");
  assert.equal(p.title, "Weird Algorithm");
  assert.deepEqual(p.limits, { time: "1.00 s", memory: "512 MB" });
  assert.match(p.statement, /positive integer \$n\$\. If it is even/);
  assert.match(p.statement, /\$\$n \\to n\/2\$\$/);
  assert.doesNotMatch(p.statement, /𝑛|→/u, "rendered KaTeX glyphs must not leak");
  assert.equal(p.input, "The only input line contains an integer $n$.");
  assert.match(p.output, /all values of \$n\$/);
  assert.equal(p.constraints, "- $1 \\le n \\le 10^6$");
});

test("CSES: examples pair Input/Output blocks and keep the explanation", async () => {
  const p = await cses.extract(csesDoc(), CSES_URL);
  assert.deepEqual(p.examples, [
    { index: 1, input: "3", output: "3 10 5 16 8 4 2 1", explanation: "start at 3 and repeat." }
  ]);
});

test("CSES: never live (no rated contests)", async () => {
  assert.equal(await cses.liveContest(csesDoc(), CSES_URL), false);
});

// ---- CodeChef ----

const CC_URL = "https://www.codechef.com/problems/FLOW001";
const ccJson = () => JSON.parse(fixture("codechef-problem.json"));
const ccDoc = () => new JSDOM("<html><body></body></html>", { url: CC_URL }).window.document;
const jsonFetch = (body, calls = []) => async (url) => {
  calls.push(url);
  return { ok: true, json: async () => body };
};

test.beforeEach(() => codechef._clearCache());

test("CodeChef: matches practice and contest problem URLs", () => {
  assert.ok(codechef.matches("https://www.codechef.com/problems/FLOW001"));
  assert.ok(codechef.matches("https://www.codechef.com/START200D/problems/ABC?tab=statement"));
  assert.ok(!codechef.matches("https://www.codechef.com/practice"));
  assert.ok(!codechef.matches("https://www.codechef.com/START200D"));
  assert.ok(!codechef.matches("https://codechef.com.evil.com/problems/FLOW001"));
});

test("CodeChef: uses the problem API for the right contest", async () => {
  const calls = [];
  await codechef.extract(ccDoc(), CC_URL, { fetchImpl: jsonFetch(ccJson(), calls) });
  assert.equal(calls[0], "https://www.codechef.com/api/contests/PRACTICE/problems/FLOW001");

  codechef._clearCache();
  const contestCalls = [];
  await codechef.extract(ccDoc(), "https://www.codechef.com/START200D/problems/XYZ", {
    fetchImpl: jsonFetch(ccJson(), contestCalls)
  });
  assert.equal(contestCalls[0], "https://www.codechef.com/api/contests/START200D/problems/XYZ");
});

test("CodeChef: statement, formats, constraints, samples with explanations", async () => {
  const p = await codechef.extract(ccDoc(), CC_URL, { fetchImpl: jsonFetch(ccJson()) });
  assert.equal(p.ok, true);
  assert.equal(p.platform, "CodeChef");
  assert.equal(p.title, "Add Two Numbers (FLOW001)");
  assert.deepEqual(p.limits, { time: "1 s" });
  assert.equal(p.statement, "Your task is very simple: given two integers $A$ and $B$, add them.\nPrint the sum.");
  assert.match(p.input, /^- The first line contains an integer \$T\$/);
  assert.equal(p.constraints, "- $1 \\leq T \\leq 1000$\n- $0 \\leq A, B \\leq 10000$");
  assert.deepEqual(p.examples, [
    { index: 1, input: "3\n1 2\n100 200\n10 40", output: "3\n300\n50", explanation: "**Testcase 1:** $1 + 2 = 3$ & so on." }
  ]);
});

test("CodeChef: the editorial, tags and difficulty rating never reach the prompt", async () => {
  const p = await codechef.extract(ccDoc(), CC_URL, { fetchImpl: jsonFetch(ccJson()) });
  for (const mode of ["understand", "hints", "solution"]) {
    const prompt = buildPrompt({ problem: p, mode });
    assert.doesNotMatch(prompt, /SPOILER|EDITORIAL|editorial|185/, mode);
  }
});

test("CodeChef: missing data asks the user to retry", async () => {
  const result = await codechef.extract(ccDoc(), CC_URL, { fetchImpl: jsonFetch({ status: "error" }) });
  assert.equal(result.ok, false);
  assert.match(result.reason, /try again/);
});

test("CodeChef: live contest from the contest API (unix seconds), practice never live", async () => {
  const contestUrl = "https://www.codechef.com/START200D/problems/XYZ";
  const during = { time: { start: 1000, end: 2000, current: 1500 } };
  const after = { time: { start: 1000, end: 2000, current: 2500 } };
  const calls = [];
  assert.equal(await codechef.liveContest(null, contestUrl, { fetchImpl: jsonFetch(during, calls) }), "live");
  assert.equal(calls[0], "https://www.codechef.com/api/contests/START200D");

  codechef._clearCache();
  assert.equal(await codechef.liveContest(null, contestUrl, { fetchImpl: jsonFetch(after) }), false);

  codechef._clearCache();
  const noCurrent = { time: { start: 1000, end: 2000 } };
  assert.equal(await codechef.liveContest(null, contestUrl, { fetchImpl: jsonFetch(noCurrent), now: 1500 * 1000 }), "live");

  assert.equal(await codechef.liveContest(null, CC_URL, { fetchImpl: jsonFetch(during) }), false, "practice");

  codechef._clearCache();
  const failing = async () => {
    throw new Error("offline");
  };
  assert.equal(await codechef.liveContest(null, contestUrl, { fetchImpl: failing }), "unknown", "fails closed");
  // A retry after an "unknown" asks again (the failure isn't cached).
  assert.equal(await codechef.liveContest(null, contestUrl, { fetchImpl: jsonFetch(after) }), false, "retry");
});
