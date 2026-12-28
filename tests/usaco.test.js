// USACO (added in 1.5.1). Fixtures are saved usaco.org problem pages (Dec 2026):
//   usaco-problem.html  cpid=1428, 2024 US Open Platinum: limits note, five samples, scoring
//   usaco-fileio.html   cpid=1011, 2020 February Bronze: reads and writes files
//   usaco-plain.html    cpid=87, 2011 November Bronze: the old one-text-block format
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

require("../src/platforms/domText.js");
const usaco = require("../src/platforms/usaco.js");
const tryFirst = require("../src/shared/tryFirst.js");
const { buildPrompt } = require("../src/promptBuilder.js");

const fixture = (name) => fs.readFileSync(path.join(__dirname, "fixtures", name), "utf8");
const url = (cpid) => `https://usaco.org/index.php?page=viewproblem2&cpid=${cpid}`;
const doc = (name, cpid, html = fixture(name)) => new JSDOM(html, { url: url(cpid) }).window.document;

test("USACO: matches problem pages only", () => {
  assert.ok(usaco.matches(url(1428)));
  assert.ok(usaco.matches("https://www.usaco.org/index.php?page=viewproblem2&cpid=1428"));
  assert.ok(usaco.matches("https://usaco.org/index.php?page=viewproblem2&cpid=1371&lang=zh"));
  assert.ok(!usaco.matches("https://usaco.org/index.php?page=jan24results"));
  assert.ok(!usaco.matches("https://usaco.org/index.php?page=viewproblem2"), "needs a problem id");
  assert.ok(!usaco.matches("https://usaco.org/"));
});

test("USACO: title, limits from the note, statement, input, output", async () => {
  const p = await usaco.extract(doc("usaco-problem.html", 1428), url(1428));
  assert.equal(p.ok, true);
  assert.equal(p.platform, "USACO");
  assert.equal(p.title, "Identity Theft · USACO 2024 US Open Contest", "no division: it's a rating");
  assert.deepEqual(p.limits, { time: "3s", memory: "512MB" });
  assert.match(p.statement, /^\*\*Note: The time limit and memory limit/);
  assert.match(p.statement, /Farmer John's \$N\$/, "TeX kept as $...$");
  assert.doesNotMatch(p.statement, /INPUT FORMAT|Problem credits/);
  assert.match(p.input, /^The first line contains \$N\$/);
  assert.match(p.output, /^Output the minimum number of seconds/);
});

test("USACO: every sample, each with its own explanation; scoring as an extra section", async () => {
  const p = await usaco.extract(doc("usaco-problem.html", 1428), url(1428));
  assert.equal(p.examples.length, 5);
  assert.deepEqual(p.examples.map((e) => e.index), [1, 2, 3, 4, 5]);
  assert.equal(p.examples[0].input, "3\n1\n1\n1");
  assert.equal(p.examples[0].output, "5");
  assert.match(p.examples[0].explanation, /first subtask/);
  assert.match(p.examples[1].explanation, /adding '0' to the first two Farm ID/);
  assert.equal(p.examples[3].explanation, "");
  assert.deepEqual(p.extraSections.map((s) => s.title), ["SCORING"]);
  assert.match(p.extraSections[0].text, /Inputs 6-7/);
});

test("USACO: default limits when the statement has no note", async () => {
  const p = await usaco.extract(doc("usaco-fileio.html", 1011), url(1011));
  assert.deepEqual(p.limits, { time: "2 seconds (C/C++; 4 seconds for Java and Python)", memory: "256 MB" });
});

test("USACO: older problems keep their input and output file names", async () => {
  const p = await usaco.extract(doc("usaco-fileio.html", 1011), url(1011));
  assert.equal(p.title, "Triangles · USACO 2020 February Contest");
  assert.match(p.input, /^Read the input from the file triangles\.in\.\n/);
  assert.match(p.output, /^Write the output to the file triangles\.out\.\n/);
  assert.equal(p.examples[0].input, "4\n0 0\n0 1\n1 0\n1 2");
  assert.equal(p.examples[0].output, "2");
  const prompt = buildPrompt({ problem: p, mode: "hints" });
  assert.match(prompt, /triangles\.in/);
  assert.match(prompt, /triangles\.out/);
});

test("USACO: the 2011 plain-text format is split into sections", async () => {
  const p = await usaco.extract(doc("usaco-plain.html", 87), url(87));
  assert.equal(p.ok, true);
  assert.equal(p.title, "Cow Beauty Pageant · USACO 2011 November Contest");
  assert.match(p.statement, /^Hearing that the latest fashion trend/);
  assert.match(p.statement, /PROBLEM NAME: pageant$/, "the file names come from it");
  assert.doesNotMatch(p.statement, /INPUT FORMAT/);
  assert.match(p.input, /^Read the input from the file pageant\.in\.\n\* Line 1: Two space-separated integers/);
  assert.match(p.output, /^Write the output to the file pageant\.out\./);
  assert.equal(p.examples.length, 1);
  assert.equal(p.examples[0].input.split("\n")[0], "6 16");
  assert.equal(p.examples[0].output, "3");
  assert.match(p.examples[0].explanation, /two distinct spots/);
});

test("USACO: rendered MathJax keeps the TeX, not the drawn glyphs", async () => {
  const html = `<div class="panel"><h2>USACO 2024 January Contest, Bronze</h2><h2>Problem 1. Test</h2></div>
    <span id="probtext-text" class="mathjax"><p>There are <span class="MathJax">𝑁</span><script type="math/tex">N</script> cows.</p>
    <div class="prob-in-spec"><h4>INPUT FORMAT (input arrives from the terminal / stdin):</h4><p>One line.</p></div>
    <h4>SAMPLE INPUT:</h4><pre class="in">1\n</pre><h4>SAMPLE OUTPUT:</h4><pre class="out">2\n</pre></span>
    <p>Contest has ended.</p>`;
  const p = await usaco.extract(doc(null, 1, html), url(1));
  assert.equal(p.statement, "There are $N$ cows.");
  assert.equal(p.input, "One line.");
});

test("USACO contest guard: on for past contests, off while a contest runs (fails closed)", async () => {
  assert.equal(await usaco.liveContest(doc("usaco-problem.html", 1428)), false);
  assert.equal(await usaco.liveContest(doc("usaco-plain.html", 87)), false);
  const running = fixture("usaco-fileio.html").replace(/Contest has ended\.?(\s*No further submissions allowed\.)?/g, "Time remaining: 3 hrs, 12 min");
  assert.equal(await usaco.liveContest(doc(null, 1011, running)), "live");
  assert.equal(await usaco.liveContest(doc(null, 1011, "<p>Something went wrong</p>")), "live", "can't tell: stays off");
});

test("USACO: problem log gets the division and a real title; the lock key is the problem id", async () => {
  const d = doc("usaco-problem.html", 1428);
  assert.deepEqual(await usaco.logInfo(d), { rating: "Platinum", tags: [] });
  assert.equal(usaco.logTitle(d), "Identity Theft · USACO 2024 US Open Contest, Platinum");
  assert.equal(tryFirst.problemKey(usaco, url(1428)), "usaco:1428");
  assert.equal(tryFirst.problemKey(usaco, `${url(1428)}&lang=zh`), "usaco:1428", "same problem in another language");
});

test("USACO: the division never reaches the prompt", async () => {
  const p = await usaco.extract(doc("usaco-problem.html", 1428), url(1428));
  for (const mode of ["understand", "hints", "solution"]) {
    assert.doesNotMatch(buildPrompt({ problem: p, mode }), /Bronze|Silver|Gold|Platinum/);
  }
  const old = await usaco.extract(doc("usaco-plain.html", 87), url(87));
  assert.doesNotMatch(buildPrompt({ problem: old, mode: "hints" }), /Bronze/);
});
