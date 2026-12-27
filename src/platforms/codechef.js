// CodeChef problem extractor. Requires domText.js. See codeforces.js for the platform interface.
//
// CodeChef is a single-page app; the statement comes from CodeChef's own API
// (observed Dec 2026):
//   GET /api/contests/<CONTEST|PRACTICE>/problems/<CODE>
//     problem_name, max_timelimit (seconds),
//     problemComponents { statement, inputFormat, outputFormat, constraints, subtasks,
//                         sampleTestCases: [{ input, output, explanation }] }  (Markdown + $TeX$)
//   GET /api/contests/<CONTEST>  ->  time { start, end, current }  (unix seconds)
// The same problem response also contains the editorial (text_editorial_body,
// editorial_url, video_editorial_url). Those fields are never read: no spoilers.
// The difficulty rating and tags never go into the prompt either (spoilers); they're
// read only for the user's own problem log (logInfo).
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});
  NS.platforms = NS.platforms || {};

  const ORIGIN = "https://www.codechef.com";
  const PROBLEM_URL = /^https:\/\/www\.codechef\.com\/(?:([A-Za-z0-9_]+)\/)?problems\/([A-Za-z0-9_]+)/i;
  const FETCH_TIMEOUT_MS = 8000;

  const parseUrl = (url) => {
    const match = PROBLEM_URL.exec(url || "");
    if (!match) return null;
    return { contest: (match[1] || "PRACTICE").toUpperCase(), code: match[2].toUpperCase() };
  };

  const getJson = async (resource, fetchImpl) => {
    const doFetch = fetchImpl || NS.pageFetch || globalThis.fetch;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
    try {
      const response = await doFetch(resource, { credentials: "include", signal: controller?.signal });
      return response.ok ? await response.json() : null;
    } catch (_error) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  // CodeChef fields are Markdown with $TeX$, sometimes with a little HTML mixed in.
  // Keep the Markdown/TeX as-is (the AI reads it fine); turn HTML into plain text.
  const ENTITIES = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
  const markdownToText = (value) =>
    String(value || "")
      .replace(/\r\n?/g, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d)>/gi, "\n")
      .replace(/<[a-z/][^>]*>/gi, "")
      .replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (m) => ENTITIES[m])
      .split("\n")
      .map((line) => line.replace(/[ \t]+$/, ""))
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

  const problemCache = new Map();
  const fetchProblem = (parts, fetchImpl) => {
    const key = `${parts.contest}/${parts.code}`;
    if (!problemCache.has(key)) {
      const request = getJson(`${ORIGIN}/api/contests/${parts.contest}/problems/${parts.code}`, fetchImpl).then((json) => {
        const ok = json && (json.problemComponents || json.body) && json.status !== "error";
        if (!ok) problemCache.delete(key); // retry next time
        return ok ? json : null;
      });
      problemCache.set(key, request);
    }
    return problemCache.get(key);
  };

  const extract = async (doc = document, url = doc.location?.href || "", { fetchImpl } = {}) => {
    const parts = parseUrl(url);
    if (!parts) return { ok: false, reason: "This is not a CodeChef problem page." };

    const data = await fetchProblem(parts, fetchImpl);
    if (!data) return { ok: false, reason: "Couldn't read this problem yet. Wait for the page to load and try again." };

    // Only these fields are read. Never the editorial ones.
    const c = data.problemComponents || {};
    const statement = markdownToText(c.statement) || markdownToText(data.body);
    const timeLimit = String(data.max_timelimit || "").trim();

    const examples = (Array.isArray(c.sampleTestCases) ? c.sampleTestCases : []).map((sample, i) => ({
      index: i + 1,
      input: markdownToText(sample.input),
      output: markdownToText(sample.output),
      explanation: markdownToText(sample.explanation)
    }));

    const subtasks = markdownToText(c.subtasks);

    return {
      ok: true,
      platform: "CodeChef",
      title: `${data.problem_name || parts.code} (${parts.code})`,
      url: `${ORIGIN}/${parts.contest === "PRACTICE" ? "" : `${parts.contest}/`}problems/${parts.code}`,
      limits: timeLimit ? { time: /^\d+(\.\d+)?$/.test(timeLimit) ? `${timeLimit} s` : timeLimit } : {},
      statement,
      constraints: markdownToText(c.constraints),
      input: markdownToText(c.inputFormat),
      output: markdownToText(c.outputFormat),
      notes: "",
      extraSections: subtasks ? [{ title: "Subtasks", text: subtasks }] : [],
      examples,
      images: [],
      interactive: /interactive/i.test(statement.slice(0, 300))
    };
  };

  const contestCache = new Map();
  const liveContest = async (_doc, url, { fetchImpl, now = Date.now() } = {}) => {
    const parts = parseUrl(url);
    if (!parts || parts.contest === "PRACTICE") return false;
    if (!contestCache.has(parts.contest)) {
      contestCache.set(parts.contest, getJson(`${ORIGIN}/api/contests/${parts.contest}`, fetchImpl));
    }
    const time = (await contestCache.get(parts.contest))?.time;
    const start = Number(time?.start);
    const end = Number(time?.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      // Couldn't check: the button stays off until a retry succeeds (fails closed).
      contestCache.delete(parts.contest);
      return "unknown";
    }
    // Prefer CodeChef's own clock when given (unix seconds).
    const current = Number.isFinite(Number(time.current)) ? Number(time.current) : now / 1000;
    return current >= start && current < end ? "live" : false;
  };

  NS.platforms.codechef = {
    id: "codechef",
    name: "CodeChef",
    matches: (url) => Boolean(parseUrl(url)),
    extract,
    liveContest,
    problemKey: (url) => parseUrl(url)?.code || null,
    // Problem log only: difficulty rating and tags (never in the prompt).
    logInfo: async (_doc, url, { fetchImpl } = {}) => {
      const parts = parseUrl(url);
      const data = parts ? await fetchProblem(parts, fetchImpl) : null;
      const rating = Number(data?.difficulty_rating);
      return {
        rating: Number.isFinite(rating) && rating > 0 ? rating : null,
        tags: (Array.isArray(data?.computed_tags) ? data.computed_tags : []).map(String).filter(Boolean)
      };
    },
    _markdownToText: markdownToText,
    _clearCache: () => {
      problemCache.clear();
      contestCache.clear();
    }
  };

  if (typeof module !== "undefined") module.exports = NS.platforms.codechef;
})();
