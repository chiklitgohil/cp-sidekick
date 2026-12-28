<div align="center">

<img src="icons/icon-128.png" width="96" alt="CP Sidekick duck logo">

# CP Sidekick

**Your rubber duck for competitive programming. Now it talks back.**

One click on a problem page opens ChatGPT, Claude, Gemini or Google AI Mode with a learning-first prompt already filled in.

[![Firefox Add-ons](https://img.shields.io/amo/v/cp-sidekick?label=Firefox&logo=firefoxbrowser&color=0F766E)](https://addons.mozilla.org/en-US/firefox/addon/cp-sidekick/)
[![Edge Add-ons](https://img.shields.io/badge/Edge-Add--ons-0F766E?logo=microsoftedge)](https://microsoftedge.microsoft.com/addons/detail/cp-sidekick/ejicalcnpbjmmajghkgaegfdjcdclfhg)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0F766E)](LICENSE)

<img src="docs/images/demo.gif" width="800" alt="Clicking the Hint button on a Codeforces problem opens ChatGPT with the prompt filled in">

</div>

## What it does

- **One button on every problem page** of **Codeforces**, **AtCoder**, **LeetCode**, **CSES**, **CodeChef** and **USACO**.
- **Six ways to help**, from "give away nothing" to "full solution": Understand, Hint, Intuition, Debug, Refine, Solution.
- **Your AI opens next to the problem** with the statement, samples, limits and (for Hint, Debug and Refine) your latest submission already in the prompt.
- **A practice log**: "📋 Log this problem" saves a row (date, the problem linked by its page title, rating, time spent, help used, and your status, mistake and key insight) to copy into Sheets or Excel, or straight into your own Google Sheet.

It is not an AI solver. Like rubber-duck debugging, the point is that *you* find the answer. Tags, ratings and editorials are never sent, **Solution stays locked until you've tried** (after a time you choose, 20 minutes by default, or after your first submission), and the button switches off on live contest problems. A small ⏱ timer next to the button shows the time you've spent on the problem (click it to pause).

## Install

| Browser | Link |
|---|---|
| **Firefox** | [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/cp-sidekick/) |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/cp-sidekick/ejicalcnpbjmmajghkgaegfdjcdclfhg) |
| **Chrome**, Brave, Opera | Not on the Chrome Web Store yet. [Load it from source](CONTRIBUTING.md#load-it-in-your-browser) for now. |

## Screenshots

**Popup:** pick how it helps and which AI. The **⚙** opens all settings.

<img src="docs/images/settings-popup.png" width="800" alt="Toolbar popup: mode tiles, AI choice, sending options and the settings gear">

**Mode menu:** the **▾** on the page button switches mode right on the problem page (or press 1–9). The footer logs the problem or opens all settings.

<img src="docs/images/mode-menu.png" width="800" alt="The ▾ menu on an AtCoder problem: numbered modes, a locked Solution, Log this problem and the settings gear">

## Launch film

<p align="center"><a href="https://youtu.be/SJK0ojn29ig"><img src="docs/images/launch-film.jpg" width="640" alt="Watch the CP Sidekick launch film on YouTube"></a></p>

<p align="center">▶ <b><a href="https://youtu.be/SJK0ojn29ig">Watch the 50-second launch film on YouTube</a></b></p>

## How it works

1. Open a problem.
2. Click the button in the bottom-right corner. It shows the mode and the AI, for example **Hint · Claude**.
3. Your AI opens in the next tab with the prompt filled in. Press Enter, or turn on auto-send in settings.

Shortcut: <kbd>Alt</kbd>+<kbd>K</kbd> (Mac: <kbd>Control</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd>). Quick settings live in the toolbar icon's popup; its **⚙** (also at the foot of the ▾ menu) opens all settings. In the ▾ menu, keys **1–9** pick a mode.

| Mode | What the AI does |
|---|---|
| **Understand** | Restates the problem simply and walks through the samples. No solution ideas. |
| **Socratic** (off by default) | Only guiding questions, one at a time, so you reach the idea yourself. Switch it on in Modes & prompts. |
| **Hint** (default) | Small nudges or guiding questions, one at a time, and waits for your reply. If you've already submitted something, your latest attempt is attached so the hints aim at where you're stuck, without fixing it for you. |
| **Intuition** | The key observations and how to discover the approach, without code. |
| **Debug** | For code that fails (WA, TLE, RE): points to the bug, gives a breaking test, lists edge cases. |
| **Refine** | For code that works: a better algorithm if one exists, cleaner code, and *why* each change is better. |
| **Solution** | The full approach, proof sketch, complexity and reference code. Locked until you've tried: after a set number of minutes on the problem (20 by default), or after your first submission. You choose the rule and the minutes in settings. |

**Hint, Debug and Refine attach your code** on Codeforces, AtCoder and LeetCode when you're signed in: your latest attempt (Hint), your newest failing submission (Debug) or your newest accepted one (Refine), plus the failing test on Codeforces and LeetCode for Debug and Refine. Elsewhere, Debug and Refine end with `My code:` so you can paste it; Hint just goes without code.

## Privacy

- No backend, no account, no API keys, no analytics.
- Problem text goes only to the AI site you choose, in a tab you can see.
- Your own latest submission is read only on your click in Hint, Debug or Refine (you can turn that off), or to unlock Solution if you chose "on first submit".
- On Codeforces contest pages, your own submission list (not your code) is checked to notice a running virtual contest.
- Time spent on each problem, and the problems you log, are kept on your device. Your log goes to a Google Sheet only if you connect your own, through a script that runs in your Google account.
- On AI sites the extension does nothing unless that tab was opened by your click. It never reads your conversations.

Full policy: [PRIVACY.md](PRIVACY.md).

## Live contests

CP Sidekick is meant for practice and upsolving. While a contest is running, the button is off on that contest's problems on Codeforces, AtCoder, LeetCode, CodeChef and USACO, and on Codeforces also during your own virtual contest. If it can't check, it stays off until you retry.

**This is a reminder, not anti-cheat.** It runs in your browser, so anyone determined can get around it, just as anyone can copy a problem into a chat by hand. Please follow the rules of every contest, platform and school you take part in.

## Your own modes and prompts

Click **⚙** in the popup (or the ▾ menu), then **Modes & prompts**.

- **Switch modes on or off** and put them in order. Up to 9 can be on at once; the popup and the ▾ menu show only those.
- **Edit any built-in prompt.** You change what it asks; the problem, samples and limits are still added. A preview shows the full prompt, and **Reset to default** brings back the built-in (which then keeps getting improvements).
- **Add up to 5 of your own**: a name (shown on the button), a short hint for the menu, the prompt, and:
  - **Your code:** don't include it, attach your latest attempt if there is one (like Hint), or attach your failing code / wait for a paste (like Debug).
  - **Lock until I've tried:** uses the same rule as Solution.

Your own modes work everywhere the built-ins do: the ▾ menu, the popup, Alt+K, the contest guard and the problem log's "Help used".

<img src="docs/images/settings-page.png" width="800" alt="Settings page, Modes & prompts: modes with on/off switches and order buttons, and the editor for a mode of your own">

## Problem log

Pick **📋 Log this problem** in the ▾ menu on a problem page. A short form opens with the date, the problem (its page title, linked), platform, rating, minutes spent and help used already filled in. You add the status, difficulty, topic, mistake and key insight, then Save.

- **Copy rows / CSV:** open **📋 Problem log** from the settings popup. Copy rows pastes into Google Sheets or Excel as cells, with the problem still linked. No setup needed.
- **Your Google Sheet (optional):** the same page walks you through pasting a small script into your sheet (Extensions → Apps Script) and deploying it. New rows are then added as you log. Columns are matched by name, so you can keep your own layout. CP Sidekick doesn't sign in to Google; the script runs in your account and only adds rows.
- **Your columns:** turn columns on or off, rename them, reorder them, and add your own (text, long text, choice or number).
- **Time spent** counts while the problem is open, adds up across visits and days, and pauses when you click the ⏱ pill.

Ratings and tags go into your log only. They are never put into an AI prompt.

## More details

<details>
<summary><b>All settings</b></summary>

| Setting | Options |
|---|---|
| How should it help? | The six modes above |
| AI assistant | ChatGPT, Claude, Gemini, Google AI Mode |
| Attach my latest submission | On by default. Hint, Debug and Refine add your newest code for the problem (Hint only when you have one). |
| Code language (settings page, "More") | No preference (default), C++, Python, Java, C, C#, JavaScript, Go, Rust, Kotlin. The AI writes code in it, and LeetCode starter code matches it. |
| Send automatically | Off by default: the prompt is filled in and you press Enter. (Debug and Refine without attached code never send; Google AI Mode always runs right away.) |
| Keyboard shortcut | Shows whether it's actually set (browsers skip a suggested shortcut that clashes with another), with a button to change it. |

</details>

<details>
<summary><b>What it extracts from each judge</b></summary>

| | Codeforces | AtCoder | LeetCode | CSES | CodeChef | USACO |
|---|---|---|---|---|---|---|
| Statement, input, output, notes | ✓ | ✓ (English, or Japanese when no English exists) | ✓ (with inline examples and constraints) | ✓ | ✓ (plus subtasks) | ✓ (plus scoring; also the 2011–2015 plain-text format) |
| Samples | ✓ line by line | ✓ with explanations | inline in the statement | ✓ with explanations | ✓ with explanations | ✓ each with its explanation |
| Math | LaTeX from MathJax | LaTeX from KaTeX | HTML (`10^6`) | LaTeX from KaTeX | LaTeX as written | LaTeX from MathJax |
| Limits / difficulty | time, memory, file I/O | time, memory | difficulty | time, memory | time | time, memory (the default, or the problem's note), file I/O |
| Extras | interactive-problem note, image links | constraints section | starter code (your language, else the editor's) | constraints section | constraints section | – |
| Your latest submission (Hint, Debug, Refine) | ✓ with failing test | ✓ (verdict only) | ✓ with failing test | – | – | – |

Problem tags, ratings and editorials are never included, so they can't spoil the problem. USACO's division (Bronze to Platinum) counts as a rating: it goes in your problem log, never in a prompt.

</details>

<details>
<summary><b>Supported pages</b></summary>

- Codeforces: `codeforces.com/problemset/problem/*`, `/contest/*/problem/*`, `/gym/*/problem/*` (not PDF-only statements), and mirror subdomains
- AtCoder: `atcoder.jp/contests/*/tasks/*`
- LeetCode: `leetcode.com/problems/*` and `leetcode.com/contest/*/problems/*` (not Premium problems you can't open, and not leetcode.cn)
- CSES: `cses.fi/problemset/task/*`
- CodeChef: `codechef.com/problems/*` and `codechef.com/<contest>/problems/*`
- USACO: `usaco.org/index.php?page=viewproblem2&cpid=*` (any language). USACO Guide links to these pages, so it works from there too.

</details>

<details>
<summary><b>Live-contest detection</b></summary>

- **Codeforces:** rounds in the coding phase, from the public `contest.list` API, cached for 10 minutes. **Virtual contests:** detected from your own submissions once you've submitted at least once in it (Codeforces offers no other signal to extensions).
- **AtCoder:** the contest's start and end times on the task page. Permanent practice contests are ignored.
- **LeetCode:** weekly and biweekly contest problem pages, from LeetCode's contest info.
- **CodeChef:** contest problem pages (for example Starters), from CodeChef's contest times. Practice problems are never blocked.
- **CSES:** no rated contests, so never blocked.
- **USACO:** USACO's rules forbid AI during a contest, and each contest is your own 4–5 hour window. The button only works on problem pages that say "Contest has ended." Anything else, such as a running contest or a page it can't read, keeps it off.

If a check can't be completed (for example a network error), the button stays off and shows **Retry**. Gym contests are not checked.

</details>

<details>
<summary><b>If something on the AI site changes</b></summary>

AI chat sites change their pages often, so CP Sidekick falls back step by step:

1. **Auto-send fails:** the prompt stays in the chat box, and a note asks you to press Enter.
2. **Filling the chat box fails:** the prompt was already copied when you clicked, so just paste it. A **Copy prompt** button is also shown.
3. **No chat box found** (for example, you're signed out): sign in, and the prompt fills in on its own for the next few minutes.

Google AI Mode gets the prompt through the search URL, so long statements are shortened (first two samples, trimmed statement). The full prompt is always in your clipboard.

</details>

## Contributing

Bug reports, fixes for changed AI-site selectors, and new judges are all welcome.

```sh
git clone https://github.com/chiklitgohil/cp-sidekick.git
cd cp-sidekick
npm install && npm run check && npm test
```

Then load the folder as an unpacked extension. [CONTRIBUTING.md](CONTRIBUTING.md) has the project layout, how to add a judge or an AI site, and the PR checklist. Please report security issues privately, as described in [SECURITY.md](SECURITY.md).

## License

Created by [Chiklit Gohil](https://github.com/chiklitgohil). Licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for attribution.

Forks and modified versions are welcome under the license, but they must not imply they are official CP Sidekick releases or endorsed by the maintainers. CP Sidekick is not affiliated with Codeforces, AtCoder, LeetCode, CSES, CodeChef, OpenAI, Anthropic, Google, Microsoft, Mozilla, or any AI provider.
