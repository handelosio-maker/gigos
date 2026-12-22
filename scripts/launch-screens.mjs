// Launch screenshots (1440x900 @2x) of the demo app (:3314) and the portal (:3315).
// Start both first: npm run demo · python3 -m http.server 3315 -d bb-portal

import { chromium } from "playwright-core";
import { readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
const cache = path.join(homedir(), "Library/Caches/ms-playwright");
const dir = readdirSync(cache).find(d => d.startsWith("chromium_headless_shell")) ?? readdirSync(cache).find(d => d.startsWith("chromium"));
const exe = path.join(cache, dir, "chrome-headless-shell-mac-arm64/chrome-headless-shell");
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const shots = [
  ["01-discover", "http://localhost:3314/triage"],
  ["02-command", "http://localhost:3314/command"],
  ["03-board", "http://localhost:3314/pipeline"],
  ["04-studio", "http://localhost:3314/studio"],
  ["05-insights", "http://localhost:3314/analytics"],
  ["06-inbox", "http://localhost:3314/inbox-sync"],
  ["07-setup", "http://localhost:3314/setup?step=market"],
  ["portal-1-find", "http://localhost:3315/?step=find"],
  ["portal-2-proposal", "http://localhost:3315/?step=proposal"],
  ["portal-3-track", "http://localhost:3315/?step=track"],
  ["portal-4-connection", "http://localhost:3315/?step=connection"],
];
for (const [name, url] of shots) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 60000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `launch/screens/gigos_${name}.png` });
  console.log("shot", name);
}
await browser.close();
