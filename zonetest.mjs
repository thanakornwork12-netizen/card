import { chromium } from "playwright";

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 950 } });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

const shot = (name) =>
  page.screenshot({ path: `/private/tmp/claude-501/-Users-macthanakorn-Documents-card/1d50b681-3e5f-47fb-a5e8-072945fe7bbc/scratchpad/${name}.png` });

await page.goto("http://localhost:5173/", { waitUntil: "networkidle" });
await page.click('button[data-mode="ai"]');
await page.waitForSelector("#hand .card");

// Play two size-1 vanilla (cost 0) monsters into the same zone to test stacking.
let placed = 0;
for (let i = 0; i < 15 && placed < 2; i++) {
  const uid = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("#hand .card.monster-card"));
    const c = cards.find((el) => el.querySelector(".cost")?.textContent.trim() === "0");
    return c ? c.dataset.uid : null;
  });
  if (!uid) {
    await page.click("#endTurnBtn");
    await page.waitForTimeout(2200);
    continue;
  }
  await page.click(`.card[data-uid="${uid}"]`);
  await page.waitForTimeout(50);
  await page.click("#selfLanes .lane-slot:first-child");
  await page.waitForTimeout(250);
  placed++;
}
console.log("vanilla monsters placed:", placed);

await shot("zone-01-stacked");

const zoneInfo = await page.evaluate(() => {
  const badge = document.querySelector("#selfLanes .lane-slot:first-child .zone-size-badge");
  const count = document.querySelectorAll("#selfLanes .lane-slot:first-child .mcard").length;
  return { badgeText: badge?.textContent, monsterCount: count };
});
console.log("Zone stacking result:", JSON.stringify(zoneInfo));

// Test boltFace targeting via center zone
let boltUid = null;
for (let i = 0; i < 10 && !boltUid; i++) {
  boltUid = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("#hand .card"));
    const c = cards.find((el) => el.querySelector(".cname")?.textContent === "ฟ้าคำรณ" && !el.classList.contains("unaffordable"));
    return c ? c.dataset.uid : null;
  });
  if (!boltUid) {
    const disabled = await page.evaluate(() => document.querySelector("#endTurnBtn").disabled);
    if (disabled) break;
    await page.click("#endTurnBtn");
    await page.waitForTimeout(2200);
  }
}
console.log("Bolt card affordable & found:", !!boltUid);
if (boltUid) {
  const lifeBefore = await page.evaluate(() => document.querySelector("#oppBar")?.textContent?.match(/\d+\/\d+/)?.[0]);
  await page.click(`.card[data-uid="${boltUid}"]`);
  await page.waitForTimeout(50);
  // click a NON-center opp lane first -- should NOT fire
  await page.click('#oppLanes .lane-slot[data-lane="0"]');
  await page.waitForTimeout(100);
  const lifeAfterWrongClick = await page.evaluate(() => document.querySelector("#oppBar")?.textContent?.match(/\d+\/\d+/)?.[0]);
  // now click center -- should fire
  await page.click('#oppLanes .lane-slot[data-lane="1"]');
  await page.waitForTimeout(150);
  const lifeAfterCenterClick = await page.evaluate(() => document.querySelector("#oppBar")?.textContent?.match(/\d+\/\d+/)?.[0]);
  console.log("life before:", lifeBefore, "| after wrong lane (should be same):", lifeAfterWrongClick, "| after center click (should drop):", lifeAfterCenterClick);
}

await shot("zone-02-after-bolt");
console.log("ERRORS:", JSON.stringify(errors));
await browser.close();
