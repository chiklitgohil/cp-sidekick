// "Try first": the Solution mode stays locked until you've tried. Depending on
// settings.solutionUnlock: after settings.solutionLockMinutes spent on the problem
// ("time"), or after your first submission for it ("submit").
//
// Also the problem timer: time spent = time with the problem open, added up across
// visits and days. Open tabs tick every few seconds; a gap longer than MAX_GAP_MS
// (the computer slept, the tab was frozen) starts a new stretch instead of counting.
// Several tabs of one problem don't double-count: each adds only the time since the
// last tick from any tab.
//
// chrome.storage.local "tryFirst" -> { "<platform>:<key>": {
//   t: first opened (ms), a: time spent (ms), l: last tick (ms), p?: paused,
//   u?: unlocked by a submission, m?: { <mode>: times asked } } }
// Old entries are pruned. This is a nudge for honest practice, not enforcement.
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  const STORAGE_KEY = "tryFirst";
  const MAX_ENTRIES = 500;
  // Longer than a background tab's throttled timer (about a minute), shorter than a nap.
  const MAX_GAP_MS = 2 * 60 * 1000;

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
  const remainingMs = ({ spentMs = 0, minutes, unlocked = false }) => {
    if (!minutes || unlocked) return 0;
    return Math.max(0, minutes * 60000 - (Number.isFinite(spentMs) ? spentMs : 0));
  };

  // Time spent, including the part since the last stored tick.
  const liveSpentMs = (state, now = Date.now()) => {
    if (!state || !Number.isFinite(state.spentMs)) return 0;
    if (state.paused || !Number.isFinite(state.lastTick)) return state.spentMs;
    const gap = now - state.lastTick;
    return state.spentMs + (gap > 0 && gap <= MAX_GAP_MS ? gap : 0);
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

  // Keeps the MAX_ENTRIES most recently used problems.
  const recency = (entry) => entry?.l || entry?.t || 0;
  const prune = (entries, max = MAX_ENTRIES) => {
    const keys = Object.keys(entries);
    if (keys.length <= max) return entries;
    const kept = keys.sort((a, b) => recency(entries[b]) - recency(entries[a])).slice(0, max);
    return Object.fromEntries(kept.map((k) => [k, entries[k]]));
  };

  const stateOf = (entry) => ({
    firstSeen: entry.t,
    spentMs: Number.isFinite(entry.a) ? entry.a : 0,
    lastTick: entry.l,
    paused: Boolean(entry.p),
    unlocked: Boolean(entry.u),
    modes: entry.m && typeof entry.m === "object" ? { ...entry.m } : {}
  });

  // Adds the time since the last tick (if the gap is plausible) and moves the tick on.
  const advance = (entry, now) => {
    if (!entry.p && Number.isFinite(entry.l)) {
      const gap = now - entry.l;
      if (gap > 0 && gap <= MAX_GAP_MS) entry.a = (Number.isFinite(entry.a) ? entry.a : 0) + gap;
    }
    entry.l = now;
  };

  // Read-modify-write of one problem's entry. Resolves to its state.
  const update = async (key, change, now = Date.now()) => {
    const entries = await readAll();
    const entry = entries[key] && Number.isFinite(entries[key].t) ? entries[key] : { t: now, a: 0 };
    change(entry, now);
    entries[key] = entry;
    await writeAll(prune(entries));
    return stateOf(entry);
  };

  // A problem page opened: remembers the first visit and starts (or continues) the clock.
  // Resolves to { firstSeen, spentMs, lastTick, paused, unlocked, modes }.
  const recordSeen = (key, now = Date.now()) => update(key, advance, now);

  // Called every few seconds while the problem is open.
  const tick = (key, now = Date.now()) => update(key, advance, now);

  // Pause or resume the clock (the pill). Pausing counts the time up to now first.
  const setPaused = (key, paused, now = Date.now()) =>
    update(
      key,
      (entry, at) => {
        advance(entry, at);
        if (paused) entry.p = true;
        else delete entry.p;
      },
      now
    );

  // Counts which modes were asked on this problem ("Help used" in the log).
  const recordAsk = (key, mode, now = Date.now()) =>
    update(
      key,
      (entry, at) => {
        advance(entry, at);
        entry.m = { ...(entry.m || {}), [mode]: (entry.m?.[mode] || 0) + 1 };
      },
      now
    );

  // Called once a submission is found, so the check isn't repeated for this problem.
  const markUnlocked = (key, now = Date.now()) =>
    update(
      key,
      (entry) => {
        entry.u = true;
      },
      now
    );

  NS.tryFirst = {
    STORAGE_KEY,
    MAX_ENTRIES,
    MAX_GAP_MS,
    problemKey,
    remainingMs,
    liveSpentMs,
    minutesLeft,
    formatElapsed,
    prune,
    recordSeen,
    tick,
    setPaused,
    recordAsk,
    markUnlocked
  };

  if (typeof module !== "undefined") module.exports = NS.tryFirst;
})();
