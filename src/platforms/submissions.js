// Shared helpers for "attach my latest submission" (Debug / Refine).
//
// Each judge that supports it adds `latestSubmission(doc, url, { want })` to its
// platform object and returns:
//   { ok: true, lang, verdict, code, url, failingTest?: { index, input, expected, output, checker } }
//   { ok: false, reason }   (not signed in, no submissions, network error...)
// Anything other than ok: true falls back to the "paste your code" flow.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  /**
   * Picks the submission to attach from a newest-first list.
   * want "failing":  newest finished, non-accepted one (Debug); else newest finished.
   * want "accepted": newest accepted one (Refine); else newest finished.
   * want "latest":   newest finished one.
   * Submissions still being judged are skipped.
   */
  const pick = (list, want, { isAccepted, isFinished = () => true }) => {
    const finished = (list || []).filter(isFinished);
    if (want === "failing") return finished.find((s) => !isAccepted(s)) || finished[0] || null;
    if (want === "accepted") return finished.find(isAccepted) || finished[0] || null;
    return finished[0] || null;
  };

  // Debug: newest failing; Refine: newest accepted; Hint: whatever you submitted last.
  const wantFor = (mode) => (mode === "refine" ? "accepted" : mode === "hints" ? "latest" : "failing");

  // Normalizes line endings and strips trailing whitespace at the end.
  const cleanCode = (code) => String(code || "").replace(/\r\n?/g, "\n").replace(/\s+$/, "");

  const parseHtml = (doc, html) => {
    const Parser = doc?.defaultView?.DOMParser || globalThis.DOMParser;
    return new Parser().parseFromString(html, "text/html");
  };

  // detail: the underlying error message, for the console (never shown in the prompt).
  const fail = (reason, detail) => (detail ? { ok: false, reason, detail: String(detail) } : { ok: false, reason });

  NS.submissions = { pick, wantFor, cleanCode, parseHtml, fail };

  if (typeof module !== "undefined") module.exports = NS.submissions;
})();
