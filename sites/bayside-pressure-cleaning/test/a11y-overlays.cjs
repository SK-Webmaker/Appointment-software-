// axe-core on every step of the booking sheet, and with the mobile menu open.
const { launch, TARGET } = require("./pw.cjs");
const fs = require("fs");
(async () => {
  const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  const b = await launch();
  const page = await b.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(TARGET, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  let bad = 0;
  const run = async (label) => {
    await page.addScriptTag({ content: axe });
    const v = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`));
    bad += v.length;
    console.log(`${label}: ${v.length ? "\n  " + v.join("\n  ") : "no violations"}`);
  };
  await page.locator("header").getByRole("button", { name: "Free quote", exact: true }).click();
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#sheet-title") });
  await dialog.waitFor();
  for (let i = 0; i < 8; i++) {
    const kind = await dialog.locator("[data-step-kind]").first().getAttribute("data-step-kind");
    if (kind === "choose") {
      const groups = dialog.locator("[data-group]");
      for (let g = 0; g < (await groups.count()); g++) await groups.nth(g).getByRole("radio").first().click();
    } else if (kind === "when") {
      await dialog.locator("[data-day]:not([disabled])").first().click();
      await page.waitForTimeout(200);
      await dialog.locator("[data-time]").first().click();
    }
    await page.waitForTimeout(300);
    await run(`booking sheet open (${kind})`);
    if (kind === "details") break;
    await dialog.locator("[data-next]").click();
    await page.waitForTimeout(400);
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.waitForTimeout(900);
  await run("mobile menu open");
  await b.close();
  process.exit(bad ? 1 : 0);
})();
