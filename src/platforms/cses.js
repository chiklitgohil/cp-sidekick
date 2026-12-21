// CSES Problem Set extractor. Requires domText.js. See codeforces.js for the platform interface.
//
// Markup (observed on cses.fi/problemset/task/1068, Dec 2026):
//   .title-block h1                      title
//   ul.task-constraints > li             "Time limit: 1.00 s", "Memory limit: 512 MB"
//   .content > div.md                    statement, then h1 sections:
//       Input | Output | Constraints | Example(s)
//       Example: p "Input:" + pre, p "Output:" + pre (repeated for several examples)
//   Math: KaTeX with <annotation encoding="application/x-tex"> (handled by domText).
// CSES has no rated contests, so there is no live-contest check.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});
  NS.platforms = NS.platforms || {};

  const TASK_URL = /^https:\/\/cses\.fi\/problemset\/task\/\d+/i;

  const SECTION_KEYS = {
    input: "input",
    output: "output",
    constraints: "constraints",
    example: "examples",
    examples: "examples",
    note: "notes",
    notes: "notes"
  };

  const toText = (nodes, baseUrl) => {
    if (!nodes.length) return { text: "", images: [] };
    const box = nodes[0].ownerDocument.createElement("div");
    nodes.forEach((node) => box.appendChild(node.cloneNode(true)));
    return NS.domText.toText(box, { baseUrl });
  };

  // Example section: "Input:" <pre>, "Output:" <pre>, optional "Explanation: ..." text.
  const parseExamples = (nodes) => {
    const examples = [];
    let current = null;
    let expect = null;
    nodes.forEach((node) => {
      if (node.nodeType !== 1) return;
      const text = (node.textContent || "").trim();
      if (node.tagName === "PRE") {
        if (expect === "input" || !current) {
          current = { index: examples.length + 1, input: "", output: "", explanation: "" };
          examples.push(current);
          current.input = NS.domText.toText(node).text;
        } else {
          current.output = NS.domText.toText(node).text;
        }
        expect = null;
        return;
      }
      if (/^input:?$/i.test(text)) expect = "input";
      else if (/^output:?$/i.test(text)) expect = "output";
      else if (current && text) {
        const extra = NS.domText.toText(node).text.replace(/^explanation:\s*/i, "");
        current.explanation = [current.explanation, extra].filter(Boolean).join("\n");
      }
    });
    return examples;
  };

  const extract = (doc = document, url = doc.location?.href || "") => {
    const md = doc.querySelector(".content .md") || doc.querySelector("div.md");
    if (!md) return { ok: false, reason: "No task statement found on this page." };

    const title =
      (doc.querySelector(".title-block h1")?.textContent || "").trim() ||
      (doc.title || "").replace(/^CSES\s*-\s*/i, "").trim();

    const limits = {};
    doc.querySelectorAll("ul.task-constraints li").forEach((li) => {
      const text = (li.textContent || "").replace(/\s+/g, " ").trim();
      const time = /time limit:\s*(.+)/i.exec(text);
      const memory = /memory limit:\s*(.+)/i.exec(text);
      if (time) limits.time = time[1];
      if (memory) limits.memory = memory[1];
    });

    // Split div.md into sections at each <h1>.
    const sections = { statement: [] };
    const extra = [];
    let currentKey = "statement";
    Array.from(md.childNodes).forEach((node) => {
      if (node.nodeType === 1 && /^H[1-3]$/.test(node.tagName)) {
        const heading = (node.textContent || "").trim();
        currentKey = SECTION_KEYS[heading.toLowerCase()] || `extra:${heading}`;
        if (currentKey.startsWith("extra:")) extra.push({ title: heading, key: currentKey });
        sections[currentKey] = sections[currentKey] || [];
        return;
      }
      sections[currentKey].push(node);
    });

    const statement = toText(sections.statement, url);
    const problem = {
      ok: true,
      platform: "CSES",
      title,
      url: url.split("#")[0],
      limits,
      statement: statement.text,
      constraints: toText(sections.constraints || [], url).text,
      input: toText(sections.input || [], url).text,
      output: toText(sections.output || [], url).text,
      notes: toText(sections.notes || [], url).text,
      extraSections: extra
        .map(({ title: t, key }) => ({ title: t, text: toText(sections[key], url).text }))
        .filter((s) => s.text),
      examples: parseExamples(sections.examples || []),
      images: statement.images,
      interactive: /interactive/i.test(statement.text.slice(0, 300))
    };

    if (!problem.statement && !problem.examples.length) {
      return { ok: false, reason: "Could not read this task statement." };
    }
    return problem;
  };

  NS.platforms.cses = {
    id: "cses",
    name: "CSES",
    matches: (url) => TASK_URL.test(url || ""),
    extract: async (doc, url) => extract(doc, url),
    liveContest: async () => false,
    problemKey: (url) => /\/task\/(\d+)/i.exec(url || "")?.[1] || null
  };

  if (typeof module !== "undefined") module.exports = NS.platforms.cses;
})();
