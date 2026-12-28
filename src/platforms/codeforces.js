// Codeforces problem extractor. Requires domText.js.
//
// Platform interface (every judge registers one of these):
//   NS.platforms.<id> = {
//     id, name,
//     matches(url)            -> boolean: is this a problem page?
//     extract(doc, url)       -> Promise<problem | { ok: false, reason }>
//     liveContest(doc, url)   -> Promise<false | "live" | "virtual" | "unknown">:
//                                false = practice is fine; "live" = the contest is running;
//                                "virtual" = your virtual participation is running;
//                                "unknown" = couldn't check (the button stays off until a retry).
//     problemKey(url)         -> optional stable id for the problem (used by the Solution lock)
//     logInfo(doc, url)       -> optional Promise<{ rating?, tags? }> for the problem log only.
//                                Never put into a prompt: ratings and tags are spoilers there.
//     logTitle(doc)           -> optional title for the log's Problem cell, when the page's
//                                own <title> says nothing useful (USACO).
//   }
// Add the file to the judge content_scripts entry in manifest.json.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});
  NS.platforms = NS.platforms || {};

  const PROBLEM_URL =
    /^https:\/\/([a-z0-9-]+\.)?codeforces\.com\/(problemset\/problem\/\d+\/[^/?#]+|contest\/\d+\/problem\/[^/?#]+|gym\/\d+\/problem\/[^/?#]+)/i;
  const CONTEST_ID = /codeforces\.com\/(?:problemset\/problem|contest|gym)\/(\d+)/i;

  const KNOWN_SECTIONS = {
    "input-specification": "input",
    "output-specification": "output",
    "note": "notes"
  };

  const sectionText = (node, baseUrl) => {
    if (!node) return { text: "", images: [] };
    const clone = node.cloneNode(true);
    clone.querySelectorAll(".section-title").forEach((el) => el.remove());
    return NS.domText.toText(clone, { baseUrl });
  };

  const headerValue = (headerNode, selector) => {
    const node = headerNode?.querySelector(selector);
    if (!node) return "";
    const clone = node.cloneNode(true);
    clone.querySelectorAll(".property-title").forEach((el) => el.remove());
    return NS.domText.toText(clone).text;
  };

  const collectExamples = (statementNode) => {
    // Only the <pre> is read, so the "Input / Copy" title row is never included.
    // Lines are either <div class="test-example-line"> children or <br>-separated text.
    const pre = (block) => NS.domText.toText(block?.querySelector("pre")).text;

    const inputs = Array.from(statementNode.querySelectorAll(".sample-tests .input"));
    const outputs = Array.from(statementNode.querySelectorAll(".sample-tests .output"));
    return inputs.map((input, index) => ({
      index: index + 1,
      input: pre(input),
      output: pre(outputs[index])
    }));
  };

  const extract = (doc = document, url = doc.location?.href || "") => {
    const statementNode = doc.querySelector(".problem-statement");
    if (!statementNode) {
      return {
        ok: false,
        reason: "No problem statement found on this page. Some gym problems are PDF-only."
      };
    }

    const headerNode = statementNode.querySelector(".header");
    const title =
      headerValue(headerNode, ".title") || (doc.title || "").replace(/\s*-\s*Codeforces\s*$/i, "").trim();

    const problem = {
      ok: true,
      platform: "Codeforces",
      title,
      url: url.split("#")[0],
      limits: {
        time: headerValue(headerNode, ".time-limit"),
        memory: headerValue(headerNode, ".memory-limit"),
        input: headerValue(headerNode, ".input-file"),
        output: headerValue(headerNode, ".output-file")
      },
      statement: "",
      input: "",
      output: "",
      notes: "",
      extraSections: [],
      examples: collectExamples(statementNode),
      images: [],
      interactive: false
    };

    const legend = [];
    Array.from(statementNode.children).forEach((child) => {
      if (child === headerNode || child.classList.contains("sample-tests")) return;

      const { text, images } = sectionText(child, url);
      problem.images.push(...images);
      if (!text) return;

      const known = Object.keys(KNOWN_SECTIONS).find((cls) => child.classList.contains(cls));
      if (known) {
        problem[KNOWN_SECTIONS[known]] = text;
        return;
      }

      const heading = NS.domText.toText(child.querySelector(".section-title")).text;
      if (heading) problem.extraSections.push({ title: heading, text });
      else legend.push(text);
    });

    problem.statement = legend.join("\n\n");
    problem.interactive =
      problem.extraSections.some((section) => /interaction/i.test(section.title)) ||
      /this is an interactive problem/i.test(problem.statement);

    return problem;
  };

  // Gym contests are not checked for a live round (they are practice-only for most users).
  const contestId = (url) => {
    const match = CONTEST_ID.exec(url || "");
    if (!match || /\/gym\//i.test(url)) return null;
    return Number(match[1]);
  };

  // Signed-in handle from the header ("Enter | Register" when signed out).
  const signedInHandle = (doc) =>
    doc?.querySelector?.(".lang-chooser a[href^='/profile/']")?.getAttribute("href")?.split("/profile/")[1] || null;

  // A running virtual participation in this contest, from your own submissions:
  // each one made during a virtual contest carries participantType "VIRTUAL" and the
  // participation's start time. So it's detected from your first submission on; before
  // that there is no public signal (contest.standings can't be filtered by handle).
  // Best effort: any error means "not detected".
  const virtualRunning = async (doc, url, id, durationSeconds, { fetchImpl, now = Date.now() } = {}) => {
    if (!/\/contest\/\d+\//i.test(url || "") || !Number.isFinite(durationSeconds)) return false;
    const handle = signedInHandle(doc);
    if (!handle) return false;
    try {
      const doFetch = fetchImpl || NS.pageFetch || globalThis.fetch;
      const origin = new URL(url).origin;
      const res = await doFetch(`${origin}/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=100`, {
        credentials: "include"
      });
      const json = await res.json();
      if (json?.status !== "OK" || !Array.isArray(json.result)) return false;
      const nowSec = now / 1000;
      return json.result.some((s) => {
        const author = s?.author;
        const start = Number(author?.startTimeSeconds);
        return (
          s.contestId === id &&
          author?.participantType === "VIRTUAL" &&
          Number.isFinite(start) &&
          nowSec >= start &&
          nowSec < start + durationSeconds
        );
      });
    } catch (_error) {
      return false;
    }
  };

  // The background script checks the public contest.list API (cached). If it can't be
  // reached, the answer is "unknown" and the page keeps the button off (fails closed).
  const liveContest = async (doc, url, options = {}) => {
    const id = contestId(url);
    if (!id || !NS.sendMessage) return false;
    const status = await NS.sendMessage({ type: NS.MSG.CONTEST_STATUS, contestId: id });
    if (!status?.known) return "unknown";
    if (status.live) return "live";
    if (await virtualRunning(doc, url, id, status.durationSeconds, options)) return "virtual";
    return false;
  };

  // ---- Latest submission (Debug / Refine) ----
  // Verified live (Dec 2026):
  //   GET  /api/user.status?handle=<h>&from=1&count=N  -> newest-first submissions
  //   POST /data/submitSource (submissionId, csrf_token) -> { source, verdict (HTML),
  //        testCount, "input#N", "output#N", "answer#N", "verdict#N", "checkerStdoutAndStderr#N" }
  //   The submission page itself uses this call; test data comes back already truncated.

  const PROBLEM_REF = /codeforces\.com\/(?:problemset\/problem\/(\d+)\/([^/?#]+)|(?:contest|gym)\/(\d+)\/problem\/([^/?#]+))/i;

  const problemRef = (url) => {
    const m = PROBLEM_REF.exec(url || "");
    if (!m) return null;
    return { contestId: Number(m[1] || m[3]), index: decodeURIComponent(m[2] || m[4]).toUpperCase() };
  };

  const stripTags = (html) => String(html || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

  const humanVerdict = (sub) => {
    if (!sub.verdict) return "";
    if (sub.verdict === "OK") return "Accepted";
    const words = sub.verdict.toLowerCase().replace(/_/g, " ");
    const name = words.charAt(0).toUpperCase() + words.slice(1);
    const onTest = Number.isInteger(sub.passedTestCount) && sub.verdict !== "COMPILATION_ERROR";
    return onTest ? `${name} on test ${sub.passedTestCount + 1}` : name;
  };

  const failingTestFrom = (data) => {
    const count = Number(data.testCount) || 0;
    for (let n = 1; n <= count; n++) {
      const verdict = data[`verdict#${n}`];
      if (verdict && verdict !== "OK") {
        return {
          index: n,
          input: NS.submissions.cleanCode(data[`input#${n}`]),
          expected: NS.submissions.cleanCode(data[`answer#${n}`]),
          output: NS.submissions.cleanCode(data[`output#${n}`]),
          checker: NS.submissions.cleanCode(data[`checkerStdoutAndStderr#${n}`])
        };
      }
    }
    return null;
  };

  const latestSubmission = async (doc = document, url = doc.location?.href || "", { want = "failing", fetchImpl } = {}) => {
    const S = NS.submissions;
    const doFetch = fetchImpl || NS.pageFetch || globalThis.fetch;
    const ref = problemRef(url);
    if (!ref) return S.fail("not-a-problem");

    const handle = signedInHandle(doc);
    const csrf = doc.querySelector("meta[name='X-Csrf-Token']")?.getAttribute("content");
    if (!handle || !csrf) return S.fail("not-signed-in");

    const origin = new URL(url).origin;
    try {
      const statusRes = await doFetch(`${origin}/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=200`, {
        credentials: "include"
      });
      const status = await statusRes.json();
      if (status?.status !== "OK") return S.fail("api-error");

      const mine = status.result.filter((s) => s.contestId === ref.contestId && String(s.problem?.index).toUpperCase() === ref.index);
      const sub = S.pick(mine, want, {
        isAccepted: (s) => s.verdict === "OK",
        isFinished: (s) => Boolean(s.verdict) && s.verdict !== "TESTING"
      });
      if (!sub) return S.fail("no-submissions");

      const body = new URLSearchParams({ submissionId: String(sub.id), csrf_token: csrf });
      const sourceRes = await doFetch(`${origin}/data/submitSource`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-csrf-token": csrf },
        body: body.toString()
      });
      const data = await sourceRes.json();
      const code = S.cleanCode(data?.source);
      if (!code) return S.fail("no-source");

      return {
        ok: true,
        id: sub.id,
        lang: sub.programmingLanguage || "",
        verdict: stripTags(data.verdict) || humanVerdict(sub),
        code,
        failingTest: sub.verdict === "OK" ? null : failingTestFrom(data),
        url: `${origin}/${ref.contestId >= 100000 ? "gym" : "contest"}/${ref.contestId}/submission/${sub.id}`
      };
    } catch (error) {
      return S.fail("network", error?.message || error);
    }
  };

  NS.platforms.codeforces = {
    id: "codeforces",
    name: "Codeforces",
    matches: (url) => PROBLEM_URL.test(url || ""),
    contestId,
    liveContest,
    latestSubmission,
    problemKey: (url) => {
      const ref = problemRef(url);
      return ref ? `${ref.contestId}${ref.index}` : null;
    },
    // Problem log only: the sidebar's tag boxes ("*800" is the rating).
    logInfo: async (doc = document) => {
      const boxes = Array.from(doc.querySelectorAll(".tag-box"));
      const ratingBox = boxes.find((b) => /^\*\d+$/.test((b.textContent || "").trim()));
      return {
        rating: ratingBox ? Number(ratingBox.textContent.trim().slice(1)) : null,
        tags: boxes.filter((b) => b !== ratingBox).map((b) => b.textContent.trim()).filter(Boolean)
      };
    },
    _virtualRunning: virtualRunning,
    extract: async (doc, url) => extract(doc, url),
    _problemRef: problemRef
  };

  if (typeof module !== "undefined") module.exports = NS.platforms.codeforces;
})();
