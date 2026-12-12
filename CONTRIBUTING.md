# Contributing to CP Sidekick

Thanks for helping improve CP Sidekick. This project aims to be a small, transparent, learning-first browser extension for competitive programmers.

## Project direction

CP Sidekick is a prompt bridge, not an in-extension AI solver. Contributions should preserve these principles:

- Keep the user in control: nothing happens without a click, and auto-send stays opt-in.
- Prefer learning-first prompts over answer-first automation.
- Avoid collecting data, storing API keys, or adding a backend without a clear project decision.
- Keep permissions narrow and explain any new permission in the pull request.
- Respect contest and platform rules.

## Good first contributions

- Improve extraction reliability on Codeforces, AtCoder, LeetCode, CSES or CodeChef (add a fixture under `tests/fixtures/`).
- Update AI-site selectors in `src/shared/providers.js` when ChatGPT, Claude or Gemini change their pages.
- Add tests for prompt formatting and edge cases.
- Improve prompt wording for learning value.
- Improve accessibility and keyboard usability.
- Improve documentation and install instructions.

Found a bug or have an idea? [Open an issue](https://github.com/chiklitgohil/cp-sidekick/issues/new/choose). For security problems, see [SECURITY.md](SECURITY.md) instead.

## Development setup

The extension itself has no dependencies and no build step for Chrome and Edge. `jsdom` is a dev dependency, used only by the tests.

```sh
npm install            # dev dependency: jsdom (tests only)
npm run check          # syntax, manifest references, icons, judge and AI wiring
npm test               # extractors, prompt, fallback chain, background
npm run icons          # regenerate icons/ (pure Node)
npm run build:firefox  # writes dist/firefox
npm run package        # check + test + store zips in dist/
```

### Load it in your browser

**Chrome or Edge**

1. Go to `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and select the repository folder.
3. After code changes, click the extension's reload icon and refresh any open problem tabs.

**Firefox (temporary)**

1. Run `npm run build:firefox`.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on** and select `dist/firefox/manifest.json`.

## Project layout

| File | Role |
|---|---|
| `src/platforms/domText.js` | DOM to plain text: keeps TeX (MathJax and KaTeX), sample lines, image links |
| `src/platforms/codeforces.js`, `atcoder.js`, `leetcode.js`, `cses.js`, `codechef.js` | One file per judge: URL matching, extraction, live-contest check, latest submission |
| `src/platforms/submissions.js` | Shared helpers for attaching the latest submission |
| `src/promptBuilder.js` | Help modes, button text, the prompt template (plain text, no markdown) |
| `src/content.js` | The button on problem pages (follows navigation inside single-page apps) |
| `src/background.js` | Opens the chat tab, holds the prompt for that tab, Codeforces contest check, welcome page |
| `src/providerContent.js` | On the AI site: wait for the chat box, fill it, send it, fall back |
| `src/shared/providers.js` | AI assistants: URL, and chat-box and send-button selectors, or URL hand-off (Google) |
| `src/shared/settings.js` | Settings defaults and storage |
| `popup/` | Settings page (toolbar popup, options page, welcome tab) |
| `manifest.json` | Chrome/Edge manifest; `scripts/build-firefox.js` derives the Firefox one |
| `tests/` | Node test runner tests, with saved site markup in `tests/fixtures/` |
| `docs/` | Maintainer docs: [manual test checklist](docs/TESTING.md), [store submission notes](docs/STORE.md), [brand guide](docs/BRAND.md) |

## Adding a judge

New platform support should be added only when the extraction behavior is reliable and scoped. A platform contribution should include:

- A file `src/platforms/<judge>.js` that registers `CPSidekick.platforms.<id> = { id, name, matches(url), extract(doc, url), liveContest(doc, url) }` (see the top of `codeforces.js`), using `domText.toText` for text.
- Optionally `latestSubmission(doc, url, { want })` for Debug/Refine (see `submissions.js`). It must only read the signed-in user's own submissions and fail gracefully.
- Never include editorials, tags or ratings in the problem: they are spoilers.
- The file and its URL patterns in the first `content_scripts` entry of `manifest.json`, plus host permissions. `npm run check` fails if a platform file isn't wired up.
- A fixture test under `tests/` built from the site's real markup.
- A live-contest check if the platform runs contests, plus notes about its AI-assistance rules.

## Adding an AI site

Add an entry to `src/shared/providers.js`. There are two kinds:

- **`handoff: "fill"`** (ChatGPT, Claude, Gemini): give the URL, origins, and chat-box and send-button selectors, and add the origins to the second `content_scripts` entry. `npm run check` fails if an origin isn't wired up.
- **`handoff: "url"`** (Google AI Mode): give `buildUrl(prompt)` and `maxPromptChars`. No content script or permission is needed.

## Before opening a pull request

```sh
npm run check
npm test
```

For changes that touch a live site (extraction, AI-site filling), also run the relevant part of the [manual test checklist](docs/TESTING.md). If a check cannot run, mention that in the pull request.

## Pull request guidelines

- Keep changes focused.
- Explain the user-facing behavior change.
- Include tests for prompt builder changes when practical.
- Include screenshots or short recordings for visible UI changes when practical.
- Do not introduce unrelated formatting churn.

## Community standards

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
