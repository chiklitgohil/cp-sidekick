// LeetCode problem extractor. Requires domText.js. See codeforces.js for the platform interface.
//
// LeetCode is a React single-page app, so the statement is read from LeetCode's own
// GraphQL endpoint (the same one the page uses) instead of the rendered DOM.
// The rendered description is a fallback. Results are cached per problem, so the
// click handler never waits on the network after the page-load prefetch.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});
  NS.platforms = NS.platforms || {};

  const ORIGIN = "https://leetcode.com";
  const PROBLEM_URL = /^https:\/\/leetcode\.com\/(?:contest\/([^/?#]+)\/)?problems\/([^/?#]+)/i;
  const FETCH_TIMEOUT_MS = 8000;

  const QUERY = `query cpSidekickQuestion($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionFrontendId
    title
    difficulty
    topicTags { name }
    isPaidOnly
    content
    codeSnippets { lang langSlug code }
  }
}`;

  const parseUrl = (url) => {
    const match = PROBLEM_URL.exec(url || "");
    return match ? { contestSlug: match[1] || null, slug: match[2] } : null;
  };

  const withTimeout = async (fetchImpl, resource, init) => {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
    try {
      const doFetch = fetchImpl || NS.pageFetch || globalThis.fetch;
      const response = await doFetch(resource, { ...init, signal: controller?.signal });
      return response.ok ? await response.json() : null;
    } catch (_error) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const questionCache = new Map();
  const fetchQuestion = (slug, fetchImpl) => {
    if (!questionCache.has(slug)) {
      const request = withTimeout(fetchImpl, `${ORIGIN}/graphql/`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: QUERY, variables: { titleSlug: slug } })
      }).then((json) => {
        const question = json?.data?.question || null;
        if (!question) questionCache.delete(slug); // retry next time
        return question;
      });
      questionCache.set(slug, request);
    }
    return questionCache.get(slug);
  };

  const htmlToText = (doc, html, baseUrl) => {
    const Parser = doc.defaultView?.DOMParser || globalThis.DOMParser;
    // DOMParser documents are inert: no scripts run and no images load.
    const parsed = new Parser().parseFromString(`<div>${html}</div>`, "text/html");
    return NS.domText.toText(parsed.body, { baseUrl });
  };

  // The editor's language picker is a button whose text is the language name (e.g. "C++").
  const editorLanguage = (doc, snippets) => {
    const names = new Set(snippets.map((s) => s.lang));
    const button = Array.from(doc.querySelectorAll("button")).find((b) => names.has((b.textContent || "").trim()));
    return button ? button.textContent.trim() : null;
  };

  // Settings "Code language" -> LeetCode's snippet language names.
  const LEETCODE_LANGS = {
    "C++": "C++",
    Python: "Python3",
    Java: "Java",
    C: "C",
    "C#": "C#",
    JavaScript: "JavaScript",
    Go: "Go",
    Rust: "Rust",
    Kotlin: "Kotlin"
  };

  const extract = async (doc = document, url = doc.location?.href || "", { fetchImpl, codeLanguage = "" } = {}) => {
    const parts = parseUrl(url);
    if (!parts) return { ok: false, reason: "This is not a LeetCode problem page." };

    const question = await fetchQuestion(parts.slug, fetchImpl);

    let html = question?.content || "";
    if (!html && question?.isPaidOnly) {
      return { ok: false, reason: "This is a LeetCode Premium problem; its statement isn't available." };
    }
    if (!html) {
      html = doc.querySelector("[data-track-load='description_content']")?.innerHTML || "";
    }
    if (!html) return { ok: false, reason: "Couldn't read this problem yet. Wait for the page to load and try again." };

    const { text, images } = htmlToText(doc, html, ORIGIN);

    const fallbackTitle = (doc.title || "").replace(/\s*-\s*LeetCode\s*$/i, "").trim();
    const title = question
      ? `${question.questionFrontendId ? `${question.questionFrontendId}. ` : ""}${question.title}`
      : fallbackTitle || parts.slug;

    const snippets = question?.codeSnippets || [];
    // Starter code: preferred language first, then the language open in the editor.
    const preferred = LEETCODE_LANGS[codeLanguage];
    const snippet =
      (preferred && snippets.find((s) => s.lang === preferred)) ||
      (snippets.length ? snippets.find((s) => s.lang === editorLanguage(doc, snippets)) : null) ||
      null;

    return {
      ok: true,
      platform: "LeetCode",
      title,
      url: `${ORIGIN}/problems/${parts.slug}/`,
      difficulty: question?.difficulty || "",
      limits: {},
      // LeetCode statements include their examples and constraints inline.
      statement: text,
      input: "",
      output: "",
      notes: "",
      extraSections: [],
      examples: [],
      images,
      interactive: false,
      starterCode: snippet ? { lang: snippet.lang, code: snippet.code } : null
    };
  };

  const contestCache = new Map();
  const liveContest = async (_doc, url, { fetchImpl, now = Date.now() } = {}) => {
    const parts = parseUrl(url);
    if (!parts?.contestSlug) return false;
    if (!contestCache.has(parts.contestSlug)) {
      contestCache.set(
        parts.contestSlug,
        withTimeout(fetchImpl, `${ORIGIN}/contest/api/info/${encodeURIComponent(parts.contestSlug)}/`, {
          credentials: "include"
        })
      );
    }
    const info = await contestCache.get(parts.contestSlug);
    const start = Number(info?.contest?.start_time) * 1000;
    const duration = Number(info?.contest?.duration) * 1000;
    if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) {
      // Couldn't check: the button stays off until a retry succeeds (fails closed).
      contestCache.delete(parts.contestSlug);
      return "unknown";
    }
    return now >= start && now < start + duration ? "live" : false;
  };

  // ---- Latest submission (Debug / Refine) ----
  // GraphQL, same endpoint the page uses (needs the csrftoken cookie as x-csrftoken):
  //   questionSubmissionList(questionSlug, offset, limit) -> newest-first submissions
  //   submissionDetails(submissionId) -> code, lang, lastTestcase, codeOutput, expectedOutput
  const SUBMISSION_LIST = `query cpSidekickSubmissions($questionSlug: String!, $offset: Int!, $limit: Int!) {
  questionSubmissionList(questionSlug: $questionSlug, offset: $offset, limit: $limit) {
    submissions { id statusDisplay lang langName }
  }
}`;
  const SUBMISSION_DETAILS = `query cpSidekickSubmission($submissionId: Int!) {
  submissionDetails(submissionId: $submissionId) {
    code
    runtimeError
    compileError
    lastTestcase
    codeOutput
    expectedOutput
    lang { name verboseName }
  }
}`;

  const latestSubmission = async (doc = document, url = doc.location?.href || "", { want = "failing", fetchImpl } = {}) => {
    const S = NS.submissions;
    const parts = parseUrl(url);
    if (!parts) return S.fail("not-a-problem");
    const csrf = (/(?:^|;\s*)csrftoken=([^;]+)/.exec(doc.cookie || "") || [])[1] || "";

    const gql = (query, variables) =>
      withTimeout(fetchImpl, `${ORIGIN}/graphql/`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", "x-csrftoken": csrf },
        body: JSON.stringify({ query, variables })
      });

    const list = await gql(SUBMISSION_LIST, { questionSlug: parts.slug, offset: 0, limit: 20 });
    const submissions = list?.data?.questionSubmissionList?.submissions;
    if (!Array.isArray(submissions)) return S.fail(list ? "not-signed-in" : "network");

    const sub = S.pick(submissions, want, {
      isAccepted: (s) => s.statusDisplay === "Accepted",
      isFinished: (s) => Boolean(s.statusDisplay) && !/pending|judging/i.test(s.statusDisplay)
    });
    if (!sub) return S.fail("no-submissions");

    const details = (await gql(SUBMISSION_DETAILS, { submissionId: Number(sub.id) }))?.data?.submissionDetails;
    const code = S.cleanCode(details?.code);
    if (!code) return S.fail("no-source");

    const accepted = sub.statusDisplay === "Accepted";
    const failingTest =
      !accepted && (details.lastTestcase || details.runtimeError || details.compileError)
        ? {
            index: null,
            input: S.cleanCode(details.lastTestcase),
            expected: S.cleanCode(details.expectedOutput),
            output: S.cleanCode(details.codeOutput),
            checker: S.cleanCode(details.runtimeError || details.compileError)
          }
        : null;

    return {
      ok: true,
      lang: details.lang?.verboseName || sub.langName || sub.lang || "",
      verdict: sub.statusDisplay || "",
      code,
      failingTest,
      url: `${ORIGIN}/submissions/detail/${sub.id}/`
    };
  };

  NS.platforms.leetcode = {
    id: "leetcode",
    name: "LeetCode",
    matches: (url) => Boolean(parseUrl(url)),
    extract,
    liveContest,
    latestSubmission,
    problemKey: (url) => parseUrl(url)?.slug?.toLowerCase() || null,
    // Problem log only: difficulty and topics (from the same, cached question request).
    logInfo: async (_doc, url, { fetchImpl } = {}) => {
      const parts = parseUrl(url);
      const question = parts ? await fetchQuestion(parts.slug, fetchImpl) : null;
      return {
        rating: question?.difficulty || null,
        tags: (question?.topicTags || []).map((t) => t?.name).filter(Boolean)
      };
    },
    _clearCache: () => {
      questionCache.clear();
      contestCache.clear();
    }
  };

  if (typeof module !== "undefined") module.exports = NS.platforms.leetcode;
})();
