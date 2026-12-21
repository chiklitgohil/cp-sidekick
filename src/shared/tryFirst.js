// "Try first": the Solution mode stays locked until you've tried. Depending on
// settings.solutionUnlock: after settings.solutionLockMinutes on the problem ("time"),
// or after your first submission for it ("submit").
//
// Remembers when each problem was first opened, in chrome.storage.local:
//   "tryFirst" -> { "<platform>:<key>": { t: firstOpenedMs, u?: true (unlocked) } }
// Old entries are pruned. This is a nudge for honest practice, not enforcement.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  const STORAGE_KEY = "tryFirst";
  const MAX_ENTRIES = 500;

  // Stable id for a problem: the platform's own key when it has one (so
  // /problemset/problem/1/A and /contest/1/problem/A match), else the URL path.
  const problemKey = (platform, url) => {
    let key = null;
    try {
      key = platform?.problemKey?.(url) || null;
    } catch (_error) {
      key = null;
    }
    if (!key) {
      try {
        const parsed = new URL(url);
        key = parsed.host + parsed.pathname.replace(/\/+$/, "");
      } catch (_error) {
        key = String(url || "");
      }
    }
    return `${platform?.id || "page"}:${key}`;
  };

  // Milliseconds until Solution unlocks (0 = unlocked).
  const remainingMs = ({ firstSeen, minutes, unlocked = false, now = Date.now() }) => {
    if (!minutes || unlocked) return 0;
    const start = Number.isFinite(firstSeen) ? firstSeen : now;
    return Math.max(0, start + minutes * 60000 - now);
  };

  // Whole minutes for display, rounded up ("1 min" until the very end).
  const minutesLeft = (ms) => Math.max(1, Math.ceil(ms / 60000));

  // Time since the problem was first opened, for the timer pill: "4:05", "1:02:09".
  const formatElapsed = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  };

  const storage = () => {
    try {
      return globalThis.chrome?.storage?.local || null;
    } catch (_error) {
      return null;
    }
  };

  const readAll = () =>
    new Promise((resolve) => {
      const area = storage();
      if (!area) return resolve({});
      try {
        area.get({ [STORAGE_KEY]: {} }, (items) => {
          const value = globalThis.chrome?.runtime?.lastError ? {} : items?.[STORAGE_KEY];
          resolve(value && typeof value === "object" ? value : {});
        });
      } catch (_error) {
        resolve({});
      }
    });

  const writeAll = (entries) =>
    new Promise((resolve) => {
      const area = storage();
      if (!area) return resolve(false);
      try {
        area.set({ [STORAGE_KEY]: entries }, () => resolve(!globalThis.chrome?.runtime?.lastError));
      } catch (_error) {
        resolve(false);
      }
    });

  // Keeps the newest MAX_ENTRIES problems.
  const prune = (entries, max = MAX_ENTRIES) => {
    const keys = Object.keys(entries);
    if (keys.length <= max) return entries;
    const kept = keys.sort((a, b) => (entries[b]?.t || 0) - (entries[a]?.t || 0)).slice(0, max);
    return Object.fromEntries(kept.map((k) => [k, entries[k]]));
  };

  // Records the first time this problem was opened (only the first time).
  // Resolves to { firstSeen, unlocked }. Without storage: now, locked.
  const recordSeen = async (key, now = Date.now()) => {
    const entries = await readAll();
    const existing = entries[key];
    if (existing && Number.isFinite(existing.t)) return { firstSeen: existing.t, unlocked: Boolean(existing.u) };
    entries[key] = { t: now };
    await writeAll(prune(entries));
    return { firstSeen: now, unlocked: false };
  };

  // Called once a submission is found, so the check isn't repeated for this problem.
  const markUnlocked = async (key, now = Date.now()) => {
    const entries = await readAll();
    entries[key] = { t: entries[key]?.t ?? now, u: true };
    await writeAll(prune(entries));
  };

  NS.tryFirst = { STORAGE_KEY, MAX_ENTRIES, problemKey, remainingMs, minutesLeft, formatElapsed, prune, recordSeen, markUnlocked };

  if (typeof module !== "undefined") module.exports = NS.tryFirst;
})();
