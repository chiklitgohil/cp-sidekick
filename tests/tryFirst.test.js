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

test("remaining time: counts down from the first visit; off or unlocked means 0", () => {
  const now = 1_000_000;
  assert.equal(tryFirst.remainingMs({ firstSeen: now, minutes: 20, now }), 20 * 60000);
  assert.equal(tryFirst.remainingMs({ firstSeen: now - 5 * 60000, minutes: 20, now }), 15 * 60000);
  assert.equal(tryFirst.remainingMs({ firstSeen: now - 25 * 60000, minutes: 20, now }), 0);
  assert.equal(tryFirst.remainingMs({ firstSeen: now, minutes: 0, now }), 0);
  assert.equal(tryFirst.remainingMs({ firstSeen: now, minutes: 20, unlocked: true, now }), 0);
  assert.equal(tryFirst.remainingMs({ firstSeen: undefined, minutes: 10, now }), 10 * 60000, "not loaded yet: full lock");
  assert.equal(tryFirst.minutesLeft(61000), 2);
  assert.equal(tryFirst.minutesLeft(1000), 1);
});

test("first visit is recorded once; unlocking is remembered; old entries are pruned", async () => {
  const data = storageMock();
  assert.deepEqual(await tryFirst.recordSeen("cf:1A", 100), { firstSeen: 100, unlocked: false });
  assert.deepEqual(await tryFirst.recordSeen("cf:1A", 999), { firstSeen: 100, unlocked: false }, "first visit kept");
  await tryFirst.markUnlocked("cf:1A", 500);
  assert.deepEqual(await tryFirst.recordSeen("cf:1A", 999), { firstSeen: 100, unlocked: true });
  assert.deepEqual(data.tryFirst["cf:1A"], { t: 100, u: true });

  const many = Object.fromEntries(Array.from({ length: 510 }, (_, i) => [`k${i}`, { t: i }]));
  const pruned = tryFirst.prune(many);
  assert.equal(Object.keys(pruned).length, tryFirst.MAX_ENTRIES);
  assert.ok(pruned.k509 && !pruned.k0, "keeps the newest");
});

test("without storage the lock still works for this page view", async () => {
  globalThis.chrome = undefined;
  assert.deepEqual(await tryFirst.recordSeen("x:1", 42), { firstSeen: 42, unlocked: false });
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
