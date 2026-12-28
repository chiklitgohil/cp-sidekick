// USACO (usaco.org) extractor. Requires domText.js. See codeforces.js for the platform interface.
//
// Markup (observed on index.php?page=viewproblem2&cpid=1371, 1011, 87 and others, Dec 2026):
//   .panel h2 (two)                 "USACO 2024 January Contest, Bronze", "Problem 1. Majority Opinion"
//   #probtext-text.mathjax          the statement (Dec 2015 onwards), children:
//       p ...                       statement paragraphs (a first "**Note: The time limit ...**"
//                                   paragraph when the limits differ from the default)
//       div.prob-in-spec            h4 "INPUT FORMAT (...)" + paragraphs
//       div.prob-out-spec           h4 "OUTPUT FORMAT (...)" + paragraphs
//       h4 + pre.in, h4 + pre.out   samples (there can be several pairs)
//       p ...                       sample explanation
//       div.prob-section            h4 "SCORING:" (and other extra sections)
//   #probtext-text.mono.prewrap     older problems (2011-2015): one preformatted text block with
//                                   "INPUT FORMAT:", "SAMPLE INPUT (file x.in):" ... heading lines.
//   Headings are translated on ?lang= pages, so sections are found by class, not by text.
//   Before Dec 2020 problems read and write files: "INPUT FORMAT (file triangles.in):".
//   Math: MathJax 2, TeX in <script type="math/tex"> (handled by domText), or raw $...$.
//   No limits block: 2 s (C/C++; 4 s Java/Python) and 256 MB unless the statement says otherwise.
//
// Contests: USACO's rules forbid AI during a contest, and each contest is a personal 4-5 hour
// window over several days. A past contest's problem page says "Contest has ended."; anything
// else (a running timer, a page we can't read) counts as live, so the button stays off.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});
  NS.platforms = NS.platforms || {};

  const PROBLEM_URL = /^https:\/\/(?:www\.)?usaco\.org\/index\.php\?(?:[^#]*&)?page=viewproblem2(?:&|$|#)/i;
  const CPID = /[?&]cpid=(\d+)/i;
  const DEFAULT_LIMITS = { time: "2 seconds (C/C++; 4 seconds for Java and Python)", memory: "256 MB" };
  const DIVISIONS = ["Bronze", "Silver", "Gold", "Platinum"];

  const clean = (text) => (text || "").replace(/\s+/g, " ").trim();

  const toText = (nodes, baseUrl) => {
    if (!nodes.length) return { text: "", images: [] };
    const box = nodes[0].ownerDocument.createElement("div");
    nodes.forEach((node) => box.appendChild(node.cloneNode(true)));
    return NS.domText.toText(box, { baseUrl });
  };

  // "(file triangles.in)" in a heading: older problems read and write files.
  const fileIn = (heading) => /\(file\s+([^)\s]+)\)/i.exec(heading || "")?.[1] || "";
  const withFile = (text, file, verb) => (file ? `${verb} the file ${file}.${text ? `\n${text}` : ""}` : text);

  // "**Note: The time limit and memory limit for this problem are 3s and 512MB, ...**"
  const limitsFrom = (text) => {
    const limits = { ...DEFAULT_LIMITS };
    const head = (text || "").slice(0, 600);
    const both = /time limit and memory limit for this problem (?:are|is) ([^\s,]+) and ([^\s,.]+)/i.exec(head);
    const time = /time limit for this problem is ([^\s,]+?)[,.]?(?:\s|\*|$)/i.exec(head);
    const memory = /memory limit for this problem is ([^\s,]+?)[,.]?(?:\s|\*|$)/i.exec(head);
    if (both) {
      limits.time = both[1];
      limits.memory = both[2];
    } else {
      if (time) limits.time = time[1];
      if (memory) limits.memory = memory[1];
    }
    return limits;
  };

  // The division (Bronze ... Platinum) is a difficulty rating: it goes in the log, never
  // in a prompt. "USACO 2024 US Open Contest, Platinum" -> "USACO 2024 US Open Contest";
  // "Cow Beauty Pageant (Bronze Level)" -> "Cow Beauty Pageant".
  const DIVISION_SUFFIX = /\s*,?\s*\b(?:Bronze|Silver|Gold|Platinum)\b(?:\s+(?:Division|Level))?\s*$/i;
  const DIVISION_PAREN = /\s*\((?:Bronze|Silver|Gold|Platinum)(?:\s+(?:Division|Level))?\)\s*$/i;
  const withoutDivision = ({ contest, problem }) => ({
    contest: contest.replace(DIVISION_SUFFIX, "").trim(),
    problem: problem.replace(DIVISION_PAREN, "").trim()
  });

  const titleOf = (doc) => {
    const heads = Array.from(doc.querySelectorAll(".panel h2")).map((h) => clean(h.textContent));
    const contest = heads.find((h) => /^USACO\b/i.test(h)) || "";
    const problem = heads.find((h) => /^Problem\s+\d+/i.test(h)) || heads[1] || "";
    return { contest, problem: problem.replace(/^Problem\s+\d+\.\s*/i, "").trim() || problem };
  };

  // Current format: sections by class.
  const fromStructured = (root, url) => {
    const statementNodes = [];
    const examples = [];
    // Text after a sample explains that sample (until the next one).
    const explained = new Map();
    const explain = (node) => {
      const last = examples[examples.length - 1];
      if (!explained.has(last)) explained.set(last, []);
      explained.get(last).push(node);
    };
    const extra = [];
    let input = "";
    let output = "";
    let inputFile = "";
    let outputFile = "";
    let seenSample = false;

    const sectionText = (div) => {
      const nodes = Array.from(div.childNodes).filter((n) => !(n.nodeType === 1 && n.tagName === "H4"));
      return toText(nodes, url).text;
    };

    Array.from(root.childNodes).forEach((node) => {
      if (node.nodeType !== 1) {
        if ((node.textContent || "").trim()) (seenSample ? explain(node) : statementNodes.push(node));
        return;
      }
      const heading = clean(node.querySelector?.(":scope > h4")?.textContent);
      if (node.classList.contains("prob-in-spec")) {
        inputFile = fileIn(heading);
        input = sectionText(node);
      } else if (node.classList.contains("prob-out-spec")) {
        outputFile = fileIn(heading);
        output = sectionText(node);
      } else if (node.classList.contains("prob-section")) {
        const text = sectionText(node);
        if (text) extra.push({ title: heading.replace(/:\s*$/, "") || "Notes", text });
      } else if (node.tagName === "PRE" && node.classList.contains("in")) {
        seenSample = true;
        examples.push({ index: examples.length + 1, input: NS.domText.toText(node).text, output: "", explanation: "" });
      } else if (node.tagName === "PRE" && node.classList.contains("out")) {
        if (!examples.length) examples.push({ index: 1, input: "", output: "", explanation: "" });
        examples[examples.length - 1].output = NS.domText.toText(node).text;
      } else if (node.tagName === "H4") {
        // "SAMPLE INPUT:" / "SAMPLE OUTPUT:" labels: the pre that follows says which.
      } else if (/^Problem credits:/i.test(clean(node.textContent))) {
        // Author credit: not part of the task.
      } else if (seenSample) {
        explain(node);
      } else {
        statementNodes.push(node);
      }
    });

    const statement = toText(statementNodes, url);
    for (const [example, nodes] of explained) example.explanation = toText(nodes, url).text;
    return {
      statement,
      input: withFile(input, inputFile, "Read the input from"),
      output: withFile(output, outputFile, "Write the output to"),
      examples,
      extra
    };
  };

  // Older format: one text block with heading lines such as "SAMPLE INPUT (file pageant.in):".
  const HEADING = /^([A-Z][A-Z ]+?)(?:\s*\(file\s+[^)]+\))?:\s*$/;
  const fromPlain = (root) => {
    const lines = (root.textContent || "").replace(/\r\n?/g, "\n").split("\n");
    const parts = [{ name: "STATEMENT", heading: "", lines: [] }];
    lines.forEach((line) => {
      const match = HEADING.exec(line.trim());
      if (match) parts.push({ name: match[1].trim(), heading: line.trim(), lines: [] });
      else parts[parts.length - 1].lines.push(line);
    });
    const body = (part) => (part ? part.lines.join("\n").replace(/^\n+|\s+$/g, "") : "");
    const find = (name) => parts.find((p) => p.name === name);
    const all = (name) => parts.filter((p) => p.name === name);

    // The first line repeats the title ("Problem 4: Cow Beauty Pageant (Bronze Level) [Brian Dean]").
    const statementLines = body(parts[0]).split("\n");
    if (/^Problem\s+\d+:/i.test(statementLines[0] || "")) statementLines.shift();
    let statement = statementLines.join("\n").trim();
    const name = find("PROBLEM NAME");
    if (name) statement = `${statement}\n\nProblem name: ${body(name)}`.trim();

    const inputs = all("SAMPLE INPUT");
    const outputs = all("SAMPLE OUTPUT");
    const examples = inputs.map((part, i) => ({
      index: i + 1,
      input: body(part),
      output: body(outputs[i]),
      explanation: [body(find("INPUT DETAILS")), body(find("OUTPUT DETAILS"))].filter(Boolean).join("\n\n")
    }));
    const inputFile = fileIn(inputs[0]?.heading);
    const outputFile = fileIn(outputs[0]?.heading);
    return {
      statement: { text: statement, images: [] },
      input: withFile(body(find("INPUT FORMAT")), inputFile, "Read the input from"),
      output: withFile(body(find("OUTPUT FORMAT")), outputFile, "Write the output to"),
      examples,
      extra: []
    };
  };

  const extract = (doc = document, url = doc.location?.href || "") => {
    const root = doc.getElementById("probtext-text");
    if (!root) return { ok: false, reason: "No problem statement found on this page." };

    const { contest, problem: name } = withoutDivision(titleOf(doc));
    const structured = Boolean(root.querySelector(".prob-in-spec, .prob-out-spec, pre.in, pre.out"));
    const parts = structured ? fromStructured(root, url) : fromPlain(root);

    const problem = {
      ok: true,
      platform: "USACO",
      title: [name, contest].filter(Boolean).join(" · ") || clean(doc.title),
      url: url.split("#")[0],
      limits: limitsFrom(parts.statement.text),
      statement: parts.statement.text,
      constraints: "",
      input: parts.input,
      output: parts.output,
      notes: "",
      extraSections: parts.extra,
      examples: parts.examples,
      images: parts.statement.images,
      interactive: /\binteractive\b/i.test(parts.statement.text.slice(0, 400))
    };
    if (!problem.statement && !problem.examples.length) {
      return { ok: false, reason: "Could not read this problem statement." };
    }
    return problem;
  };

  // Off unless the page says the contest is over (fails closed).
  const liveContest = async (doc = document) => {
    const text = clean(doc.body?.textContent);
    if (/Contest has ended/i.test(text)) return false;
    return "live";
  };

  NS.platforms.usaco = {
    id: "usaco",
    name: "USACO",
    matches: (url) => PROBLEM_URL.test(url || "") && CPID.test(url || ""),
    extract: async (doc, url) => extract(doc, url),
    liveContest,
    problemKey: (url) => CPID.exec(url || "")?.[1] || null,
    // For the problem log's Problem cell: every page is titled just "USACO".
    logTitle: (doc = document) => {
      const { contest, problem } = titleOf(doc);
      return problem ? `${problem} · ${contest || "USACO"}` : "";
    },
    // The division, for the problem log only (never in a prompt).
    logInfo: async (doc = document) => {
      const { contest } = titleOf(doc);
      const division = DIVISIONS.find((d) => new RegExp(`\\b${d}\\b`, "i").test(contest)) || null;
      return { rating: division, tags: [] };
    }
  };

  if (typeof module !== "undefined") module.exports = NS.platforms.usaco;
})();
