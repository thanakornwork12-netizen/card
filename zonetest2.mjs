import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 950 } });
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => console.log("console:", m.type(), m.text()));

await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });
await page.click('button[data-mode="ai"]');
await page.waitForSelector("#hand .card");

async function zoneCount() {
  return page.evaluate(() => document.querySelectorAll("#selfLanes .lane-slot:first-child .mcard").length);
}

async function findCostZeroUid() {
  return page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("#hand .card.monster-card"));
    const c = cards.find((el) => el.querySelector(".cost")?.textContent.trim() === "0");
    return c ? c.dataset.uid : null;
  });
}

for (let round = 0; round < 2; round++) {
  let uid = await findCostZeroUid();
  let attempts = 0;
  while (!uid && attempts < 10) {
    const disabled = await page.evaluate(() => document.querySelector("#endTurnBtn").disabled);
    if (disabled) {
      console.log("  endTurnBtn disabled before click, waiting up to 8s...");
      await page.waitForSelector("#endTurnBtn:not([disabled])", { timeout: 8000 }).catch(() => console.log("  !! still disabled after 8s wait"));
    }
    const dbg = await page.evaluate(() => {
      const s = (window).__debugState;
      return s ? { active: s.active, turn: s.turn, pendingEnter: s.pendingEnter, over: s.over } : null;
    });
    console.log("  state snapshot:", JSON.stringify(dbg));
    await page.click("#endTurnBtn", { timeout: 8000 }).catch((e) => console.log("  !! click failed:", e.message));
    await page.waitForTimeout(2200);
    uid = await findCostZeroUid();
    attempts++;
  }
  console.log(`round ${round}: found uid=${uid}, endTurn attempts=${attempts}`);
  if (!uid) continue;

  const before = await zoneCount();
  await page.click(`.card[data-uid="${uid}"]`);
  await page.waitForTimeout(150);
  const selectedNow = await page.evaluate((u) => !!document.querySelector(`.card[data-uid="${u}"].selected`), uid);
  console.log(`  card selected after click: ${selectedNow}`);
  await page.click("#selfLanes .lane-slot:first-child");
  await page.waitForTimeout(300);
  const after = await zoneCount();
  console.log(`  zone count before=${before} after=${after}`);
}

await page.screenshot({ path: "/private/tmp/claude-501/-Users-macthanakorn-Documents-card/1d50b681-3e5f-47fb-a5e8-072945fe7bbc/scratchpad/zone-controlled.png" });
await browser.close();
