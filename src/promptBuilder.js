// Builds the prompt sent to the AI chat, and the button text for each help mode.
// Plain text on purpose: rich chat inputs (ProseMirror, Quill) turn markdown such as
// "# " or triple backticks into formatting while text is inserted.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  // Built-in modes, ordered roughly by how much they give away.
  // needsCode: the prompt ends with "My code:" and is never auto-sent, so the user
  // can paste their code at the end of the same message first.
  // usesAttempt: attaches the user's latest submission when there is one, as context,
  // but never waits for a paste (Hint stays one click).
  // want: which submission to attach ("latest", "failing", "accepted").
  // locked: stays locked until you've tried (the Solution rule).
  // off: switched off until the user turns it on (settings page).
  // Users can switch modes on and off, reorder them, edit their instruction, and add
  // their own (modes.js); setActiveModes() installs that.
  const MODES = {
    understand: {
      label: "Understand",
      short: "Understand",
      hint: "just the problem",
      description: "Explains the statement and samples. No solution ideas.",
      instruction:
        "Help me understand the problem only. Restate it in simple terms, explain the input and output format, and walk through the examples step by step. Do not hint at the solution, the approach, or the algorithm."
    },
    hints: {
      label: "Hint",
      short: "Hint",
      hint: "one nudge at a time",
      description: "Small nudges or guiding questions, one at a time. No spoilers.",
      instruction:
        "Give me hints only, one at a time, starting with the smallest useful nudge. A hint can be a guiding question. Do not reveal the full solution or write code unless I explicitly ask. After each hint, wait for my reply.",
      usesAttempt: true,
      want: "latest",
      attemptInstruction:
        "My current attempt is at the end. Use it to aim your hints at where my thinking goes wrong, but do not fix my code, point out the exact bug, or rewrite it."
    },
    socratic: {
      label: "Socratic",
      short: "Socratic",
      hint: "only questions, you find it",
      description: "Only guiding questions, one at a time, so you find the idea yourself.",
      instruction:
        "Act as a Socratic tutor. Don't give me hints, observations or solutions. Ask me one question at a time that leads me toward the key idea, starting from what I already understand, and wait for my answer before asking the next. If I'm stuck, ask a simpler question instead of telling me. When I'm wrong, ask a question that exposes the problem rather than correcting me.",
      off: true
    },
    intuition: {
      label: "Intuition",
      short: "Intuition",
      hint: "the key idea, no code",
      description: "The key observations behind the solution, without code.",
      instruction:
        "Explain the key observations and how one would discover the solution. Keep intuition separate from implementation details. No full code unless I ask."
    },
    debug: {
      label: "Debug",
      short: "Debug",
      hint: "find the bug in your code",
      needsCode: true,
      writesCode: true,
      want: "failing",
      description: "Finds the bug in your failing code, and a test that breaks it.",
      instruction:
        "My solution gets Wrong Answer, Time Limit Exceeded or a runtime error. My code is at the end of this message. Find the bug: point to the exact lines, explain why they fail, and give a small test case that breaks them. Then list edge cases I should test. Don't rewrite the whole solution unless I ask. If my code is missing, ask me to paste it."
    },
    refine: {
      label: "Refine",
      short: "Refine",
      hint: "improve working code",
      needsCode: true,
      writesCode: true,
      want: "accepted",
      description: "Improves working code: better idea, cleaner code, and why.",
      instruction:
        "My solution works. My code is at the end of this message. Help me refine it: (1) a better algorithm or complexity if one exists, (2) cleaner structure and clearer names, (3) competitive programming best practices such as fast I/O, overflow safety and avoiding needless copies. For every suggestion, explain why it is better than what I did. Then show the refined version. If my code is missing, ask me to paste it."
    },
    solution: {
      label: "Solution",
      short: "Solution",
      hint: "the full answer",
      writesCode: true,
      locked: true,
      description: "Full approach, proof and code, for after you've tried.",
      instruction:
        "I have already attempted this problem. Explain the optimal approach: main idea, proof sketch, time and memory complexity, edge cases, and a clean reference implementation."
    }
  };

  // Modes from earlier versions, mapped so saved settings keep working. (1.0's
  // "socratic" was today's Hint; settings.js migrates that once, since Socratic is
  // now a mode of its own.)
  const LEGACY_MODES = { review: "debug" };

  const DEFAULT_MODE = "hints";
  const clean = (value) => (value || "").trim();

  // The modes in use: built-ins plus the user's own, with their edits. Every known mode
  // is in ACTIVE (so a saved choice still resolves); ENABLED is the ordered list shown.
  let ACTIVE = MODES;
  let ENABLED = Object.keys(MODES).filter((id) => !MODES[id].off);
  const setActiveModes = (modes, enabledIds) => {
    ACTIVE = modes && Object.keys(modes).length ? modes : MODES;
    const enabled = (enabledIds || []).filter((id) => ACTIVE[id]);
    ENABLED = enabled.length ? enabled : Object.keys(ACTIVE).filter((id) => !ACTIVE[id].off);
    NS.promptModes = ACTIVE;
  };
  const enabledModes = () => ENABLED.slice();
  // A mode that's switched on: the saved one if it still is, else the first one on.
  const pickEnabled = (mode) => {
    const id = resolveMode(mode);
    return ENABLED.includes(id) ? id : ENABLED[0] || DEFAULT_MODE;
  };

  const resolveMode = (mode) => (ACTIVE[mode] ? mode : ACTIVE[LEGACY_MODES[mode]] ? LEGACY_MODES[mode] : ACTIVE[DEFAULT_MODE] ? DEFAULT_MODE : Object.keys(ACTIVE)[0]);
  const modeFor = (mode) => ACTIVE[resolveMode(mode)];
  // Short on purpose: "Hint · Claude". Sits in the corner of the problem page.
  const buttonLabel = (mode, aiLabel) => `${modeFor(mode).short} · ${aiLabel}`;
  const needsCode = (mode) => Boolean(modeFor(mode).needsCode);
  // Modes that attach the user's latest submission when they can (Hint, Debug, Refine).
  const usesCode = (mode) => Boolean(modeFor(mode).needsCode || modeFor(mode).usesAttempt);

  const section = (title, body) => (clean(body) ? `${title}:\n${clean(body)}` : "");

  const formatLimits = (limits = {}) => {
    const parts = [];
    if (limits.time) parts.push(`time limit ${limits.time}`);
    if (limits.memory) parts.push(`memory limit ${limits.memory}`);
    const io = [limits.input, limits.output].filter((v) => v && !/standard/i.test(v));
    if (io.length) parts.push(`files: ${io.join(" / ")}`);
    return parts.join(", ");
  };

  const formatExamples = (examples = []) =>
    examples
      .map((example) =>
        [
          `Example ${example.index} input:`,
          clean(example.input) || "(empty)",
          `Example ${example.index} output:`,
          clean(example.output) || "(empty)",
          ...(clean(example.explanation) ? [`Example ${example.index} explanation:`, clean(example.explanation)] : [])
        ].join("\n")
      )
      .join("\n\n");

  const TRUNCATION_NOTE = "...(truncated; the full statement is at the URL above)";
  const COMPACT_EXAMPLES = 2;

  // Attached submission limits (characters).
  const CODE_CAP = 20000;
  const COMPACT_CODE_CAP = 2500;
  const TEST_CAP = 2000;

  const cap = (text, limit) => {
    const value = clean(text);
    return value.length > limit ? `${value.slice(0, limit)}\n...(truncated)` : value;
  };

  // The user's own submission, attached by Hint (as context), Debug and Refine.
  // { lang, verdict, code, failingTest?: { index, input, expected, output, checker } }
  const formatSubmission = (submission, slim) => {
    const label = [submission.lang, submission.verdict].filter(Boolean).join(", ");
    const lines = [`My code${label ? ` (${label})` : ""}:`, cap(submission.code, slim ? COMPACT_CODE_CAP : CODE_CAP)];
    const test = slim ? null : submission.failingTest;
    if (test) {
      const which = test.index ? ` ${test.index}` : "";
      if (clean(test.input)) lines.push("", `Failing test${which} input:`, cap(test.input, TEST_CAP));
      if (clean(test.expected)) lines.push("", "Expected output:", cap(test.expected, TEST_CAP));
      if (clean(test.output)) lines.push("", "My output:", cap(test.output, TEST_CAP));
      if (clean(test.checker)) lines.push("", "Checker comment:", cap(test.checker, 500));
    }
    return lines.join("\n");
  };

  // compact: for URL hand-off (Google AI Mode), where the prompt travels in the URL.
  // Keeps the first examples, drops extras, and fits the statement into maxChars.
  // submission: the user's code for Debug / Refine (otherwise the prompt ends with "My code:").
  // codeLanguage: preferred language for modes that write code ("" = no preference).
  const buildPrompt = ({
    problem,
    mode = DEFAULT_MODE,
    compact = false,
    maxChars = Infinity,
    submission = null,
    codeLanguage = "",
    slim = false
  }) => {
    if (compact) {
      const slimProblem = {
        ...problem,
        images: [],
        starterCode: null,
        examples: (problem.examples || []).slice(0, COMPACT_EXAMPLES).map((e) => ({ ...e, explanation: "" }))
      };
      const again = () => buildPrompt({ problem: slimProblem, mode, submission, codeLanguage, slim: true });
      let prompt = again();
      const overflow = prompt.length - maxChars;
      if (overflow > 0 && slimProblem.statement) {
        const keep = Math.max(0, slimProblem.statement.length - overflow - TRUNCATION_NOTE.length - 1);
        slimProblem.statement = `${slimProblem.statement.slice(0, keep).trimEnd()}\n${TRUNCATION_NOTE}`;
        prompt = again();
      }
      return prompt.length > maxChars ? prompt.slice(0, maxChars) : prompt;
    }

    const modeConfig = modeFor(mode);
    const usesCodeHere = Boolean(modeConfig.needsCode || modeConfig.usesAttempt);
    // Hint gets the attempt without the failing test, so it stays a nudge, not a debug.
    // A mode that never sees your code: whatever its prompt, nothing is attached.
    const attached =
      usesCodeHere && clean(submission?.code)
        ? modeConfig.needsCode
          ? submission
          : { ...submission, failingTest: null }
        : null;
    // The attached code's own language wins over the preference.
    const languageLine =
      modeConfig.writesCode && codeLanguage && !attached ? `When you write code, use ${codeLanguage}.` : "";
    const limits = formatLimits(problem.limits);
    const extra = (problem.extraSections || []).map((s) => section(s.title, s.text));

    const remarks = [];
    if (problem.interactive) remarks.push("This is an interactive problem.");
    if (problem.language && problem.language !== "en") {
      remarks.push("The statement is only available in Japanese; please read it as such and answer in English.");
    }
    if (problem.images?.length) {
      remarks.push(
        `The statement contains ${problem.images.length} image(s) I could not include; they are marked as [image: URL].`
      );
    }

    const heading = [
      `Problem: ${clean(problem.title)} (${problem.platform || "Online judge"}`,
      problem.difficulty ? `, ${problem.difficulty}` : "",
      ")"
    ].join("");

    // Code modes: the user's own code replaces the starter code.
    const starter =
      problem.starterCode?.code && !modeConfig.needsCode && !attached
        ? section(`Starter code (${problem.starterCode.lang})`, problem.starterCode.code)
        : "";

    const prompt = [
      `I'm practicing competitive programming. ${modeConfig.instruction}${
        attached && modeConfig.attemptInstruction ? ` ${modeConfig.attemptInstruction}` : ""
      }`,
      languageLine,
      "Math is written in LaTeX.",
      remarks.join(" "),
      "",
      heading,
      clean(problem.url),
      limits ? `Limits: ${limits}` : "",
      "",
      section("Statement", problem.statement),
      "",
      section("Constraints", problem.constraints),
      "",
      section("Input", problem.input),
      "",
      section("Output", problem.output),
      ...extra.flatMap((s) => ["", s]),
      "",
      section("Examples", formatExamples(problem.examples)),
      "",
      section("Note", problem.notes),
      "",
      starter
    ]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    // Hint: the attempt is context only; without one the prompt is complete as is.
    if (!modeConfig.needsCode) return attached ? `${prompt}\n\n${formatSubmission(attached, slim)}` : prompt;
    // With an attached submission the prompt is complete; otherwise it ends where
    // the user pastes their code, and the cursor is left right there.
    return attached ? `${prompt}\n\n${formatSubmission(attached, slim)}` : `${prompt}\n\nMy code:\n`;
  };

  NS.promptModes = MODES;
  NS.DEFAULT_MODE = DEFAULT_MODE;
  NS.resolveMode = resolveMode;
  NS.buildPrompt = buildPrompt;
  NS.buttonLabel = buttonLabel;
  NS.needsCode = needsCode;
  NS.usesCode = usesCode;
  NS.BUILT_IN_MODES = MODES;
  NS.setActiveModes = setActiveModes;
  NS.enabledModes = enabledModes;
  NS.pickEnabled = pickEnabled;
  NS.modeFor = modeFor;

  if (typeof module !== "undefined") {
    module.exports = { buildPrompt, buttonLabel, needsCode, usesCode, resolveMode, setActiveModes, enabledModes, pickEnabled, modeFor, MODES, LEGACY_MODES, DEFAULT_MODE };
  }
})();
