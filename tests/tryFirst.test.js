// 1.3.0: the "try first" Solution lock, problem keys, and the stricter contest checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");

const storageMock = () => {
  const data = {};
  globalThis.chrome = {
    runtime: { lastError: undefined },
    storage: {
      local: {
        get: (defaults, cb) => cb({ ...defaults, ...data }),
        set: (patch, cb) => {
          Object.assign(data, JSON.parse(JSON.stringify(patch)));
          cb && cb();
        }
      }
    }
  };
  return data;
};

const tryFirst = require("../src/shared/tryFirst.js");
const settings = require("../src/shared/settings.js");
require("../src/platforms/domText.js");
require("../src/platforms/submissions.js");
const codeforces = require("../src/platforms/codeforces.js");
const atcoder = require("../src/platforms/atcoder.js");
const leetcode = require("../src/platforms/leetcode.js");
const cses = require("../src/platforms/cses.js");
const codechef = require("../src/platforms/codechef.js");

test("Solution unlock settings: by time (20 min) by default; no 'off'; minutes clamped to 1-240", () => {
  assert.equal(settings.DEFAULTS.solutionUnlock, "time");
  assert.equal(settings.DEFAULTS.solutionLockMinutes, 20);
  assert.equal(settings.sanitize({ solutionUnlock: "submit" }).solutionUnlock, "submit");
  assert.equal(settings.sanitize({ solutionUnlock: "off" }).solutionUnlock, "time");
  assert.equal(settings.sanitize({ solutionLockMinutes: "45" }).solutionLockMinutes, 45);
  assert.equal(settings.sanitize({ solutionLockMinutes: 0 }).solutionLockMinutes, 1);
  assert.equal(settings.sanitize({ solutionLockMinutes: 999 }).solutionLockMinutes, 240);
  assert.equal(settings.sanitize({ solutionLockMinutes: "abc" }).solutionLockMinutes, 20);
});

test("timer pill format", () => {
  assert.equal(tryFirst.formatElapsed(0), "0:00");
  assert.equal(tryFirst.formatElapsed(65 * 1000), "1:05");
  assert.equal(tryFirst.formatElapsed((3600 + 2 * 60 + 9) * 1000), "1:02:09");
});

test("problem keys: the same problem under different URLs shares one key", () => {
  const key = (p, url) => tryFirst.problemKey(p, url);
  assert.equal(
    key(codeforces, "https://codeforces.com/problemset/problem/2000/c"),
    key(codeforces, "https://codeforces.com/contest/2000/problem/C?locale=en")
  );
  assert.equal(
    key(leetcode, "https://leetcode.com/problems/two-sum/description/"),
    key(leetcode, "https://leetcode.com/problems/two-sum/submissions/")
  );
  assert.equal(key(codechef, "https://www.codechef.com/problems/XYZ"), key(codechef, "https://www.codechef.com/START1/problems/XYZ"));
  assert.equal(key(atcoder, "https://atcoder.jp/contests/abc300/tasks/abc300_b"), "atcoder:abc300/abc300_b");
  assert.equal(key(cses, "https://cses.fi/problemset/task/1068"), "cses:1068");
  assert.notEqual(key(codeforces, "https://codeforces.com/contest/2000/problem/C"), key(codeforces, "https://codeforces.com/contest/2000/problem/D"));
  // Unknown platforms fall back to host + path.
  assert.equal(key({ id: "x" }, "https://judge.test/p/1/?a=b"), "x:judge.test/p/1");
});

test("remaining time counts down from time spent; off or unlocked means 0", () => {
  assert.equal(tryFirst.remainingMs({ spentMs: 0, minutes: 20 }), 20 * 60000);
  assert.equal(tryFirst.remainingMs({ spentMs: 5 * 60000, minutes: 20 }), 15 * 60000);
  assert.equal(tryFirst.remainingMs({ spentMs: 25 * 60000, minutes: 20 }), 0);
  assert.equal(tryFirst.remainingMs({ spentMs: 0, minutes: 0 }), 0);
  assert.equal(tryFirst.remainingMs({ spentMs: 0, minutes: 20, unlocked: true }), 0);
  assert.equal(tryFirst.remainingMs({ spentMs: undefined, minutes: 10 }), 10 * 60000, "not loaded yet: full lock");
  assert.equal(tryFirst.minutesLeft(61000), 2);
  assert.equal(tryFirst.minutesLeft(1000), 1);
});

const MIN = 60000;

test("clock: counts time with the problem open, across visits; long gaps don't count", async () => {
  const data = storageMock();
  const t0 = 1_000_000_000;
  let s = await tryFirst.recordSeen("cf:1A", t0);
  assert.equal(s.firstSeen, t0);
  assert.equal(s.spentMs, 0);
  s = await tryFirst.tick("cf:1A", t0 + 5000);
  s = await tryFirst.tick("cf:1A", t0 + 10000);
  assert.equal(s.spentMs, 10000);
  // Throttled background tab: a minute between ticks still counts.
  s = await tryFirst.tick("cf:1A", t0 + 70000);
  assert.equal(s.spentMs, 70000);
  // Closed it, came back the next day: the gap isn't counted, the earlier time is kept.
  const nextDay = t0 + 24 * 60 * MIN;
  s = await tryFirst.recordSeen("cf:1A", nextDay);
  assert.equal(s.spentMs, 70000);
  assert.equal(s.firstSeen, t0, "first visit kept");
  s = await tryFirst.tick("cf:1A", nextDay + 30000);
  assert.equal(s.spentMs, 100000);
  assert.equal(data.tryFirst["cf:1A"].a, 100000);
});

test("clock: two tabs of one problem don't double-count", async () => {
  storageMock();
  const t0 = 2_000_000_000;
  await tryFirst.recordSeen("lc:two-sum", t0);
  // Both tabs tick every 5 s, offset by 2.5 s.
  let s;
  for (let i = 1; i <= 12; i += 1) {
    await tryFirst.tick("lc:two-sum", t0 + i * 5000 - 2500);
    s = await tryFirst.tick("lc:two-sum", t0 + i * 5000);
  }
  assert.equal(s.spentMs, 60000);
});

test("clock: pause stops it, resume continues; live time adds the part since the last tick", async () => {
  storageMock();
  const t0 = 3_000_000_000;
  await tryFirst.recordSeen("x:1", t0);
  let s = await tryFirst.setPaused("x:1", true, t0 + 30000);
  assert.equal(s.paused, true);
  assert.equal(s.spentMs, 30000);
  s = await tryFirst.tick("x:1", t0 + 90000);
  assert.equal(s.spentMs, 30000, "paused: nothing added");
  assert.equal(tryFirst.liveSpentMs(s, t0 + 100000), 30000);
  s = await tryFirst.setPaused("x:1", false, t0 + 100000);
  assert.equal(s.paused, false);
  assert.equal(tryFirst.liveSpentMs(s, t0 + 104000), 34000);
  assert.equal(tryFirst.liveSpentMs(s, t0 + 100000 + 10 * MIN), 30000, "a long silence isn't counted");
});

test("help used and unlocking are remembered; old entries are pruned by last use", async () => {
  const data = storageMock();
  await tryFirst.recordSeen("cf:1A", 100);
  await tryFirst.recordAsk("cf:1A", "hints", 200);
  let s = await tryFirst.recordAsk("cf:1A", "hints", 300);
  s = await tryFirst.recordAsk("cf:1A", "debug", 400);
  assert.deepEqual(s.modes, { hints: 2, debug: 1 });
  await tryFirst.markUnlocked("cf:1A", 500);
  s = await tryFirst.recordSeen("cf:1A", 999);
  assert.equal(s.unlocked, true);
  assert.equal(data.tryFirst["cf:1A"].u, true);

  const many = Object.fromEntries(Array.from({ length: 510 }, (_, i) => [`k${i}`, { t: 0, l: i }]));
  const pruned = tryFirst.prune(many);
  assert.equal(Object.keys(pruned).length, tryFirst.MAX_ENTRIES);
  assert.ok(pruned.k509 && !pruned.k0, "keeps the most recently used");
});

test("without storage the lock still works for this page view", async () => {
  globalThis.chrome = undefined;
  const s = await tryFirst.recordSeen("x:1", 42);
  assert.equal(s.firstSeen, 42);
  assert.equal(s.unlocked, false);
});

// ---- Contest checks ----

const cfDoc = (signedIn) =>
  new JSDOM(
    `<div class="lang-chooser">${signedIn ? '<a href="/profile/alice">alice</a>' : "<a href='/enter'>Enter</a>"}</div>`,
    { url: "https://codeforces.com/contest/2000/problem/C" }
  ).window.document;

// The background answers CONTEST_STATUS; here it's stubbed.
const withContestStatus = async (status, fn) => {
  const NS = globalThis.CPSidekick;
  NS.MSG = NS.MSG || { CONTEST_STATUS: "CP_SIDEKICK_CONTEST_STATUS" };
  const prev = NS.sendMessage;
  NS.sendMessage = async () => status;
  try {
    await fn();
  } finally {
    NS.sendMessage = prev;
  }
};

test("Codeforces: live, unknown (fails closed), and running virtual participation", async () => {
  const url = "https://codeforces.com/contest/2000/problem/C";
  const now = 1_700_000_000_000;
  const virtualSubs = (start) => async () => ({
    json: async () => ({
      status: "OK",
      result: [{ contestId: 2000, author: { participantType: "VIRTUAL", startTimeSeconds: start } }]
    })
  });

  await withContestStatus({ live: true, known: true }, async () => {
    assert.equal(await codeforces.liveContest(cfDoc(true), url), "live");
  });
  await withContestStatus({ live: false, known: false }, async () => {
    assert.equal(await codeforces.liveContest(cfDoc(true), url), "unknown");
  });
  await withContestStatus({ live: false, known: true, durationSeconds: 7200 }, async () => {
    const started = now / 1000 - 600; // 10 minutes into a 2-hour virtual contest
    assert.equal(await codeforces.liveContest(cfDoc(true), url, { fetchImpl: virtualSubs(started), now }), "virtual");
    const finished = now / 1000 - 8000;
    assert.equal(await codeforces.liveContest(cfDoc(true), url, { fetchImpl: virtualSubs(finished), now }), false);
    assert.equal(await codeforces.liveContest(cfDoc(false), url, { fetchImpl: virtualSubs(started), now }), false, "signed out");
    const broken = async () => {
      throw new Error("offline");
    };
    assert.equal(await codeforces.liveContest(cfDoc(true), url, { fetchImpl: broken, now }), false, "best effort");
    // Virtual contests only run on /contest/ URLs.
    assert.equal(
      await codeforces.liveContest(cfDoc(true), "https://codeforces.com/problemset/problem/2000/C", { fetchImpl: virtualSubs(started), now }),
      false
    );
  });
});

test("AtCoder: no contest times on the page means unknown", async () => {
  const doc = (script) => new JSDOM(`<script>${script}</script>`).window.document;
  assert.equal(await atcoder.liveContest(doc("")), "unknown");
  const start = new Date(Date.now() - 60000).toISOString();
  const end = new Date(Date.now() + 3600000).toISOString();
  assert.equal(
    await atcoder.liveContest(doc(`var startTime = moment("${start}"); var endTime = moment("${end}");`)),
    "live"
  );
});
