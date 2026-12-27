// Background script: opens the AI chat tab, holds the prompt until that tab
// picks it up, answers "is this contest live?" checks, and sends problem-log rows
// to the user's own Google Sheet (their Apps Script web app), if connected.
if (typeof importScripts === "function" && !globalThis.CPSidekick?.providers) {
  // Chrome/Edge service worker. Firefox loads these via manifest background.scripts.
  importScripts("shared/providers.js");
  importScripts("shared/problemLog.js");
  importScripts("shared/access.js");
}

const MSG = globalThis.CPSidekick.MSG;

// A pending prompt waits this long for its tab (covers a login redirect).
const PENDING_TTL_MS = 5 * 60 * 1000;
const CONTEST_CACHE_TTL_MS = 10 * 60 * 1000;
const CONTEST_FETCH_TIMEOUT_MS = 6000;
const CONTEST_LIST_URL = "https://codeforces.com/api/contest.list?gym=false";

const providers = () => globalThis.CPSidekick.providers;

// In-memory copy plus storage.session, so a restarted service worker still knows.
const memory = new Map();

const sessionStore = () => {
  try {
    return chrome.storage?.session || null;
  } catch (_error) {
    return null;
  }
};

const storeGet = (key) =>
  new Promise((resolve) => {
    if (memory.has(key)) return resolve(memory.get(key));
    const store = sessionStore();
    if (!store) return resolve(undefined);
    store.get(key, (items) => resolve(chrome.runtime.lastError ? undefined : items?.[key]));
  });

const storeSet = (key, value) =>
  new Promise((resolve) => {
    memory.set(key, value);
    const store = sessionStore();
    if (!store) return resolve();
    store.set({ [key]: value }, () => resolve());
  });

const storeRemove = (key) =>
  new Promise((resolve) => {
    memory.delete(key);
    const store = sessionStore();
    if (!store) return resolve();
    store.remove(key, () => resolve());
  });

const pendingKey = (tabId) => `pending:${tabId}`;

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch (_error) {
    return "";
  }
};

const createTab = (props) =>
  new Promise((resolve) => {
    chrome.tabs.create(props, (tab) => resolve(chrome.runtime.lastError ? null : tab));
  });

const openChat = async (message, sender) => {
  const prompt = typeof message.prompt === "string" ? message.prompt : "";
  if (!prompt) return { ok: false, error: "empty-prompt" };

  const provider = providers().get(message.provider);
  // URL hand-off (Google AI Mode): the prompt is in the URL, nothing waits for the tab.
  const urlHandoff = provider.handoff === "url";
  const url = urlHandoff ? provider.buildUrl(prompt.slice(0, provider.maxPromptChars)) : provider.url;

  const props = { url, active: true };
  if (sender?.tab?.id !== undefined) {
    props.openerTabId = sender.tab.id;
    if (typeof sender.tab.index === "number") props.index = sender.tab.index + 1;
  }

  let tab = await createTab(props);
  if (!tab && props.openerTabId !== undefined) {
    // Some browsers reject openerTabId/index in edge cases; retry plainly.
    tab = await createTab({ url, active: true });
  }
  if (typeof tab?.id !== "number") return { ok: false, error: "tab-failed" };

  if (urlHandoff) return { ok: true, tabId: tab.id, provider: provider.id };

  await storeSet(pendingKey(tab.id), {
    prompt,
    provider: provider.id,
    // Opt-in, and never for modes that wait for the user to paste their code.
    autoSend: message.autoSend === true && message.waitForCode !== true,
    waitForCode: message.waitForCode === true,
    copied: message.copied === true,
    createdAt: Date.now()
  });
  return { ok: true, tabId: tab.id, provider: provider.id };
};

// Returns the pending record for the sender's tab if it is fresh and the tab is on the right site.
const findPending = async (sender) => {
  const tabId = sender?.tab?.id;
  if (tabId === undefined) return null;
  const record = await storeGet(pendingKey(tabId));
  if (!record) return null;

  if (Date.now() - record.createdAt > PENDING_TTL_MS) {
    await storeRemove(pendingKey(tabId));
    return null;
  }
  const site = providers().byOrigin(originOf(sender.url || sender.tab.url || ""));
  if (!site || site.id !== record.provider) return null;
  return record;
};

// Peek also returns the prompt, so the AI page can offer a "Copy prompt" button
// even when it never finds a chat box to claim it into.
const peekPrompt = async (sender) => {
  const record = await findPending(sender);
  return record ? { pending: true, prompt: record.prompt, copied: record.copied } : { pending: false };
};

const claimPrompt = async (sender) => {
  const record = await findPending(sender);
  if (!record) return { prompt: null };
  await storeRemove(pendingKey(sender.tab.id));
  return { prompt: record.prompt, autoSend: record.autoSend, waitForCode: record.waitForCode, copied: record.copied };
};

// ---- Live contest check (Codeforces) ----

const parseLiveContestIds = (json) => {
  if (json?.status !== "OK" || !Array.isArray(json.result)) return null;
  return json.result.filter((c) => c.phase === "CODING").map((c) => c.id);
};

// Contest lengths (seconds) by id, so a running virtual participation can be detected.
const parseContestDurations = (json) => {
  if (json?.status !== "OK" || !Array.isArray(json.result)) return {};
  const durations = {};
  json.result.forEach((c) => {
    if (Number.isFinite(c?.id) && Number.isFinite(c?.durationSeconds)) durations[c.id] = c.durationSeconds;
  });
  return durations;
};

const fetchLiveContestIds = async () => {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), CONTEST_FETCH_TIMEOUT_MS) : null;
  try {
    const response = await fetch(CONTEST_LIST_URL, {
      credentials: "omit",
      signal: controller?.signal
    });
    if (!response.ok) return null;
    const json = await response.json();
    const ids = parseLiveContestIds(json);
    return ids ? { ids, durations: parseContestDurations(json) } : null;
  } catch (_error) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const contestStatus = async (message) => {
  const contestId = Number(message.contestId);
  if (!Number.isFinite(contestId)) return { live: false, known: false };

  let cache = await storeGet("contests:live");
  if (!cache || Date.now() - cache.fetchedAt > CONTEST_CACHE_TTL_MS) {
    const list = await fetchLiveContestIds();
    // Unknown: the page keeps the button off until a retry succeeds (fails closed).
    if (!list) return { live: false, known: false };
    cache = { ids: list.ids, durations: list.durations, fetchedAt: Date.now() };
    await storeSet("contests:live", cache);
  }
  const status = { live: cache.ids.includes(contestId), known: true };
  const duration = cache.durations?.[contestId];
  if (Number.isFinite(duration)) status.durationSeconds = duration;
  return status;
};

// Full settings page in a tab, next to the problem (from the page button's menu).
// The full settings page, next to the problem tab.
const openSettings = async (sender) => {
  const props = { url: chrome.runtime.getURL("options/settings.html"), active: true };
  if (typeof sender?.tab?.index === "number") props.index = sender.tab.index + 1;
  const tab = await createTab(props);
  return { ok: Boolean(tab) };
};

// ---- Problem log -> the user's Google Sheet ----

const SHEET_TIMEOUT_MS = 20000;
const SHEET_BATCH = 50;

const hasSheetPermission = () =>
  new Promise((resolve) => {
    try {
      if (!chrome.permissions?.contains) return resolve(true);
      chrome.permissions.contains({ origins: globalThis.CPSidekick.problemLog.SHEET_ORIGINS }, (granted) =>
        resolve(!chrome.runtime.lastError && Boolean(granted))
      );
    } catch (_error) {
      resolve(false);
    }
  });

// POSTs to the user's web app. text/plain keeps it a simple request; Apps Script
// answers with a redirect to its JSON reply, which fetch follows.
const postToSheet = async (url, body, fetchImpl = globalThis.fetch) => {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), SHEET_TIMEOUT_MS) : null;
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow",
      credentials: "omit",
      signal: controller?.signal
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_error) {
      // An HTML page: usually a Google sign-in page, because the web app's access
      // isn't "Anyone", or the URL isn't a deployed web app.
      return { ok: false, error: response.ok ? "access" : "http" };
    }
    if (json?.ok) return { ok: true, added: json.added };
    return { ok: false, error: json?.error === "bad-token" ? "token" : "script" };
  } catch (_error) {
    return { ok: false, error: "network" };
  } finally {
    if (timer) clearTimeout(timer);
  }
};

// Sends rows that haven't reached the sheet yet, oldest first. One flush at a time.
let flushing = null;
const flushLog = (fetchImpl) => {
  if (!flushing) {
    flushing = (async () => {
      const log = globalThis.CPSidekick.problemLog;
      const connection = await log.loadConnection();
      if (!connection.url || !connection.token) return { ok: true, connected: false };
      if (!(await hasSheetPermission())) return { ok: false, connected: true, error: "permission" };
      const fields = await log.loadFields();
      let sent = 0;
      for (;;) {
        const pending = (await log.loadRows()).filter((row) => !row.sent).slice(0, SHEET_BATCH);
        if (!pending.length) return { ok: true, connected: true, sent, pending: 0 };
        const result = await postToSheet(
          connection.url,
          { token: connection.token, rows: pending.map((row) => log.sheetRow(row, fields)) },
          fetchImpl
        );
        if (!result.ok) {
          const left = (await log.loadRows()).filter((row) => !row.sent).length;
          return { ok: false, connected: true, sent, pending: left, error: result.error };
        }
        await log.markSent(pending.map((row) => row.id));
        sent += pending.length;
      }
    })().finally(() => {
      flushing = null;
    });
  }
  return flushing;
};

// "Connect" on the Problem log page: checks the URL and token without adding a row.
const testSheet = async ({ url, token }, fetchImpl) => {
  if (!globalThis.CPSidekick.problemLog.isWebAppUrl(url)) return { ok: false, error: "url" };
  if (!(await hasSheetPermission())) return { ok: false, error: "permission" };
  return postToSheet(url.trim(), { token, test: true }, fetchImpl);
};

const handleMessage = (message, sender) => {
  switch (message?.type) {
    case MSG.OPEN_CHAT:
      return openChat(message, sender);
    case MSG.PEEK_PROMPT:
      return peekPrompt(sender);
    case MSG.CLAIM_PROMPT:
      return claimPrompt(sender);
    case MSG.CONTEST_STATUS:
      return contestStatus(message);
    case MSG.OPEN_SETTINGS:
      return openSettings(sender);
    case MSG.LOG_FLUSH:
      return flushLog();
    case MSG.LOG_TEST:
      return testSheet(message);
    default:
      return null;
  }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const result = handleMessage(message, sender);
  if (!result) return false;
  result.then(sendResponse, () => sendResponse({ ok: false, error: "internal" }));
  return true;
});

// First install: open the settings page with a short welcome.
chrome.runtime.onInstalled?.addListener((details) => {
  if (details?.reason !== "install") return;
  try {
    chrome.tabs.create({ url: chrome.runtime.getURL("popup/popup.html?welcome=1") });
  } catch (_error) {
    // Not critical.
  }
});

// Keyboard shortcut ("ask-sidekick", Alt+K by default; Ctrl+Shift+K on Mac): forward to the active tab.
// The content script there runs the same flow as a button click; other tabs ignore it.
const COMMAND = "ask-sidekick";
const forwardCommand = (command) =>
  new Promise((resolve) => {
    if (command !== COMMAND) return resolve(false);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs?.[0];
      if (chrome.runtime.lastError || typeof tab?.id !== "number") return resolve(false);
      chrome.tabs.sendMessage(tab.id, { type: MSG.TRIGGER }, () => {
        // No content script on this tab (not a problem page): nothing to do.
        void chrome.runtime.lastError;
        resolve(true);
      });
    });
  });
chrome.commands?.onCommand?.addListener((command) => {
  forwardCommand(command);
});

chrome.tabs?.onRemoved?.addListener((tabId) => {
  storeRemove(pendingKey(tabId));
});

// Toolbar "!" when a judge isn't allowed (the popup then offers "Allow").
const updateAccessBadge = async () => {
  try {
    const missing = await globalThis.CPSidekick.access.missingJudges();
    const action = chrome.action || chrome.browserAction;
    action?.setBadgeText?.({ text: missing.length ? "!" : "" });
    action?.setBadgeBackgroundColor?.({ color: "#f59e0b" });
    action?.setTitle?.({
      title: missing.length
        ? `CP Sidekick: allow it on ${globalThis.CPSidekick.access.names(missing)} (click to fix)`
        : "CP Sidekick settings"
    });
    return missing;
  } catch (_error) {
    return [];
  }
};
chrome.runtime.onStartup?.addListener(updateAccessBadge);
chrome.runtime.onInstalled?.addListener(updateAccessBadge);
chrome.permissions?.onAdded?.addListener(updateAccessBadge);
chrome.permissions?.onRemoved?.addListener(updateAccessBadge);

if (typeof module !== "undefined") {
  module.exports = { MSG, handleMessage, forwardCommand, updateAccessBadge, flushLog, testSheet, postToSheet, parseLiveContestIds, parseContestDurations, PENDING_TTL_MS, _memory: memory };
}
