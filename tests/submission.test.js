// 1.2: attach my latest submission (Debug / Refine), code language, shortcut.
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");

require("../src/platforms/domText.js");
const S = require("../src/platforms/submissions.js");
const codeforces = require("../src/platforms/codeforces.js");
const atcoder = require("../src/platforms/atcoder.js");
const leetcode = require("../src/platforms/leetcode.js");
const { buildPrompt } = require("../src/promptBuilder.js");

const problem = {
  ok: true,
  platform: "Codeforces",
  title: "C. Test",
  url: "https://codeforces.com/contest/2236/problem/C",
  limits: {},
  statement: "Find it.",
  examples: [{ index: 1, input: "1", output: "2" }],
  starterCode: { lang: "C++", code: "class Solution {};" }
};

// ---- choosing which submission ----

test("pick: Debug takes the newest failing one, Refine the newest accepted, judging skipped", () => {
  const list = [
    { id: 5, v: "TESTING" },
    { id: 4, v: "OK" },
    { id: 3, v: "WA" },
    { id: 2, v: "OK" }
  ];
  const opts = { isAccepted: (s) => s.v === "OK", isFinished: (s) => s.v !== "TESTING" };
  assert.equal(S.pick(list, "failing", opts).id, 3);
  assert.equal(S.pick(list, "accepted", opts).id, 4);
  assert.equal(S.pick(list, "latest", opts).id, 4);
  assert.equal(S.pick([{ id: 1, v: "OK" }], "failing", opts).id, 1, "falls back to newest finished");
  assert.equal(S.pick([], "failing", opts), null);
  assert.equal(S.wantFor("refine"), "accepted");
  assert.equal(S.wantFor("debug"), "failing");
});

// ---- Codeforces ----

const CF_URL = "https://codeforces.com/contest/2236/problem/C";
const cfDoc = (signedIn = true) =>
  new JSDOM(
    `<html><head>${signedIn ? '<meta name="X-Csrf-Token" content="tok123">' : ""}</head><body>
     <div class="lang-chooser">${signedIn ? '<a href="/profile/cynex">cynex</a>' : '<a href="/enter">Enter</a>'}</div>
     </body></html>`,
    { url: CF_URL }
  ).window.document;

// Shapes match the live responses (Dec 2026).
const CF_STATUS = {
  status: "OK",
  result: [
    { id: 300, contestId: 2236, problem: { index: "C" }, verdict: "OK", passedTestCount: 9, programmingLanguage: "C++23 (GCC 14-64, msys2)" },
    { id: 200, contestId: 2236, problem: { index: "C" }, verdict: "WRONG_ANSWER", passedTestCount: 1, programmingLanguage: "C++23 (GCC 14-64, msys2)" },
    { id: 100, contestId: 9999, problem: { index: "C" }, verdict: "WRONG_ANSWER", passedTestCount: 0, programmingLanguage: "Python 3" }
  ]
};
const CF_SOURCE = {
  source: "#include <bits/stdc++.h>\r\nint main() {}\r\n",
  verdict: "<span class='verdict-rejected'>Wrong answer on test 2</span>",
  testCount: "2",
  "verdict#1": "OK",
  "input#1": "1",
  "output#1": "1",
  "answer#1": "1",
  "verdict#2": "WRONG_ANSWER",
  "input#2": "3\r\n1 2 3\r\n",
  "output#2": "5",
  "answer#2": "6",
  "checkerStdoutAndStderr#2": "wrong answer 1st numbers differ - expected: '6', found: '5'"
};

const cfFetch = (calls) => async (url, init = {}) => {
  calls.push({ url, init });
  const body = url.includes("/api/user.status") ? CF_STATUS : CF_SOURCE;
  return { ok: true, json: async () => body };
};

test("Codeforces: Debug attaches the failing submission with its failing test", async () => {
  const calls = [];
  const sub = await codeforces.latestSubmission(cfDoc(), CF_URL, { want: "failing", fetchImpl: cfFetch(calls) });
  assert.equal(sub.ok, true);
  assert.equal(sub.id, 200);
  assert.equal(sub.lang, "C++23 (GCC 14-64, msys2)");
  assert.equal(sub.verdict, "Wrong answer on test 2");
  assert.equal(sub.code, "#include <bits/stdc++.h>\nint main() {}");
  assert.deepEqual(sub.failingTest, {
    index: 2,
    input: "3\n1 2 3",
    expected: "6",
    output: "5",
    checker: "wrong answer 1st numbers differ - expected: '6', found: '5'"
  });
  assert.equal(sub.url, "https://codeforces.com/contest/2236/submission/200");

  assert.equal(calls[0].url, "https://codeforces.com/api/user.status?handle=cynex&from=1&count=200");
  assert.equal(calls[1].url, "https://codeforces.com/data/submitSource");
  assert.equal(calls[1].init.method, "POST");
  assert.equal(calls[1].init.headers["x-csrf-token"], "tok123");
  assert.equal(new URLSearchParams(calls[1].init.body).get("submissionId"), "200");
});

test("Codeforces: Refine attaches the accepted submission, without a failing test", async () => {
  const sub = await codeforces.latestSubmission(cfDoc(), CF_URL, { want: "accepted", fetchImpl: cfFetch([]) });
  assert.equal(sub.id, 300);
  assert.equal(sub.failingTest, null);
});

test("Codeforces: signed out or no submissions -> falls back (no network for signed out)", async () => {
  const calls = [];
  assert.deepEqual(await codeforces.latestSubmission(cfDoc(false), CF_URL, { fetchImpl: cfFetch(calls) }), {
    ok: false,
    reason: "not-signed-in"
  });
  assert.equal(calls.length, 0);

  const other = "https://codeforces.com/contest/1/problem/A";
  const none = await codeforces.latestSubmission(cfDoc(), other, { fetchImpl: cfFetch([]) });
  assert.equal(none.ok, false);
  assert.equal(none.reason, "no-submissions");

  const offline = async () => {
    throw new Error("offline");
  };
  assert.equal((await codeforces.latestSubmission(cfDoc(), CF_URL, { fetchImpl: offline })).reason, "network");
});

test("Codeforces: problem references for problemset, contest and gym URLs", () => {
  assert.deepEqual(codeforces._problemRef("https://codeforces.com/problemset/problem/2000/d"), { contestId: 2000, index: "D" });
  assert.deepEqual(codeforces._problemRef("https://codeforces.com/contest/1980/problem/F2"), { contestId: 1980, index: "F2" });
  assert.deepEqual(codeforces._problemRef("https://codeforces.com/gym/104114/problem/B"), { contestId: 104114, index: "B" });
});

// ---- AtCoder ----

const AC_URL = "https://atcoder.jp/contests/abc300/tasks/abc300_b";
const AC_LIST = `<html><body><table class="table"><thead><tr>
  <th>Submission Time</th><th>Task</th><th>User</th><th>Language</th><th>Score</th><th>Code Size</th><th>Status</th><th>Exec Time</th><th>Memory</th><th></th>
</tr></thead><tbody>
  <tr><td>t</td><td>B</td><td>me</td><td>C++ 20 (gcc 12.2)</td><td>0</td><td>1 KB</td><td><span class="label">2/10 WJ</span></td><td></td><td></td><td><a href="/contests/abc300/submissions/41">Detail</a></td></tr>
  <tr><td>t</td><td>B</td><td>me</td><td>C++ 20 (gcc 12.2)</td><td>0</td><td>1 KB</td><td><span class="label">WA</span></td><td>1 ms</td><td>1 KB</td><td><a href="/contests/abc300/submissions/40">Detail</a></td></tr>
  <tr><td>t</td><td>B</td><td>me</td><td>Python (CPython 3.11)</td><td>200</td><td>1 KB</td><td><span class="label">AC</span></td><td>1 ms</td><td>1 KB</td><td><a href="/contests/abc300/submissions/39">Detail</a></td></tr>
</tbody></table></body></html>`;
const acDetail = (code) => `<html><body><pre id="submission-code" class="prettyprint linenums">${code}</pre></body></html>`;

const acFetch = (calls, { loginRedirect = false } = {}) => async (url) => {
  calls.push(url);
  if (loginRedirect) return { ok: true, url: "https://atcoder.jp/login?continue=x", text: async () => "<html></html>" };
  const body = url.includes("/submissions/me")
    ? AC_LIST
    : url.endsWith("/40")
      ? acDetail("int main() { return 1; }")
      : acDetail("print(1)");
  return { ok: true, url, text: async () => body };
};

test("AtCoder: Debug skips the judging row and attaches the WA code with its language", async () => {
  const calls = [];
  const doc = new JSDOM("", { url: AC_URL }).window.document;
  const sub = await atcoder.latestSubmission(doc, AC_URL, { want: "failing", fetchImpl: acFetch(calls) });
  assert.equal(sub.ok, true);
  assert.equal(sub.verdict, "Wrong Answer");
  assert.equal(sub.lang, "C++ 20 (gcc 12.2)");
  assert.equal(sub.code, "int main() { return 1; }");
  assert.equal(sub.url, "https://atcoder.jp/contests/abc300/submissions/40");
  assert.equal(calls[0], "https://atcoder.jp/contests/abc300/submissions/me?f.Task=abc300_b");
});

test("AtCoder: Refine takes the accepted submission; signed out falls back", async () => {
  const doc = new JSDOM("", { url: AC_URL }).window.document;
  const sub = await atcoder.latestSubmission(doc, AC_URL, { want: "accepted", fetchImpl: acFetch([]) });
  assert.equal(sub.verdict, "Accepted");
  assert.equal(sub.code, "print(1)");

  const signedOut = await atcoder.latestSubmission(doc, AC_URL, { fetchImpl: acFetch([], { loginRedirect: true }) });
  assert.deepEqual(signedOut, { ok: false, reason: "not-signed-in" });
});

// ---- LeetCode ----

const LC_URL = "https://leetcode.com/problems/two-sum/description/";
const lcFetch = (calls, { signedIn = true } = {}) => async (url, init) => {
  const body = JSON.parse(init.body);
  calls.push({ url, body, headers: init.headers });
  if (body.query.includes("questionSubmissionList")) {
    return {
      ok: true,
      json: async () =>
        signedIn
          ? {
              data: {
                questionSubmissionList: {
                  submissions: [
                    { id: "77", statusDisplay: "Wrong Answer", lang: "cpp", langName: "C++" },
                    { id: "66", statusDisplay: "Accepted", lang: "python3", langName: "Python3" }
                  ]
                }
              }
            }
          : { data: { questionSubmissionList: null }, errors: [{ message: "User is not authenticated" }] }
    };
  }
  const id = body.variables.submissionId;
  return {
    ok: true,
    json: async () => ({
      data: {
        submissionDetails:
          id === 77
            ? { code: "class Solution {};\r\n", lastTestcase: "[3,3]\n6", codeOutput: "[0,0]", expectedOutput: "[0,1]", runtimeError: null, compileError: null, lang: { name: "cpp", verboseName: "C++" } }
            : { code: "class Solution: pass", lastTestcase: "", codeOutput: "", expectedOutput: "", lang: { name: "python3", verboseName: "Python3" } }
      }
    })
  };
};

test("LeetCode: Debug attaches the WA submission with the last test case", async () => {
  const calls = [];
  const doc = new JSDOM("", { url: LC_URL }).window.document;
  doc.cookie = "csrftoken=abc";
  const sub = await leetcode.latestSubmission(doc, LC_URL, { want: "failing", fetchImpl: lcFetch(calls) });
  assert.equal(sub.ok, true);
  assert.equal(sub.verdict, "Wrong Answer");
  assert.equal(sub.lang, "C++");
  assert.equal(sub.code, "class Solution {};");
  assert.deepEqual(sub.failingTest, { index: null, input: "[3,3]\n6", expected: "[0,1]", output: "[0,0]", checker: "" });
  assert.equal(calls[0].body.variables.questionSlug, "two-sum");
  assert.equal(calls[0].headers["x-csrftoken"], "abc");
  assert.equal(calls[1].body.variables.submissionId, 77);
});

test("LeetCode: Refine takes Accepted; signed out falls back", async () => {
  const doc = new JSDOM("", { url: LC_URL }).window.document;
  const sub = await leetcode.latestSubmission(doc, LC_URL, { want: "accepted", fetchImpl: lcFetch([]) });
  assert.equal(sub.verdict, "Accepted");
  assert.equal(sub.failingTest, null);

  const signedOut = await leetcode.latestSubmission(doc, LC_URL, { fetchImpl: lcFetch([], { signedIn: false }) });
  assert.equal(signedOut.ok, false);
});

test("LeetCode: starter code follows the preferred language, then the editor", async () => {
  leetcode._clearCache();
  const question = {
    questionFrontendId: "1",
    title: "Two Sum",
    difficulty: "Easy",
    content: "<p>x</p>",
    codeSnippets: [
      { lang: "C++", code: "cpp starter" },
      { lang: "Python3", code: "py starter" }
    ]
  };
  const fetchImpl = async () => ({ ok: true, json: async () => ({ data: { question } }) });
  const doc = new JSDOM("<button>C++</button>", { url: LC_URL }).window.document;
  assert.equal((await leetcode.extract(doc, LC_URL, { fetchImpl, codeLanguage: "Python" })).starterCode.code, "py starter");
  assert.equal((await leetcode.extract(doc, LC_URL, { fetchImpl })).starterCode.code, "cpp starter");
  assert.equal((await leetcode.extract(doc, LC_URL, { fetchImpl, codeLanguage: "Rust" })).starterCode.code, "cpp starter");
});

// ---- Prompt with attached code ----

const submission = {
  lang: "C++",
  verdict: "Wrong answer on test 2",
  code: "int main() {}",
  failingTest: { index: 2, input: "3\n1 2 3", expected: "6", output: "5", checker: "numbers differ" }
};

test("Debug prompt with attached code ends with the code and the failing test", () => {
  const prompt = buildPrompt({ problem, mode: "debug", submission });
  assert.match(
    prompt,
    /My code \(C\+\+, Wrong answer on test 2\):\nint main\(\) \{\}\n\nFailing test 2 input:\n3\n1 2 3\n\nExpected output:\n6\n\nMy output:\n5\n\nChecker comment:\nnumbers differ$/
  );
  assert.doesNotMatch(prompt, /My code:\n$/, "no paste placeholder when code is attached");
  assert.doesNotMatch(prompt, /Starter code/);
});

test("attached code and test data are capped", () => {
  const big = { ...submission, code: "x".repeat(30000), failingTest: { input: "y".repeat(5000) } };
  const prompt = buildPrompt({ problem, mode: "debug", submission: big });
  assert.match(prompt, /x{20000}\n\.\.\.\(truncated\)/);
  assert.match(prompt, /y{2000}\n\.\.\.\(truncated\)/);
  assert.ok(prompt.length < 24000);
});

test("compact (Google) prompt keeps a short code excerpt and drops the test", () => {
  const prompt = buildPrompt({
    problem,
    mode: "refine",
    submission: { ...submission, code: "z".repeat(5000) },
    compact: true,
    maxChars: 6000
  });
  assert.ok(prompt.length <= 6000);
  assert.match(prompt, /z{2500}\n\.\.\.\(truncated\)/);
  assert.doesNotMatch(prompt, /Failing test/);
});

test("modes other than Hint, Debug and Refine ignore an attached submission", () => {
  for (const mode of ["understand", "intuition", "solution"]) {
    assert.doesNotMatch(buildPrompt({ problem, mode, submission }), /My code/, mode);
  }
});

test("Hint attaches your latest attempt as context: nudge, don't fix; no failing test", () => {
  const withTest = { ...submission, failingTest: { index: 3, input: "5", expected: "1", output: "2" } };
  const prompt = buildPrompt({ problem, mode: "hints", submission: withTest });
  assert.match(prompt, /My current attempt is at the end..*do not fix my code, point out the exact bug/);
  assert.match(prompt, /My code \(/);
  assert.ok(prompt.trimEnd().endsWith(submission.code.trim()), "ends with the code, no paste prompt");
  assert.doesNotMatch(prompt, /Failing test/);
});

test("Hint without an attempt is exactly the plain Hint prompt", () => {
  const plain = buildPrompt({ problem, mode: "hints" });
  assert.equal(buildPrompt({ problem, mode: "hints", submission: { code: "  " } }), plain);
  assert.doesNotMatch(plain, /My code|My current attempt/);
});

// ---- Code language ----

test("preferred code language is requested only by modes that write code", () => {
  for (const mode of ["solution", "refine", "debug"]) {
    assert.match(buildPrompt({ problem, mode, codeLanguage: "Python" }), /When you write code, use Python\./, mode);
  }
  for (const mode of ["understand", "hints", "intuition"]) {
    assert.doesNotMatch(buildPrompt({ problem, mode, codeLanguage: "Python" }), /When you write code/, mode);
  }
  assert.doesNotMatch(buildPrompt({ problem, mode: "solution" }), /When you write code/, "no preference");
  assert.doesNotMatch(
    buildPrompt({ problem, mode: "refine", codeLanguage: "Python", submission }),
    /When you write code/,
    "the attached code's language wins"
  );
});

test("settings: code language and attach-submission are validated", () => {
  globalThis.CPSidekick = globalThis.CPSidekick || {};
  require("../src/shared/providers.js");
  const settings = require("../src/shared/settings.js");
  assert.equal(settings.DEFAULTS.codeLanguage, "");
  assert.equal(settings.DEFAULTS.attachSubmission, true);
  assert.equal(settings.sanitize({ codeLanguage: "Python" }).codeLanguage, "Python");
  assert.equal(settings.sanitize({ codeLanguage: "Brainfuck" }).codeLanguage, "");
  assert.equal(settings.sanitize({ attachSubmission: false }).attachSubmission, false);
});
