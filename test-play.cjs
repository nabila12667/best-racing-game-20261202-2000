// Playwright smoke test for APEX RUSH.
// Loads out/index.html, asserts zero page errors and zero failed requests,
// plays the game with real keyboard input, and writes 4 screenshots (1280x800)
// to screenshots/: title, gameplay, nitro, game-over.
// Run: node test-play.cjs   (uses playwright-core + the cached Chromium build)
const { chromium } = require("/home/hatch/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = __dirname;
const OUT = path.join(ROOT, "out", "index.html");
const SHOTS = path.join(ROOT, "screenshots");
const CHROME = "/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const errors = [];
  const failedReqs = [];
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ["--autoplay-policy=no-user-gesture-required", "--no-sandbox"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("requestfailed", (r) => failedReqs.push(r.url() + " :: " + (r.failure() || {}).errorText));

  await page.goto("file://" + OUT);
  await sleep(1200);

  const apex = () => page.evaluate(() => ({
    state: window.__apex.state,
    speed: window.__apex.speed,
    score: window.__apex.score,
    distance: window.__apex.distance,
    timeLeft: window.__apex.timeLeft,
    stage: window.__apex.stage,
    nitro: window.__apex.nitro,
    overtakes: window.__apex.overtakes,
    nearMisses: window.__apex.nearMisses,
  }));

  // 1 — title screen
  let s = await apex();
  console.log("title:", JSON.stringify(s));
  if (s.state !== "title") throw new Error("expected title state, got " + s.state);
  await page.screenshot({ path: path.join(SHOTS, "01-title.png") });

  // start the race with real keyboard input
  await page.keyboard.press("Enter");
  await sleep(3600); // 3-2-1-GO countdown
  s = await apex();
  console.log("after countdown:", JSON.stringify(s));
  if (s.state !== "race") throw new Error("expected race state, got " + s.state);

  // 2 — gameplay: accelerate, steer in short bursts, stay on the road
  await page.keyboard.down("ArrowUp");
  await sleep(2500);
  await page.keyboard.down("ArrowLeft");
  await sleep(320);
  await page.keyboard.up("ArrowLeft");
  await page.keyboard.down("ArrowRight");
  await sleep(320);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.down("ArrowLeft");
  await sleep(160);
  await page.keyboard.up("ArrowLeft");
  s = await apex();
  console.log("gameplay:", JSON.stringify(s));
  if (s.speed <= 0) throw new Error("car did not accelerate");
  if (s.distance <= 0) throw new Error("car did not move");
  if (s.timeLeft >= 62) throw new Error("clock did not tick down");
  await page.screenshot({ path: path.join(SHOTS, "02-gameplay.png") });

  // 3 — nitro boost: hold Space, keep accelerating
  await page.keyboard.down("Space");
  await sleep(2500);
  s = await apex();
  console.log("nitro:", JSON.stringify(s));
  if (s.nitro >= 100) throw new Error("nitro meter did not drain while boosting");
  await page.screenshot({ path: path.join(SHOTS, "03-nitro.png") });
  await page.keyboard.up("Space");

  // keep driving a bit more to build score / possibly overtake traffic
  await sleep(4000);
  s = await apex();
  console.log("late race:", JSON.stringify(s));
  if (s.score <= 0) throw new Error("score did not increase");
  if (s.overtakes <= 0) throw new Error("no overtakes registered");
  await page.keyboard.up("ArrowUp");

  // 4 — force time-up via the test hook, verify game over + restart
  await page.evaluate(() => window.__apex.setTimeLeft(0.5));
  await sleep(1500);
  s = await apex();
  console.log("gameover:", JSON.stringify(s));
  if (s.state !== "gameover") throw new Error("expected gameover state, got " + s.state);
  await page.screenshot({ path: path.join(SHOTS, "04-gameover.png") });

  // restart works
  await page.keyboard.press("Enter");
  await sleep(3600);
  s = await apex();
  console.log("restart:", JSON.stringify(s));
  if (s.state !== "race") throw new Error("restart failed, got " + s.state);
  if (s.score !== 0 && s.distance > 500) throw new Error("restart did not reset the run");

  await browser.close();

  console.log("page errors: " + errors.length);
  errors.forEach((e) => console.log("  ERR " + e));
  console.log("failed requests: " + failedReqs.length);
  failedReqs.forEach((e) => console.log("  REQ " + e));
  if (errors.length > 0) throw new Error("page errors found");
  if (failedReqs.length > 0) throw new Error("failed requests found");
  console.log("PLAYWRIGHT PASS — 0 page errors, 0 failed requests");
})().catch((e) => {
  console.error("PLAYWRIGHT FAIL: " + e.message);
  process.exit(1);
});
