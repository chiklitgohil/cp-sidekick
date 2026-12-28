# Changelog

## 1.5.1 (unreleased)

### Added

- **USACO** (usaco.org) problem pages, in every language USACO offers:
  - Statement, input and output formats, scoring, and every sample with its own explanation, with math kept as LaTeX. The 2011–2015 plain-text problems are split into the same sections.
  - Limits: USACO's defaults (2 s for C/C++, 4 s for Java and Python, 256 MB), or the problem's own "Note: The time limit…" when it has one.
  - Older problems that read and write files keep the file names ("Read the input from the file triangles.in.").
  - **Contest guard:** USACO's rules forbid AI during a contest, so the button only works on problem pages that say "Contest has ended." Anything else keeps it off.
  - The division (Bronze to Platinum) counts as a rating: it goes in your problem log, never in a prompt. The log's Problem cell gets the real problem name, since every USACO page is titled just "USACO".
  - Firefox doesn't grant sites added in an update, so after updating, the toolbar "!" and **Allow** cover usaco.org.

## 1.5.0 (2026-12-28)

Includes the problem log, built as 1.4.0 but not released on its own.

### Added

- **Your own modes and prompts** on the new settings page (⚙ in the popup or the ▾ menu, then Modes & prompts):
  - Switch any mode on or off and reorder them. Up to 9 can be on; the popup tiles and the ▾ menu show only those, in your order. At least one stays on.
  - Edit any built-in prompt, with a live preview of the full prompt. Reset to default brings the built-in back (and its future improvements).
  - Add up to 5 of your own: a name, a short hint, the prompt, what to do with your code (nothing; your latest attempt; your failing code or a paste), and "Lock until I've tried" (the Solution rule). They work in the menu, the popup, Alt+K, the contest guard and the problem log.
- **Socratic** mode: only guiding questions, one at a time. Off by default; switch it on in Modes & prompts.
- **"Allow" for judges the browser hasn't allowed.** Firefox doesn't grant sites added in an update (CSES and CodeChef came in 1.2.0), and Chrome or Edge can be set to "On click", so the button only appeared after clicking the toolbar icon. The toolbar icon now shows a "!", and the popup and settings page offer a one-click Allow.
- **Problem log.** "📋 Log this problem" in the ▾ menu opens a short form above the button:
  - **Filled in for you:** the date, the problem (the page's title, linked to it, in one cell), platform, rating (Codeforces rating, LeetCode difficulty, AtCoder points, CodeChef rating), minutes spent, and help used (for example "Hint ×2, Debug").
  - **You fill in:** status, perceived difficulty, topic (suggested from your earlier entries), review, mistake and key insight.
  - Each save adds a new row, so the same problem can be logged again on another day.
- **Problem log panel** on the settings page:
  - **Copy rows** pastes into Google Sheets or Excel as cells, with the Problem cell still linked. After the first copy it copies only new rows. **Download CSV** gives the whole log.
  - **Your own Google Sheet (optional):** paste the provided script into Extensions → Apps Script, deploy it as a web app, and paste its URL. New rows are added as you log. Columns are matched by name, so your own layout and extra columns are kept. Rows that can't be sent are queued and retried. The browser asks for permission to reach script.google.com only at this step.
  - **Columns:** turn on or off, rename, reorder, edit choices, and add your own (short text, long text, choice, number). "What I learnt", "Complexity" and "Judge tags" are available but off by default.

### Changed

- **New settings page** with a sidebar, one panel at a time: Modes & prompts, AI & sending (the popup's settings plus code language), Problem log (moved here), Site access (each judge, with Allow) and About.
- **One way in: ⚙.** It's in the popup's header and at the foot of the ▾ menu, replacing the separate "Buttons & prompts", "Problem log" and "other settings" links.
- **Popup:** plain headings instead of numbered steps, the shortcut on one line, and a shorter footer. Code language moved to the settings page.
- **▾ menu:** modes are numbered; press 1–9 to pick one. Focus returns to ▾ afterwards.
- **No more "paste your code" message** on the chat page: the empty "My code:" line already says it. The page button only explains a missing attachment when the cause isn't visible (signed out, or attaching turned off).
- Deleting your own mode happens right away, with **Undo**.
- The popup and settings page share one set of colours, spacing and controls (`src/shared/ui.css`), all checked for WCAG AA contrast; reduced-motion is respected.
- Settings saved by 1.0 as "socratic" (which was today's Hint) are read as Hint once, so Socratic doesn't appear for those users by surprise.
- **The ⏱ timer counts time spent, not time since you first opened the problem.** It runs while the problem is open, adds up across visits and days, and doesn't count gaps when the computer slept. Two tabs of one problem don't double-count. Click the pill to pause or resume.
- The Solution lock's minutes now use this time spent.

## 1.3.0 (2026-12-21)

Shaped by feedback from the competitive programming community: CP Sidekick is for practice and upsolving, and it should nudge you to try first.

### Added

- **Hint sees your attempt.** If you've already submitted something on Codeforces, AtCoder or LeetCode, Hint attaches your latest attempt so its nudges aim at where your thinking goes wrong. It's told not to fix your code or point out the exact bug, and the failing test isn't included. With no attempt (or on CSES and CodeChef) Hint works as before, and it never waits for a paste. Uses the "Attach my latest submission" setting.
- **Try first: Solution is locked until you've tried.** In settings, right under the mode tiles ("🔒 Solution unlocks …"), pick the rule:
  - **After a set time:** any number of minutes on the problem (1 to 240, 20 by default).
  - **After my first submission:** checked on Codeforces, AtCoder and LeetCode when you click. CSES and CodeChef can't be checked, so they use the time rule.

  While locked, the button turns dimmed and dashed ("🔒 Solution · 12 min" or "🔒 Solution · submit first"), and Solution in the ▾ menu is dimmed and dashed, with an amber "🔒 12 min" badge. Hint and the other modes are always available.
- **Tidier mode menu:** one line per mode (name and a short hint, such as "Hint · one nudge at a time"), with the full description in the tooltip. It's about half as tall.
- **Timer pill:** a ⏱ pill next to the button shows how long since you first opened the problem. It's remembered per problem, so it keeps counting after a reload. It's styled as a quiet readout rather than a second button, sits left of the button so the button never moves, and hides on very narrow windows.
- **Codeforces virtual contests:** the button switches off during your running virtual participation, detected from your own submissions once you've submitted in it.

### Changed

- **The contest check fails closed.** If CP Sidekick can't check whether a contest is running (for example a network error, or the contest info is missing), the button stays off and shows "Can't check contest status · Retry" instead of allowing it. Applies to Codeforces, AtCoder, LeetCode and CodeChef contest pages.
- **Honest wording:** the README and store listing describe the contest check as a reminder to follow contest rules, not anti-cheat, since it runs in your browser.
- Privacy policy updated: when you first opened each problem is kept on your device for the Solution lock, and Codeforces contest pages check your own submission list (not your code) for virtual contests.

### Developer

- `liveContest` now returns `false`, `"live"`, `"virtual"` or `"unknown"`. Platforms can provide `problemKey(url)`. The lock lives in `src/shared/tryFirst.js`.

## 1.2.0 (2026-12-04)

### Added

- **Your code, attached automatically.** In Debug and Refine, CP Sidekick adds your newest submission for the problem when you're signed in to the judge. Debug takes your newest failing one, and Refine your newest accepted one.
  - **Codeforces:** code, verdict, and the failing test (input, expected output, your output, checker comment).
  - **LeetCode:** code, verdict, and the last test case with expected output and your output.
  - **AtCoder:** code and verdict.
  - Without it (signed out, no submissions, other judges, or the setting off), the "paste your code" flow is unchanged, and the button says why, for example "Opened Claude (sign in to attach your code)" or "(attaching your code is off in settings)".
- **Code language** setting: the AI writes code in your language (C++, Python, Java, C, C#, JavaScript, Go, Rust, Kotlin), and LeetCode starter code matches it.
- **Keyboard shortcut:** Alt+K (Mac: Control+Shift+K) does the same as clicking the button. Settings show whether it's actually set (browsers skip a clashing shortcut, and often skip new ones on update), with a button that opens the browser's shortcut page.
- **CSES** and **CodeChef** support, including CodeChef's live-contest guard. CodeChef editorials, tags and ratings are never included.
- **"Rate CP Sidekick"** link in settings on Firefox and Edge.

### Changed

- **Redesigned settings popup.** It follows three steps, all fitting on screen without scrolling:
  1. How should it help? (6 mode tiles, ordered from fewer spoilers to the full answer, with the selected mode explained below)
  2. Which AI? (4 choices in one row)
  3. Options (switches for auto-send and attaching code, the code language, and the shortcut)

  The live button preview sits in the top bar. Subtle 4px corners throughout, a teal-tinted palette in place of the navy dark mode (all text at least 4.5:1 contrast, controls at least 3:1, checked by tests), and a thin themed scrollbar.
- **Switch modes right on the problem page.** The page button is now a split button, `[ Hint · Claude | ▾ ]`. A click still asks in one go. The **▾** opens a menu of the six modes, each with its one-line description. Picking one asks immediately in that mode and keeps it as your default. The menu also links to the full settings, works with the keyboard (arrows, Enter, Escape), and follows the page's light or dark theme.
- The page button, its menu and the notes on AI sites share the same 4px corners.
- Debug and Refine with attached code follow the auto-send setting, since the prompt is complete. Without code they still always wait for your paste.
- Settings: new rows for "Attach my latest submission" (shown for Debug and Refine) and "Code language", plus the shortcut hint.
- README and STORE.md: install links for Firefox Add-ons and Edge Add-ons.

### Developer

- Platforms can implement `latestSubmission(doc, url, { want })`. Shared helpers are in `src/platforms/submissions.js`.
- Requests to the judge sites use the page's own fetch on Firefox (`content.fetch`), so the user's sign-in applies.
- 94 tests, including submission parsing for each judge, prompt caps, code language, shortcut routing, and CSES/CodeChef extraction.

## 1.1.0 (2026-11-20)

Released on Firefox Add-ons and Edge Add-ons.

### Added

- **Understand** mode: the statement and samples explained, with no solution ideas.
- **Refine** mode: paste working code and get a better algorithm if one exists, cleaner structure and names, and CP best practices, with the reasoning for each change.
- **Google AI Mode** as a fourth AI assistant. The prompt goes in the search URL, so no new permissions are needed. Long statements are shortened for the URL, and the clipboard keeps the full prompt.
- **Mode explainers:** every help mode has a one-line description in settings and on the welcome page.
- **Designed logo:** a rubber duck with a sparkle eye, on teal.

### Changed

- **New look: Teal Coach + rubber duck.** Teal brand colors and a refreshed settings page. See [docs/BRAND.md](docs/BRAND.md).
- **The page button is always visible.** It has a border and a subtle shadow, and it detects the site's light or dark theme (including LeetCode dark mode and Dark Reader) and switches style live. It's text-only and passes WCAG AA contrast in every state.
- **Shorter button text:** "Hint · Claude", "Debug · ChatGPT", and so on.
- **Help modes reworked:** Understand, Hint, Intuition, Debug, Refine, Solution. Hint now includes Socratic-style guiding questions, and Review is renamed **Debug**. Saved Socratic and Review settings move over automatically.
- **Debug and Refine wait for your code:** the prompt ends with "My code:" and the cursor waits there. They are never auto-sent, even with auto-send on.

### Removed

- The separate **Socratic** mode (merged into Hint).

### Developer

- `npm run icons` no longer overwrites the designed logo unless run with `--force`.
- `npm run check` also enforces the 132-character limit on the store description.
- New tests: page-theme detection, button contrast, the compact Google prompt, mode migration, and the Debug/Refine paste flow (67 tests in total).

## 1.0.0 (2026-11-20)

Not published; superseded by 1.1.0.

- **One click:** the problem goes straight into ChatGPT, Claude or Gemini in the next tab, with no dialog.
- **Judges:** Codeforces, AtCoder and LeetCode (including LeetCode's in-app navigation).
- **Settings page:** AI assistant, help mode (Hints only, Socratic, Explain the intuition, Review my code, Full solution), and auto-send (off by default).
- **Button text** follows your settings, for example "Get a hint from Claude" or "Review my code with ChatGPT".
- **Fallback chain on the AI site:** fill and send, then "press Enter", then paste from the clipboard, plus a **Copy prompt** button.
- **Clean extraction:** LaTeX from MathJax (Codeforces) and KaTeX (AtCoder), line-by-line samples, image links, interactive-problem note, LeetCode starter code for your editor's language. Tags and ratings are never included.
- **Live-contest guard** on all three judges.
- Welcome page on install, "Report a problem" link, icons, Firefox build, store packaging.
- Fewer permissions: `storage` and `clipboardWrite` only, plus the judge sites.

## 0.1.0

- Codeforces-only prompt builder with a dialog and copy-to-clipboard.
