# CP Sidekick Privacy Policy

_Last updated: December 21, 2026 (v1.3.0)_

CP Sidekick is a browser extension that turns a competitive programming problem into a prompt for an AI chat you choose. This policy explains what data the extension handles.

## Summary

- CP Sidekick has **no server**. The developer receives **no data** of any kind.
- There are **no accounts, analytics, tracking, ads, or API keys**.
- When **you click** the CP Sidekick button, the text of the problem on that page is sent to the AI site **you selected** (ChatGPT, Claude, Gemini or Google AI Mode), in a browser tab you can see.

## What the extension reads

| Data | Where | Why |
|---|---|---|
| Problem statement, samples, limits, title and URL | The problem page you're on (codeforces.com, atcoder.jp, leetcode.com, cses.fi, codechef.com) | To build the prompt when you click the button |
| Contest schedule | The Codeforces public API, the AtCoder task page, the LeetCode and CodeChef contest APIs | To disable the button while a contest for that problem is running |
| The name of the language selected in LeetCode's code editor | The LeetCode problem page | To include matching starter code |
| **Your own latest submission for this problem** (code, language, verdict, and the failing test when the judge shows it) | Codeforces, AtCoder or LeetCode, using your existing sign-in there | Only when you click in **Debug** or **Refine** mode with "Attach my latest submission" on (the default), to include your code in the prompt |
| **Whether you've submitted this problem** | Codeforces, AtCoder or LeetCode, using your existing sign-in there | Only if you chose "unlock Solution after my first submission", and only when you click **Solution** while it's locked |
| **Your own recent submission list on Codeforces** (contest, time and participation type, not your code) | The Codeforces API, using your existing sign-in | When you open a problem on a `/contest/…` page while signed in, to switch the button off during your running virtual contest |
| Your Codeforces handle | The Codeforces page header | To look up your submissions |

The extension does **not** read your account details, other people's code, browsing history, or anything on other websites. It never submits code or changes anything on your judge accounts. Turn off "Attach my latest submission" in settings to stop it from reading your submissions at all.

## Where data goes

- **To the AI site you chose.** On your click, the prompt (including your attached code in Hint, Debug or Refine) is placed in that site's chat box (and sent, if you turned on auto-send). For **Google AI Mode**, the prompt is instead sent as the search query in the Google Search URL, and the search runs immediately. That site's own privacy policy then applies:
  - [OpenAI](https://openai.com/policies/privacy-policy) (ChatGPT)
  - [Anthropic](https://www.anthropic.com/legal/privacy) (Claude)
  - [Google](https://policies.google.com/privacy) (Gemini, Google AI Mode)
- **To your clipboard**, as a backup copy of the prompt.
- **Nowhere else.** Nothing is sent to the developer or any other third party.

On ChatGPT, Claude and Gemini pages, the extension only acts in a tab that was opened by your click, to fill in the prompt. It never reads your conversations.

## What is stored

| Data | Storage | Lifetime |
|---|---|---|
| Your settings (AI assistant, help mode, auto-send, code language, attach submission) | `chrome.storage.sync`, synced by your browser if you have browser sync on | Until you uninstall or change them |
| The prompt waiting to be filled into the newly opened AI tab | `chrome.storage.session` (memory) | Removed once it's filled in, when the tab closes, after 5 minutes, or when the browser closes |
| The list of live Codeforces contests and contest lengths | `chrome.storage.session` (memory) | 10 minutes |
| When you first opened each problem, and whether you've unlocked Solution for it (problem id and a time, nothing else) | `chrome.storage.local`, on your device only | The newest 500 problems are kept; removed when you uninstall |

## Permissions

- `storage`: your settings, the prompt waiting for its tab, and when you first opened each problem.
- `clipboardWrite`: the backup copy of the prompt.
- Access to codeforces.com, atcoder.jp, leetcode.com, cses.fi and www.codechef.com: reading the problem, contest status, and your own submissions as described above.
- Content scripts on chatgpt.com, chat.openai.com, claude.ai and gemini.google.com: filling in the prompt in the tab you opened.

## Children

CP Sidekick is not directed at children under 13 and does not knowingly collect any personal information.

## Changes

Changes to this policy are published in this file in the project's repository, with an updated date.

## Contact

Open an issue at <https://github.com/chiklitgohil/cp-sidekick/issues>.
