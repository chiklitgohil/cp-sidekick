# Store submission notes

Everything needed to submit CP Sidekick to the Chrome Web Store, Microsoft Edge Add-ons, and Firefox Add-ons (AMO). Copy the text from here into the forms. The zip names below use the current version from `manifest.json`.

## Status

| Store | Status | Listing |
|---|---|---|
| Firefox Add-ons | **Live** (1.2.0) | <https://addons.mozilla.org/en-US/firefox/addon/cp-sidekick/> |
| Edge Add-ons | **Live** (1.2.0) | <https://microsoftedge.microsoft.com/addons/detail/cp-sidekick/ejicalcnpbjmmajghkgaegfdjcdclfhg> |
| Chrome Web Store | Not submitted | Steps below |

The Firefox add-on id is `cp-sidekick@chiklitgohil.github.io` (permanent).

## Submitting to Chrome (remaining)

1. Create the Chrome Web Store developer account (one-time fee).
2. Take the screenshots (shot list below), and optionally the 440×280 promo tile.
3. Run [TESTING.md](TESTING.md) in Chrome.
4. Run `npm run package` and upload `dist/cp-sidekick-chrome-<version>.zip`, filling in the form from this file.
5. When it's live, add the link to the README **Install** table and to the table above.

## Releasing an update

1. Bump `version` in `manifest.json` and `package.json` (`npm run check` enforces that they match), and add a `CHANGELOG.md` entry.
2. Run `npm run package`.
3. Upload the Chrome zip to the Edge Partner Center (and the Chrome Web Store), and the Firefox zip to AMO as a new version of the existing add-on.

## Build the packages

```sh
npm install
npm run package
```

| Store | Upload |
|---|---|
| Chrome Web Store | `dist/cp-sidekick-chrome-<version>.zip` |
| Microsoft Edge Add-ons | `dist/cp-sidekick-chrome-<version>.zip` (same file) |
| Firefox Add-ons | `dist/cp-sidekick-firefox-<version>.zip` |

Before every release: bump `version` in both `manifest.json` and `package.json` (`npm run check` enforces that they match), update `CHANGELOG.md`, run `npm run package`, and run the [TESTING.md](TESTING.md) checklist.

## Accounts (one-time)

- **Chrome Web Store:** <https://chrome.google.com/webstore/devconsole>. There's a one-time registration fee. Verify your contact email.
- **Edge Add-ons:** <https://partner.microsoft.com/dashboard/microsoftedge>. Free.
- **Firefox Add-ons:** <https://addons.mozilla.org/developers/>. Free. The add-on id is fixed in `scripts/build-firefox.js` (`cp-sidekick@chiklitgohil.github.io`) and can't change after the first upload.

## Listing

**Name:** CP Sidekick

**Summary (132 characters max):**
> Your CP rubber duck: one click from Codeforces, AtCoder, LeetCode, CSES, CodeChef or USACO to hints and code review in your AI.

**Category:** Education (Chrome, Edge), Other / Education (Firefox)

**Language:** English

**Description:**

> CP Sidekick turns any Codeforces, AtCoder, LeetCode, CSES, CodeChef or USACO problem into a ready-to-go AI chat in one click, built for learning rather than copying answers.
>
> HOW IT WORKS
> 1. Open a problem.
> 2. Click the button in the corner, for example "Hint · Claude".
> 3. Your AI opens next to the problem with the full problem already filled in.
>
> PICK HOW YOU WANT TO BE HELPED
> • Understand: the statement and samples explained, no solution ideas
> • Hint: small nudges or guiding questions, one at a time, no spoilers (aimed at your latest attempt, if you've submitted one)
> • Intuition: the key observations, no code
> • Debug: your failing code (attached automatically when you're signed in) to find the bug and a test that breaks it
> • Refine: your working code for a better approach, cleaner code, and why
> • Solution: the full answer, unlocked once you've tried (after a time you choose, or after your first submission)
> • Socratic (off by default): only guiding questions, so you find the idea yourself
>
> In the ▾ menu, keys 1–9 pick a mode. A small timer next to the button counts the time you've spent on the problem.
>
> MAKE IT YOURS
> Switch modes on or off, reorder them, and edit any built-in prompt with a live preview. Add up to 5 modes of your own, choosing whether they see your code and whether they stay locked until you've tried.
>
> PROBLEM LOG
> "Log this problem" fills in the date, the problem (linked), the judge, the rating, the time you spent and the help you used; you add status, topic, mistakes and the key insight. Copy the rows into Google Sheets or Excel, download a CSV, or connect your own Google Sheet so new rows are added as you log.
>
> WORKS WITH YOUR AI
> ChatGPT, Claude, Gemini or Google AI Mode. Choose once in settings; no dialogs on every click. The button text always tells you what will happen, and it adapts to light and dark sites.
>
> CLEAN PROMPTS
> Statements, input/output formats, constraints, samples and notes are extracted cleanly, with math kept as LaTeX. Problem tags and ratings are never included, so nothing is spoiled.
>
> FOR PRACTICE, NOT CONTESTS
> The button switches off on live contest problems (Codeforces, AtCoder, LeetCode, CodeChef, USACO) and during your Codeforces virtual contests. It's a reminder to follow contest rules, not anti-cheat.
>
> SHORTCUT
> Alt+K (Mac: Control+Shift+K) does the same as clicking the button.
>
> PRIVATE BY DESIGN
> No account, no API keys, no servers, no tracking. The problem text only goes to the AI site you choose, in a tab you can see.
>
> CP Sidekick is not affiliated with Codeforces, AtCoder, LeetCode, OpenAI, Anthropic or Google.

**Homepage:** <https://github.com/chiklitgohil/cp-sidekick>
**Support:** <https://github.com/chiklitgohil/cp-sidekick/issues>
**Privacy policy URL:** <https://github.com/chiklitgohil/cp-sidekick/blob/main/PRIVACY.md> (the file must be pushed to `main` first)

## Graphics

| Asset | Size | Source |
|---|---|---|
| Store icon | 128×128 | `icons/icon-128.png` |
| Screenshots (Chrome: 1–5, Edge: up to 10, Firefox: any) | 1280×800 (or 640×400) | Take them yourself; see the shot list below |
| Small promo tile (Chrome) | 440×280 | Optional but recommended: icon + "CP Sidekick" + "One click to a learning-first AI chat" |

**Screenshot shot list** (Chrome at 1280×800, signed in to the AI site):
1. A Codeforces problem with the teal "Hint · ChatGPT" button in the corner and the ▾ menu open.
2. The ChatGPT tab right after the click, with the prompt filled in.
3. The toolbar popup open: mode tiles, AI choice, the button preview and the ⚙.
4. The settings page on **Modes & prompts**, with one mode's prompt editor open.
5. A LeetCode problem **in dark mode** with "Refine · Gemini", showing the button adapting to the dark site.

Edge and Firefox allow more: add the log form open on a problem, and the Problem log panel.

## Chrome Web Store: Privacy practices tab

**Single purpose:**
> Send the competitive programming problem on the current page to the user's chosen AI assistant (ChatGPT, Claude, Gemini or Google AI Mode) as a learning-focused prompt, in one click.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's settings (AI assistant, help mode, auto-send, code language, attach submission, Solution lock, which modes are shown and any prompts the user edited or wrote), time spent on each problem (for the timer and the Solution lock, on the device only), the user's problem log and its column setup, and briefly holds the prompt until the AI tab opened by the user's click picks it up. |
| `clipboardWrite` | Copies the prompt to the clipboard as a backup, so the user can paste it if the AI site's page has changed. |
| Host: `codeforces.com`, `*.codeforces.com` | Reads the problem statement on Codeforces problem pages, and checks the public Codeforces API so the button is disabled during live contests. On contest pages, when the user is signed in, reads the user's own recent submission list (not code) to detect a running virtual contest. In Hint, Debug and Refine modes, on the user's click, reads the user's own latest submission for that problem (with their existing sign-in) to include their code. |
| Host: `atcoder.jp` | Reads the task statement on AtCoder task pages, including the contest's start and end times for the live-contest check. In Hint, Debug and Refine modes, on the user's click, reads the user's own latest submission for that task. |
| Host: `leetcode.com` | Reads the problem from LeetCode (the same API the page uses), and contest times for the live-contest check. LeetCode is a single-page app, so the script runs on the site and only shows its button on problem pages. In Hint, Debug and Refine modes, on the user's click, reads the user's own latest submission. |
| Host: `cses.fi` | Reads the task statement on CSES task pages. |
| Host: `usaco.org` | Reads the problem statement on USACO problem pages, and whether that page's contest has ended (USACO forbids AI during contests). |
| Host: `www.codechef.com` | Reads the problem from CodeChef (the same API the page uses; editorials are never read), and contest times for the live-contest check. CodeChef is a single-page app, so the script runs on the site and only shows its button on problem pages. |
| Optional host: `script.google.com`, `script.googleusercontent.com` | Requested only when the user connects their own Google Sheet on the Problem log page. Sends the rows the user logged to the Apps Script web app the user deployed in their own Google account, which appends them to their sheet. Not requested otherwise. |
| Content scripts on `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` | Fill the prompt into the chat box of the tab opened by the user's click (and press Send if the user enabled auto-send). In any other tab on these sites the script does nothing, and it never reads conversations. |

**Remote code:** No, I am not using remote code. All JavaScript is in the package.

**Data usage:** check **Website content** only.
- The extension reads the problem text on the current page and, at the user's click, puts it into the AI site the user selected.
- In Hint, Debug and Refine modes it also reads the user's own latest submission (their code) for that problem from the judge site and includes it in the same prompt. This can be turned off in settings.
- If the user connects their own Google Sheet, the rows they log (problem title and link, rating, time spent, their notes) are sent to the Apps Script they deployed in their own Google account.
- Nothing is sent to the developer.

**Certifications:** check all three.
- Not sold to third parties.
- Not used for purposes unrelated to the single purpose.
- Not used to determine creditworthiness.

## Edge Add-ons

Upload the same Chrome zip and reuse the listing text above. Microsoft asks for:
- **Privacy policy URL:** the same link as above.
- **Notes for certification:**
  > Click the extension's button on a problem page such as https://codeforces.com/problemset/problem/2000/D. A ChatGPT tab opens with the prompt (Claude, Gemini and Google AI Mode can be chosen in settings). Settings are in the toolbar popup. A sign-in to the AI site is needed to see the prompt filled in.

## Firefox Add-ons (AMO)

- **Upload:** `dist/cp-sidekick-firefox-1.0.0.zip`. Choose **On this site** (listed).
- **Source code:** not required. The code isn't minified or bundled, so the uploaded files are the source.
- **Data collection:** declared in the manifest as `required: ["websiteContent"]`. Firefox shows this to the user at install.
- **Reviewer notes:** the same text as the Edge certification notes.
- **License:** Apache-2.0. **Privacy policy:** paste the text of `PRIVACY.md`.

## Review risk notes

- Reviewers may ask about the content scripts on AI sites. The answer is in the justification table above: they act only in the tab the user opened, and only to fill in the prompt.
- AI site names are used descriptively ("works with ChatGPT"), not as branding. Keep it that way in screenshots and promo tiles. Don't use their logos.
