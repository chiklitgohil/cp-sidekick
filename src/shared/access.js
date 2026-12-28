// Site access for the judges. Browsers can leave the extension without access to a
// judge it declares: Firefox doesn't grant hosts added in an update (cses.fi and
// codechef.com came in 1.2.0, usaco.org in 1.5.1), and Chrome/Edge users can set site access to "On click".
// Then the button only appears after clicking the toolbar icon. This finds those
// judges, so the popup and settings page can offer a one-click "Allow", and the
// toolbar icon can show a "!".
(function () {
  const NS = (globalThis.CPSidekick = globalThis.CPSidekick || {});

  const JUDGES = Object.freeze([
    { name: "Codeforces", origins: ["https://codeforces.com/*", "https://*.codeforces.com/*"] },
    { name: "AtCoder", origins: ["https://atcoder.jp/*"] },
    { name: "LeetCode", origins: ["https://leetcode.com/*"] },
    { name: "CSES", origins: ["https://cses.fi/*"] },
    { name: "CodeChef", origins: ["https://www.codechef.com/*"] },
    { name: "USACO", origins: ["https://usaco.org/*"] }
  ]);

  const api = () => globalThis.chrome?.permissions || null;

  const contains = (origins) =>
    new Promise((resolve) => {
      const permissions = api();
      if (!permissions?.contains) return resolve(true);
      try {
        permissions.contains({ origins }, (granted) => resolve(globalThis.chrome?.runtime?.lastError ? true : Boolean(granted)));
      } catch (_error) {
        resolve(true);
      }
    });

  // Judges the extension can't run on right now.
  const missingJudges = async () => {
    const checks = await Promise.all(JUDGES.map(async (judge) => ((await contains(judge.origins)) ? null : judge)));
    return checks.filter(Boolean);
  };

  // Must run in a click handler (browsers only allow permission requests from a user action).
  const requestJudges = (judges) =>
    new Promise((resolve) => {
      const permissions = api();
      if (!permissions?.request) return resolve(false);
      try {
        permissions.request({ origins: judges.flatMap((j) => j.origins) }, (granted) =>
          resolve(!globalThis.chrome?.runtime?.lastError && Boolean(granted))
        );
      } catch (_error) {
        resolve(false);
      }
    });

  const names = (judges) => {
    const list = judges.map((j) => j.name);
    return list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
  };

  // A banner in container: "CP Sidekick can't run on CSES yet. [Allow]". Hidden when
  // nothing is missing.
  const mountBanner = async (container) => {
    const missing = await missingJudges();
    container.hidden = !missing.length;
    if (!missing.length) return missing;
    container.replaceChildren();
    const text = document.createElement("span");
    text.textContent = `Not allowed on ${names(missing)} yet, so the button won't show there.`;
    const allow = document.createElement("button");
    allow.type = "button";
    allow.textContent = "Allow";
    allow.addEventListener("click", async () => {
      const granted = await requestJudges(missing);
      text.textContent = granted
        ? `Allowed ✓ Reload any open ${names(missing)} page to see the button.`
        : "Not allowed. You can also allow it in your browser's extension settings (Site access / Permissions).";
      if (granted) allow.remove();
    });
    container.append(text, allow);
    return missing;
  };

  NS.access = { JUDGES, missingJudges, requestJudges, mountBanner, names };

  if (typeof module !== "undefined") module.exports = NS.access;
})();
