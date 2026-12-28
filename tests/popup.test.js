// Settings popup: palette contrast (read from the shared src/shared/ui.css) and behaviour (jsdom).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "src", "shared", "ui.css"), "utf8").replace(/\r\n/g, "\n");
const popupCss = fs.readFileSync(path.join(root, "popup", "popup.css"), "utf8");

// ---- Palette contrast ----

const tokensIn = (block) =>
  Object.fromEntries(Array.from(block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)).map((m) => [m[1], m[2]]));

const lightBlock = css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)"));
const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
const darkBlock = css.slice(darkStart, css.indexOf("}\n}", darkStart));
const light = tokensIn(lightBlock);
const dark = { ...light, ...tokensIn(darkBlock) };

const luminance = (hex) => {
  const ch = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

for (const [name, t] of Object.entries({ light, dark })) {
  test(`${name} palette: text meets WCAG AA (4.5:1)`, () => {
    const pairs = [
      ["text", "bg"],
      ["text", "surface"],
      ["muted", "bg"],
      ["muted", "surface"],
      ["accent", "bg"], // links, ghost button, focus ring
      ["on-accent", "accent"], // selected tiles, preview button
      ["on-accent", "accent-strong"],
      ["amber-text", "amber-bg"], // "needs you" banners
      ["ok", "bg"],
      ["error", "bg"]
    ];
    for (const [fg, bg] of pairs) {
      assert.ok(t[fg] && t[bg], `${name}: --${fg} and --${bg} exist`);
      const ratio = contrast(t[fg], t[bg]);
      assert.ok(ratio >= 4.5, `${name}: --${fg} on --${bg} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} palette: control borders meet 3:1`, () => {
    for (const bg of ["bg", "surface"]) {
      const ratio = contrast(t.line, t[bg]);
      assert.ok(ratio >= 3, `${name}: --line on --${bg} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test("popup corners are subtle: 4px or less", () => {
  assert.match(css, /--radius:\s*4px/);
  for (const m of (css + popupCss).matchAll(/border-radius:\s*([^;]+);/g)) {
    const value = m[1].trim();
    if (value === "var(--radius)") continue;
    assert.ok(/^\d+px$/.test(value) && parseInt(value, 10) <= 4, `border-radius ${value}`);
  }
});

// ---- Behaviour ----

const loadPopup = async (stored = {}, { shortcut = "Alt+K", search = "" } = {}) => {
  const html = fs.readFileSync(path.join(root, "popup", "popup.html"), "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const dom = new JSDOM(html, { url: `https://ext.test/popup/popup.html${search}`, runScripts: "outside-only" });
  const { window } = dom;
  const saved = { ...stored };
  window.chrome = {
    runtime: { lastError: undefined },
    storage: {
      sync: {
        get: (defaults, cb) => cb({ ...defaults, ...saved }),
        set: (patch, cb) => {
          Object.assign(saved, patch);
          cb();
        }
      },
      onChanged: { addListener() {} }
    },
    commands: { getAll: (cb) => cb([{ name: "ask-sidekick", shortcut }]) },
    tabs: { create: (props) => (window.__opened = props.url) }
  };
  for (const file of ["src/shared/providers.js", "src/promptBuilder.js", "src/shared/settings.js", "popup/popup.js"]) {
    window.eval(fs.readFileSync(path.join(root, file), "utf8"));
  }
  await window.CPSidekick._popupReady;
  const doc = window.document;
  const pick = (name, value) => {
    const input = doc.querySelector(`input[name=${name}][value=${value}]`);
    input.checked = true;
    input.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  return { window, doc, saved, pick };
};

test("popup: 6 mode tiles, 4 AI choices, preview and description follow the selection", async () => {
  const { doc, saved, pick } = await loadPopup({ mode: "hints", provider: "claude" });
  assert.equal(doc.querySelectorAll("#modes .choice").length, 6);
  assert.deepEqual(
    Array.from(doc.querySelectorAll("#providers .choice")).map((c) => c.textContent),
    ["ChatGPT", "Claude", "Gemini", "Google"]
  );
  assert.equal(doc.getElementById("preview").textContent, "Hint · Claude");
  assert.match(doc.getElementById("modeDesc").textContent, /Small nudges/);

  pick("mode", "debug");
  assert.equal(doc.getElementById("preview").textContent, "Debug · Claude");
  assert.match(doc.getElementById("modeDesc").textContent, /Finds the bug/);
  assert.equal(saved.mode, "debug");
});

test("popup: attach is active for Hint, Debug and Refine only", async () => {
  const { doc, pick } = await loadPopup({ mode: "understand" });
  assert.equal(doc.getElementById("attachSubmission").disabled, true);
  assert.equal(doc.getElementById("attachRow").classList.contains("disabled"), true);
  pick("mode", "hints");
  assert.equal(doc.getElementById("attachSubmission").disabled, false);
  assert.match(doc.getElementById("attachNote").textContent, /latest attempt/);
  pick("mode", "intuition");
  assert.equal(doc.getElementById("attachSubmission").disabled, true);
  pick("mode", "refine");
  assert.equal(doc.getElementById("attachSubmission").disabled, false);
});

test("popup: Google disables auto-send and shows its note", async () => {
  const { doc, pick } = await loadPopup({ mode: "hints", provider: "chatgpt" });
  assert.equal(doc.getElementById("autoSend").disabled, false);
  assert.equal(doc.getElementById("providerNote").hidden, true);
  pick("provider", "google");
  assert.equal(doc.getElementById("autoSend").disabled, true);
  assert.equal(doc.getElementById("providerNote").hidden, false);
  assert.match(doc.getElementById("autoSendNote").textContent, /Google runs right away/);
});

test("popup: shortcut shown when set; 'Set one' opens the shortcuts page when not", async () => {
  const set = await loadPopup({}, { shortcut: "Alt+K" });
  assert.equal(set.doc.querySelector("#shortcutState kbd").textContent, "Alt+K");
  assert.equal(set.doc.getElementById("shortcutButton").textContent, "Change");

  const unset = await loadPopup({}, { shortcut: "" });
  assert.equal(unset.doc.getElementById("shortcutButton").textContent, "Set one");
  assert.equal(unset.doc.getElementById("shortcutNote").hidden, false);
  unset.doc.getElementById("shortcutButton").click();
  assert.equal(unset.window.__opened, "chrome://extensions/shortcuts");
});

test("popup: legacy saved mode shows as its replacement", async () => {
  const { doc } = await loadPopup({ mode: "socratic" });
  assert.equal(doc.querySelector("input[name=mode]:checked").value, "hints");
});

test("welcome tab shows the steps", async () => {
  const { doc } = await loadPopup({}, { search: "?welcome=1" });
  assert.equal(doc.getElementById("welcome").hidden, false);
  assert.ok(doc.body.classList.contains("tab"));
});

test("popup: Solution unlocks by time (minutes field) or by first submission; no 'off'", async () => {
  const { window, doc, saved } = await loadPopup();
  const rule = doc.getElementById("solutionUnlock");
  const minutes = doc.getElementById("solutionLockMinutes");
  const field = doc.getElementById("lockMinutesField");
  const change = (el, value) => {
    el.value = value;
    el.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  assert.deepEqual(Array.from(rule.options).map((o) => o.value), ["time", "submit"]);
  assert.equal(rule.value, "time");
  assert.equal(minutes.value, "20");
  assert.equal(field.hidden, false);

  change(minutes, "45");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(saved.solutionLockMinutes, 45);
  change(minutes, "0");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(saved.solutionLockMinutes, 1, "clamped");
  assert.equal(minutes.value, "1");

  change(rule, "submit");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(saved.solutionUnlock, "submit");
  assert.equal(field.hidden, true);
  assert.match(doc.getElementById("unlockLine").title, /CSES, CodeChef and USACO/);
});
