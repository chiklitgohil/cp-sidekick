# Manual test checklist

Automated tests (`npm test`) cover extraction, prompts, settings, the background script and the AI-site fallback chain against saved copies of each site's markup. This checklist covers what only a real browser can: the live sites, sign-ins, and the stores' builds.

## Which browsers

| Browser | Why | Depth |
|---|---|---|
| **Chrome** | Main store; also covers Brave, Opera, Vivaldi and Arc, which install from the Chrome Web Store | Full pass |
| **Firefox** | Separate build and store (AMO) | Full pass |
| **Edge** | Separate store, but same package as Chrome | Smoke test |
| Safari | Not supported (needs Xcode conversion and a paid Apple developer account) | Not tested |

Testing Brave, Opera and others is optional. If Chrome passes, they work.

## Setup

- **Chrome / Edge:** `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked**, and select the repo folder. After code changes, click the extension's reload icon and **refresh the problem tabs**.
- **Firefox:** `npm run build:firefox`, then `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, and select `dist/firefox/manifest.json`. If prompted, allow site access in the add-on's Permissions tab.
- Sign in to ChatGPT, Claude and Gemini in that browser.

Test problems:
- Codeforces: <https://codeforces.com/problemset/problem/2000/D>
- AtCoder: <https://atcoder.jp/contests/abc300/tasks/abc300_b>
- LeetCode: <https://leetcode.com/problems/median-of-two-sorted-arrays/description/>

## 1. First run (each browser)

- [ ] Installing opens a welcome tab with settings.
- [ ] The toolbar icon shows the teal duck, and its popup shows the settings.
- [ ] The welcome tab and popup show a one-line explainer under every help mode.
- [ ] Defaults: ChatGPT, Hint, auto-send **off**. The preview reads "Hint · ChatGPT".
- [ ] The popup looks right in both OS light and dark mode.
- [ ] Upgrading from 1.0 with Socratic or Review saved: settings show Hint or Debug instead.

## 1b. Settings layout (Chrome, Firefox, Edge)

- [ ] The popup fits without scrolling: steps 1 (mode tiles), 2 (AI), 3 (options), and the footer.
- [ ] Slightly rounded (4px) corners inside the popup; no thick scrollbar.
- [ ] The top-right preview matches your choices ("Hint · Claude") and updates instantly.
- [ ] OS dark mode: teal-tinted dark background (not navy), all text easy to read.
- [ ] "Attach my latest submission" is dimmed except in Debug and Refine; "Send automatically" is dimmed for Google, and for Debug/Refine with attaching off.

## 1c. Mode menu on the page button (Chrome, Firefox)

- [ ] The page button shows `[ Hint · Claude | ▾ ]`. A click on the left part asks as before.
- [ ] Click ▾: a menu opens upward with Understand, Hint, Intuition, Debug, Refine, Solution, each with its description, and the current one marked with a check and a teal bar.
- [ ] Pick another mode: the chat opens immediately in that mode, and the button (and the toolbar popup) now show it as the default.
- [ ] Keyboard: Tab to ▾, then press ↑ or ↓ to open, arrows to move, Enter to pick, Escape to close (focus returns to ▾).
- [ ] Click outside the menu: it closes. "AI, auto-send and other settings…" opens the settings in a new tab.
- [ ] On a dark page (LeetCode dark mode) the menu is dark too. During a live contest the ▾ is disabled.

## 2. Settings and button text (Chrome, Firefox)

With a problem tab open next to the popup:
- [ ] Each of the 6 modes changes both the preview and the page button **without refreshing**: "Understand · …", "Hint · …", "Intuition · …", "Debug · …", "Refine · …", "Solution · …".
- [ ] Changing the AI changes the name in the button. With Google AI Mode it reads "… · Google", and the auto-send toggle is greyed out with "Google AI Mode always runs right away".
- [ ] With Debug or Refine selected, the auto-send toggle is greyed out with "… never sends: it waits for you to paste your code".
- [ ] Settings survive a browser restart.

## 2a. Debug and Refine (Chrome, each fill-type AI)

**With your code attached** (signed in to the judge, with at least one submission for the problem):
- [ ] Codeforces, Debug: the button briefly shows "Getting your code…", then "Opened … with your code". The prompt ends with `My code (<language>, Wrong answer on test N):`, your code, then the failing test's input, expected output, your output and the checker comment.
- [ ] Codeforces, Refine: your newest **accepted** code is attached, with no failing test.
- [ ] AtCoder, Debug: your newest failing code is attached with its verdict (no test data; AtCoder doesn't show it).
- [ ] LeetCode, Debug: your newest failing submission is attached with the last test case, expected output and your output.
- [ ] With code attached, auto-send **on** sends it; **off** leaves it filled.
- [ ] When the code can't be attached, the button says why after opening the chat: "(sign in to attach your code)", "(no submissions yet, so paste your code)", or "(attaching your code is off in settings)" when the setting is unticked.

**Without code** (signed out, no submissions yet, CSES or CodeChef, or "Attach my latest submission" off):
- [ ] Debug, with auto-send **on**: the chat box fills and ends with `My code:`, the cursor sits right after it, a note says to paste your code, and **nothing is sent**. Paste code and press Enter: the AI answers with the bug, a breaking test and edge cases.
- [ ] Refine: same flow. The answer covers a better approach (if any), cleaner names and structure, and best practices, each with a "why".
- [ ] LeetCode: no "Starter code" in Debug or Refine prompts.

## 2c. Code language and shortcut (Chrome, Firefox)

- [ ] Set Code language to Python: a Solution prompt includes "When you write code, use Python." On LeetCode, the starter code is Python even if the editor shows C++.
- [ ] Code language "No preference": no language line, and LeetCode starter code follows the editor.
- [ ] Settings: the "Keyboard shortcut" row shows the real binding (Alt+K, or Ctrl+Shift+K on Mac). If it says "Not set", click **Set a shortcut**: the browser's shortcut page opens, and you can assign one there. (Expected after reloading an unpacked build or updating: browsers often only apply suggested shortcuts on a fresh install.)
- [ ] Press the shortcut on a problem page: same as clicking the button. On a non-problem page, nothing happens.
- [ ] The hint at the top of settings shows "(or press …)" when a shortcut is set, and on Firefox and Edge there's a "Rate CP Sidekick" link to the right store.

## 2b. Button visibility (Chrome)

- [ ] Codeforces (light): a teal text-only button with white text, a thin border and a soft shadow.
- [ ] The button text is short (for example "Hint · Claude") and never wraps on a laptop-size window.
- [ ] LeetCode: switch the site between light and dark (avatar menu, then Appearance). Within about a second the button flips to light teal with dark text and back, with no refresh.
- [ ] With the Dark Reader extension on Codeforces, the button switches to the dark-page style.
- [ ] The button never covers the problem text in a way that blocks reading (bottom-right corner, no animation).

## 3. Judge × AI matrix, auto-send off

For each cell: click the button, then check that a new tab opens **right next to** the problem and the chat box contains the prompt (title, statement, samples, LaTeX like `$2 \cdot 10^5$`). Nothing is sent.

For **Google AI Mode** the search runs right away: check that AI Mode answers with the problem, and that the query isn't cut off mid-sentence. Long problems end with "…(truncated…)".

| | ChatGPT | Claude | Gemini | Google AI Mode |
|---|---|---|---|---|
| **Chrome** Codeforces | [ ] | [ ] | [ ] | [ ] |
| **Chrome** AtCoder | [ ] | [ ] | [ ] | [ ] |
| **Chrome** LeetCode | [ ] | [ ] | [ ] | [ ] |
| **Chrome** CSES | [ ] | [ ] | [ ] | [ ] |
| **Chrome** CodeChef | [ ] | [ ] | [ ] | [ ] |
| **Chrome** USACO | [ ] | [ ] | [ ] | [ ] |
| **Firefox** Codeforces | [ ] | [ ] | [ ] | [ ] |
| **Firefox** AtCoder | [ ] | [ ] | [ ] | [ ] |
| **Firefox** LeetCode | [ ] | [ ] | [ ] | [ ] |
| **Edge** Codeforces | [ ] | [ ] | [ ] | [ ] |

Also check, in any one cell per judge:
- [ ] Codeforces: samples are one value per line, and there's no "Copy" text.
- [ ] AtCoder: English statement, a "Constraints" section, and sample explanations.
- [ ] LeetCode: "(LeetCode, Hard)" in the heading, plus "Starter code (…)" matching the language selected in the editor.

## 4. Auto-send on (Chrome, Firefox)

Turn on **Send automatically**. Each check sends one real message.
- [ ] ChatGPT: the prompt is sent once, not twice.
- [ ] Claude: sent once.
- [ ] Gemini: sent once.

## 5. Fallbacks (Chrome)

- [ ] **Signed out:** sign out of Claude, then click the button. A note offers **Copy prompt**. Sign in within 5 minutes and the prompt fills in by itself.
- [ ] **Clipboard always has the prompt** after a click: paste into any text field. This is the last-resort fallback.
- The "couldn't fill the chat box" and "press Enter to send" paths can't be forced from DevTools, because the extension runs in an isolated script world. They're covered by `tests/providerContent.test.js`. If you ever see either note in real use, the AI site has changed: update its selectors in `src/shared/providers.js`.

## 6. Pages and edge cases (Chrome)

- [ ] CSES (<https://cses.fi/problemset/task/1068>): the prompt has the limits, Input, Output, Constraints and the example with its explanation, and math as LaTeX.
- [ ] CodeChef (<https://www.codechef.com/problems/FLOW001>): the prompt has the statement, formats, constraints and samples with explanations. **No editorial text, tags or difficulty rating.**
- [ ] CodeChef: moving between problems inside the app keeps the button on the current problem; the practice list shows no button.
- [ ] USACO (<https://usaco.org/index.php?page=viewproblem2&cpid=1428>): the title has no division, the limits come from the problem's note (3s, 512MB), there are 5 samples each with its explanation, the Scoring section is there, and math is LaTeX.
- [ ] USACO file I/O (<https://usaco.org/index.php?page=viewproblem2&cpid=1011>): Input says "Read the input from the file triangles.in." and Output "…triangles.out".
- [ ] USACO 2011 format (<https://usaco.org/index.php?page=viewproblem2&cpid=87>): statement, input/output formats and the sample are separate, with pageant.in/.out kept.
- [ ] USACO from Firefox after updating from 1.5.0: the toolbar "!" and Allow appear (usaco.org is a new site), and after Allow plus a reload the button shows.
- [ ] USACO problem log: the Problem cell is "Name · USACO <contest>, <division>" (not just "USACO"), and Rating is the division.

- [ ] LeetCode: navigate between problems without reloading (Next/Previous). The button stays, and the prompt is for the **current** problem.
- [ ] LeetCode: the problem list (`/problemset/`) and other non-problem pages show **no** button.
- [ ] LeetCode Premium problem (signed out of Premium): the button shows "This is a LeetCode Premium problem…".
- [ ] Codeforces interactive problem (for example <https://codeforces.com/problemset/problem/1807/E>): the prompt says "This is an interactive problem."
- [ ] Codeforces PDF-only gym problem: the button shows "No problem statement found…".
- [ ] AtCoder old Japanese-only task (for example <https://atcoder.jp/contests/abc001/tasks/abc001_1>): the prompt includes the Japanese statement and the "only available in Japanese" note.
- [ ] **Live contest:** during a real contest on any judge, the button shows "AI off: contest is live" and is disabled. (Hard to schedule, so check it when a round happens. Automated tests cover the logic.)
- [ ] Reload the extension while a problem tab is open, then click without refreshing. The button says "CP Sidekick was updated. Refresh this page." After refreshing, it works.

## 7. Store packages

- [ ] `npm run package` passes, and both zips are created in `dist/`.
- [ ] Chrome: drag `dist/cp-sidekick-chrome-<version>.zip` unpacked into a fresh profile (unzip, then Load unpacked) and repeat section 1 plus one matrix cell.
- [ ] Firefox: load `dist/firefox/manifest.json`. At install it lists "website content" data collection.
