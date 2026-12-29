#!/usr/bin/env node
/**
 * Regenerate the target/reference images and the browser evidence screenshots.
 *
 *   npm run capture
 *
 * Requires the dev dependencies (npm install) and a local Chromium (CHROME_PATH
 * is honoured; the usual Chrome/Edge locations are auto-detected).
 */
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ROOT, launchBrowser, openReference, getState, resetOverview, findPickPoint,
  withReferenceServer,
} from "../tests/helpers.mjs";

const EVIDENCE = path.join(ROOT, "evidence", "screenshots");
const REFERENCE = path.join(ROOT, "input", "reference");

await mkdir(EVIDENCE, { recursive: true });
await mkdir(REFERENCE, { recursive: true });

await withReferenceServer(async (server) => {
  const browser = await launchBrowser();
  try {
    const { page, errors, requests } = await openReference(browser, server.url);
    const report = [];
    const snap = async (name, target) => {
      const file = path.join(EVIDENCE, name);
      await page.screenshot({ path: file, type: "png" });
      if (target) await copyFile(file, path.join(REFERENCE, name));
      report.push(`${name} <- ${page.url()}`);
    };

    await resetOverview(page);
    await snap("overview-1440.png", true);

    const pick = await findPickPoint(page);
    await page.mouse.click(pick.x, pick.y);
    await page.waitForFunction(() => window.__YUNJI__.getState().probe !== null);
    await page.waitForTimeout(250);
    await snap("probe-1440.png", true);

    await page.click('[data-preset="peak"]');
    await page.waitForFunction(() => window.__YUNJI__.getState().viewPreset === "peak");
    await page.waitForTimeout(250);
    await snap("peak-1440.png", true);

    await page.click('[data-preset="valley"]');
    await page.waitForFunction(() => window.__YUNJI__.getState().viewPreset === "valley");
    await page.waitForTimeout(250);
    await snap("valley-1440.png", false);

    await resetOverview(page);
    await page.fill("#caption", "把山脊寄给远方");
    await page.waitForTimeout(250);
    const dataUrl = await page.evaluate(() => window.__YUNJI__.exportPostcard());
    const postcard = Buffer.from(dataUrl.split(",")[1], "base64");
    const postcardPath = path.join(EVIDENCE, "postcard-1600.png");
    await writeFile(postcardPath, postcard);
    await copyFile(postcardPath, path.join(REFERENCE, "postcard-1600.png"));
    report.push("postcard-1600.png <- exportPostcard() at the overview");

    await writeFile(
      path.join(ROOT, "evidence", "console-network.txt"),
      [
        "Desktop 1440x900 reference run",
        `page: ${server.url}/reference/`,
        `requests (${requests.length}):`,
        ...requests.map((url) => `  ${url}`),
        `console/page errors: ${errors.length}`,
        ...errors.map((line) => `  ${line}`),
        "",
      ].join("\n"),
      "utf8",
    );

    await page.close();

    const mobile = await openReference(browser, server.url, { viewport: { width: 390, height: 844 } });
    await mobile.page.screenshot({ path: path.join(EVIDENCE, "mobile-390.png"), type: "png" });
    await copyFile(
      path.join(EVIDENCE, "mobile-390.png"),
      path.join(REFERENCE, "mobile-390.png"),
    );
    const mobileState = await getState(mobile.page);
    report.push(`mobile-390.png <- ${server.url}/reference/ (desktop overview distance ${mobileState.view.distance})`);
    await mobile.page.close();

    console.log(report.join("\n"));
  } finally {
    await browser.close();
  }
});
