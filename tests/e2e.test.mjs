import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ROOT, readJson, withReferenceServer, launchBrowser, openReference, getState,
  resetOverview, oracleElevation, stageScreenshot, decodePng, changedPixels,
  findPickPoint, pngSize,
} from "./helpers.mjs";
import path from "node:path";

const expected = readJson("verifier/expected.json");
const tokens = readJson("input/design-tokens.json");
const landmarks = readJson("input/landmarks.json").landmarks;
const terrain = readJson("input/terrain.json");

const landmarkWorld = (grid) => [
  ((grid[0] - (terrain.width - 1) / 2) * terrain.cellSize),
  terrain.heights[grid[1]][grid[0]],
  ((grid[1] - (terrain.height - 1) / 2) * terrain.cellSize),
];

test("Yunji relief map reference — browser acceptance", { timeout: 300000 }, async (t) => {
  await withReferenceServer(async (server) => {
    const browser = await launchBrowser();
    try {
      const { page, errors, requests } = await openReference(browser, server.url);
      const origin = new URL(server.url).origin;
      const stage = await page.locator("#stage").boundingBox();

      await t.test("P1/P2 boot: four-part package data loads offline, zero console errors", async () => {
        const state = await getState(page);
        assert.equal(state.version, "1.0.0");
        assert.deepEqual(state.view.target, [0, 850, 0]);
        assert.equal(state.view.azimuthDeg, 25);
        assert.equal(state.view.polarDeg, 55);
        assert.equal(state.view.distance, 10000);
        assert.equal(state.viewPreset, "overview");
        assert.deepEqual(state.layers, { contours: true, hillshade: true, labels: true });
        assert.equal(state.contourInterval, 100);
        assert.equal(state.landmarks, 5);
        assert.equal(state.caption, tokens.postcard.defaultCaption);
        assert.equal(state.probe, null);
        assert.equal(state.contours.levelsCount, expected.contours["100"].levels.length);
        assert.equal(state.contours.segments, expected.contours["100"].segments);
        assert.equal(state.contours.indexSegments, expected.contours["100"].indexSegments);
        assert.ok(state.scaleBar && state.scaleBar.label === "1 km");
        assert.ok(Number.isFinite(state.northAngleDeg));
        assert.equal(await page.title(), "云脊·立体地形图台");
        assert.equal(await page.locator("#terrain-canvas").count(), 1);
        assert.equal(await page.locator("#labels .landmark").count(), 5);
        assert.equal(await page.locator("#landmark-list .landmark-item").count(), 5);
        assert.equal(await page.locator("#legend .legend-item").count(), 8);
        assert.deepEqual(await page.locator("#labels .landmark").allTextContents(),
          landmarks.map((landmark) => landmark.name));
        assert.ok(requests.length >= 9);
        assert.ok(requests.every((url) => url.startsWith(`${origin}/`)), "all requests must be local");
        assert.deepEqual(errors, []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      });

      await t.test("V1/V2 initial frame: terrain is rendered, inside the viewport and colour-banded", async () => {
        const corners = await page.evaluate(() => {
          const result = [];
          for (const [i, j] of [[0, 0], [128, 0], [0, 128], [128, 128]]) {
            result.push(window.__YUNJI__.gridToScreen(i, j));
          }
          return result;
        });
        for (const corner of corners) {
          assert.equal(corner.visible, true, "terrain corner should be in view");
            assert.ok(corner.x >= 0 && corner.x <= stage.width);
            assert.ok(corner.y >= 0 && corner.y <= stage.height);
        }
        const shot = decodePng(await stageScreenshot(page));
        let nonBackground = 0;
        const unique = new Set();
        for (let offset = 0; offset < shot.data.length; offset += 4) {
          const r = shot.data[offset];
          const g = shot.data[offset + 1];
          const b = shot.data[offset + 2];
          unique.add((r << 16) | (g << 8) | b);
          if (Math.max(Math.abs(r - 245), Math.abs(g - 241), Math.abs(b - 231)) > 18) nonBackground += 1;
        }
        assert.ok(unique.size > 150, `expected a rendered relief, got ${unique.size} distinct colours`);
        assert.ok(nonBackground > shot.width * shot.height * 0.18, "terrain should cover a substantial part of the stage");
        const swatchColors = await page.locator("#legend .swatch").evaluateAll(
          (nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor),
        );
        assert.equal(swatchColors.length, 8);
        assert.notEqual(swatchColors[0], swatchColors[7]);
      });

      await t.test("V5/F6 landmark labels track their projected terrain points", async () => {
        await resetOverview(page);
        const positions = await page.evaluate(() => {
          const stageElement = document.getElementById("stage").getBoundingClientRect();
          return [...document.querySelectorAll("#labels .landmark")].map((button) => {
            const dot = document.querySelector(`#labels .landmark-dot[data-landmark="${button.dataset.landmark}"]`);
            const buttonRect = button.getBoundingClientRect();
            const dotRect = dot.getBoundingClientRect();
            return {
              id: button.dataset.landmark,
              hidden: button.hidden,
              dotX: dotRect.left - stageElement.left + dotRect.width / 2,
              dotY: dotRect.top - stageElement.top + dotRect.height / 2,
              chipCenterX: buttonRect.left - stageElement.left + buttonRect.width / 2,
              chipBottom: buttonRect.top - stageElement.top + buttonRect.height,
              chipLeft: buttonRect.left - stageElement.left,
              chipRight: buttonRect.right - stageElement.left,
              chipTop: buttonRect.top - stageElement.top,
            };
          });
        });
        assert.equal(positions.length, 5);
        for (const position of positions) {
          assert.equal(position.hidden, false);
          const landmark = landmarks.find((row) => row.id === position.id);
          const screen = await page.evaluate(
            ([i, j]) => window.__YUNJI__.gridToScreen(i, j), landmark.grid,
          );
          assert.ok(Math.abs(position.dotX - screen.x) < 2.5, `${position.id} dot x`);
          assert.ok(Math.abs(position.dotY - screen.y) < 2.5, `${position.id} dot y`);
          assert.ok(Math.abs(position.chipCenterX - screen.x) < 2.5, `${position.id} chip x`);
          // A decluttered label may be lifted above its default 18 px offset.
          assert.ok(position.chipBottom <= screen.y - 17, `${position.id} chip y`);
        }
        for (let a = 0; a < positions.length; a += 1) {
          for (let b = a + 1; b < positions.length; b += 1) {
            const one = positions[a];
            const two = positions[b];
            const separated = one.chipRight <= two.chipLeft + 1
              || two.chipRight <= one.chipLeft + 1
              || one.chipBottom <= two.chipTop + 1
              || two.chipBottom <= one.chipTop + 1;
            assert.ok(separated, `labels overlap: ${one.id} / ${two.id}`);
          }
        }
      });

      await t.test("Q1/Q2/F4 terrain probe: click reads the oracle elevation, in 0.1 m", async () => {
        await resetOverview(page);
        const pick = await findPickPoint(page);
        await page.mouse.click(pick.x, pick.y);
        await page.waitForFunction(() => window.__YUNJI__.getState().probe !== null);
        const state = await getState(page);
        assert.ok(Math.abs(state.probe.grid[0] - pick.i) < 0.6, "probe column near click target");
        assert.ok(Math.abs(state.probe.grid[1] - pick.j) < 0.6, "probe row near click target");
        const oracle = oracleElevation(state.probe.grid[0], state.probe.grid[1]);
        assert.ok(Math.abs(state.probe.elevation - oracle) < 0.3, "probe elevation vs oracle");
        assert.equal(await page.locator("#readout-value").textContent(),
          `${state.probe.elevation.toFixed(1)} m`);
        assert.match(await page.locator("#readout-grid").textContent(), /^格点 \d+\.\d \/ \d+\.\d$/);
      });

      await t.test("F2 orbit, pan and zoom change the camera without creating a probe", async () => {
        await resetOverview(page);
        const pick = await findPickPoint(page);
        await page.mouse.click(pick.x, pick.y);
        await page.waitForFunction(() => window.__YUNJI__.getState().probe !== null);
        const before = await getState(page);
        await page.mouse.move(pick.x, pick.y);
        await page.mouse.down();
        await page.mouse.move(pick.x + 70, pick.y + 24, { steps: 6 });
        await page.mouse.up();
        await page.waitForTimeout(200);
        const orbit = await getState(page);
        assert.notEqual(orbit.view.azimuthDeg, before.view.azimuthDeg);
        assert.ok(Math.abs(orbit.northAngleDeg - before.northAngleDeg) > 0.1, "north arrow follows the camera");
        assert.ok(Math.abs(orbit.probe.elevation - before.probe.elevation) < 1e-9);
        assert.ok(orbit.probe.grid[0] === before.probe.grid[0]);

        await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
        await page.mouse.wheel(0, -260);
        await page.waitForTimeout(200);
        const zoomed = await getState(page);
        assert.ok(zoomed.view.distance < orbit.view.distance);

        await page.keyboard.down("Shift");
        await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
        await page.mouse.down();
        await page.mouse.move(stage.x + stage.width / 2 + 60, stage.y + stage.height / 2 + 20, { steps: 5 });
        await page.mouse.up();
        await page.keyboard.up("Shift");
        await page.waitForTimeout(200);
        const panned = await getState(page);
        assert.ok(
          Math.abs(panned.view.target[0] - zoomed.view.target[0]) > 1
          || Math.abs(panned.view.target[2] - zoomed.view.target[2]) > 1,
          "Shift-drag should pan the target",
        );
        assert.deepEqual(panned.probe, zoomed.probe);
        await resetOverview(page);
      });

      await t.test("F2 touch: one-finger rotate and two-finger pinch work on a touch context", async () => {
        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: true,
        });
        const touchPage = await context.newPage();
        const touchErrors = [];
        touchPage.on("console", (message) => {
          if (message.type() === "error") touchErrors.push(message.text());
        });
        touchPage.on("pageerror", (error) => touchErrors.push(error.message));
        try {
          await touchPage.goto(`${server.url}/reference/`, { waitUntil: "load" });
          await touchPage.waitForFunction(() => window.__YUNJI__?.ready === true);
          await touchPage.waitForTimeout(400);
          const stageRect = await touchPage.locator("#stage").boundingBox();
          const pick = await touchPage.evaluate(() => {
            const stageElement = document.getElementById("stage").getBoundingClientRect();
            for (const [i, j] of [[90, 70], [100, 80], [20, 80], [70, 20], [110, 60], [20, 60]]) {
              const screen = window.__YUNJI__.gridToScreen(i, j);
              const element = document.elementFromPoint(
                stageElement.left + screen.x, stageElement.top + screen.y,
              );
              if (element && element.id === "terrain-canvas") {
                return { x: stageElement.left + screen.x, y: stageElement.top + screen.y };
              }
            }
            return null;
          });
          assert.ok(pick, "touch test needs a clear canvas point");
          const client = await context.newCDPSession(touchPage);
          await client.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
          const before = await getState(touchPage);
          await client.send("Input.dispatchTouchEvent", {
            type: "touchStart", touchPoints: [{ x: pick.x, y: pick.y, id: 1 }],
          });
          for (let step = 1; step <= 5; step += 1) {
            await client.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [{ x: pick.x + step * 12, y: pick.y + step * 4, id: 1 }],
            });
          }
          await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await touchPage.waitForTimeout(300);
          const rotated = await getState(touchPage);
          assert.notEqual(rotated.view.azimuthDeg, before.view.azimuthDeg, "one-finger drag should rotate");
          assert.equal(rotated.probe, null, "a touch drag must not create a probe");

          await client.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x: pick.x - 40, y: pick.y, id: 1 }, { x: pick.x + 40, y: pick.y, id: 2 }],
          });
          for (let step = 1; step <= 6; step += 1) {
            await client.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [
                { x: pick.x - 40 - step * 8, y: pick.y, id: 1 },
                { x: pick.x + 40 + step * 8, y: pick.y, id: 2 },
              ],
            });
          }
          await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
          await touchPage.waitForTimeout(300);
          const pinched = await getState(touchPage);
          assert.ok(pinched.view.distance < rotated.view.distance, "pinch-out should zoom in");
          assert.deepEqual(touchErrors, []);
          assert.ok(stageRect.width > 800);
        } finally {
          await context.close();
        }
      });

      await t.test("F8 keyboard: arrows orbit, = zooms and Home returns to the overview", async () => {
        await resetOverview(page);
        await page.locator("#terrain-canvas").focus();
        const before = await getState(page);
        await page.keyboard.press("ArrowLeft");
        await page.waitForTimeout(150);
        const rotated = await getState(page);
        assert.ok(Math.abs(rotated.view.azimuthDeg - before.view.azimuthDeg) > 1);
        await page.keyboard.press("=");
        await page.waitForTimeout(150);
        const zoomed = await getState(page);
        assert.ok(zoomed.view.distance < rotated.view.distance);
        await page.keyboard.press("Home");
        await page.waitForTimeout(200);
        const home = await getState(page);
        assert.equal(home.viewPreset, "overview");
        assert.deepEqual(home.view.target, [0, 850, 0]);
      });

      await t.test("F3 view presets and reset move to the documented targets", async () => {
        await resetOverview(page);
        await page.click('[data-preset="peak"]');
        await page.waitForFunction(() => window.__YUNJI__.getState().viewPreset === "peak");
        const peak = await getState(page);
        const peakWorld = landmarkWorld(landmarks.find((row) => row.id === "wanghai").grid);
        assert.ok(Math.abs(peak.view.target[0] - peakWorld[0]) < 0.2);
        assert.ok(Math.abs(peak.view.target[1] - peakWorld[1]) < 0.2);
        assert.ok(Math.abs(peak.view.target[2] - peakWorld[2]) < 0.2);
        assert.equal(peak.view.distance, 2800);
        assert.equal(await page.locator("[data-preset='peak']").getAttribute("aria-pressed"), "true");
        await page.waitForTimeout(200);
        const peakState = await getState(page);
        const peakMetersPerPixel = 2 * peakState.view.distance
          * Math.tan((20 * Math.PI) / 180) / stage.height;
        assert.ok(
          Math.abs(peakState.scaleBar.pixels - peakState.scaleBar.meters / peakMetersPerPixel) < 0.4,
          "scale bar follows the peak camera distance",
        );
        assert.equal(await page.locator("#scale-label").textContent(), peakState.scaleBar.label);

        await page.click('[data-preset="valley"]');
        await page.waitForFunction(() => window.__YUNJI__.getState().viewPreset === "valley");
        const valley = await getState(page);
        const valleyWorld = landmarkWorld(landmarks.find((row) => row.id === "dieshi").grid);
        assert.ok(Math.abs(valley.view.target[0] - valleyWorld[0]) < 0.2);
        assert.ok(Math.abs(valley.view.target[2] - valleyWorld[2]) < 0.2);
        assert.equal(valley.view.distance, 2600);
        await resetOverview(page);
        const reset = await getState(page);
        assert.equal(reset.selectedLandmark, null);
        assert.deepEqual(reset.view.target, [0, 850, 0]);
        const resetMetersPerPixel = 2 * reset.view.distance
          * Math.tan((20 * Math.PI) / 180) / stage.height;
        assert.ok(
          Math.abs(reset.scaleBar.pixels - reset.scaleBar.meters / resetMetersPerPixel) < 0.4,
          "scale bar follows the overview distance",
        );
        const cssWidth = await page.locator("#scale-line").evaluate((node) => Number.parseFloat(node.style.width));
        assert.ok(Math.abs(cssWidth - reset.scaleBar.pixels) < 0.3);
        assert.equal(await page.locator("#scale-label").textContent(), reset.scaleBar.label);
      });

      await t.test("F5/F6 landmark buttons and the panel list select the same feature", async () => {
        await resetOverview(page);
        await page.locator('#labels .landmark[data-landmark="wanghai"]').click();
        await page.waitForFunction(() => window.__YUNJI__.getState().selectedLandmark === "wanghai");
        const selected = await getState(page);
        assert.equal(selected.viewPreset, null);
        const peakWorld = landmarkWorld(landmarks.find((row) => row.id === "wanghai").grid);
        assert.ok(Math.abs(selected.view.target[0] - peakWorld[0]) < 0.2);
        assert.equal(await page.locator('#labels .landmark[data-landmark="wanghai"]').getAttribute("class"),
          "landmark is-selected");
        assert.equal(await page.locator('#landmark-list [data-landmark="wanghai"]').getAttribute("class"),
          "landmark-item is-selected");

        await page.locator('#landmark-list [data-landmark="qiyun"]').click();
        await page.waitForFunction(() => window.__YUNJI__.getState().selectedLandmark === "qiyun");
        const qiyun = await getState(page);
        const qiyunWorld = landmarkWorld(landmarks.find((row) => row.id === "qiyun").grid);
        assert.ok(Math.abs(qiyun.view.target[0] - qiyunWorld[0]) < 0.2);
        assert.ok(Math.abs(qiyun.view.target[2] - qiyunWorld[2]) < 0.2);

        await resetOverview(page);
        await page.click("#toggle-labels");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.labels === false);
        assert.equal(await page.locator("#labels .landmark:visible").count(), 0);
        assert.equal(await page.locator("#landmark-list .landmark-item").count(), 5);
        await page.locator('#landmark-list [data-landmark="dieshi"]').click();
        await page.waitForFunction(() => window.__YUNJI__.getState().selectedLandmark === "dieshi");
        await page.click("#toggle-labels");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.labels === true);
        await resetOverview(page);
      });

      await t.test("F5 layer toggles change the rendered frame and their aria state", async () => {
        await resetOverview(page);
        const before = await stageScreenshot(page);
        const area = decodePng(before).width * decodePng(before).height;

        await page.click("#toggle-hillshade");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.hillshade === false);
        await page.waitForTimeout(300);
        const noShade = await stageScreenshot(page);
        const shadeDiff = changedPixels(before, noShade, 12);
        assert.ok(shadeDiff > area * 0.03, `hillshade diff ${shadeDiff}/${area}`);
        assert.equal(await page.locator("#toggle-hillshade").getAttribute("aria-pressed"), "false");
        await page.click("#toggle-hillshade");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.hillshade === true);

        const withShade = await stageScreenshot(page);
        await page.click("#toggle-contours");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.contours === false);
        await page.waitForTimeout(300);
        const noContours = await stageScreenshot(page);
        const contourDiff = changedPixels(withShade, noContours, 12);
        assert.ok(contourDiff > area * 0.002, `contour diff ${contourDiff}/${area}`);
        assert.equal(await page.locator("#toggle-contours").getAttribute("aria-pressed"), "false");
        await page.click("#toggle-contours");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.contours === true);

        await page.click("#toggle-labels");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.labels === false);
        assert.equal(await page.locator("#labels .landmark:visible").count(), 0);
        assert.equal(await page.locator("#toggle-labels").getAttribute("aria-pressed"), "false");
        await page.click("#toggle-labels");
        await page.waitForFunction(() => window.__YUNJI__.getState().layers.labels === true);
        await resetOverview(page);
      });

      await t.test("Q3/Q4 contour interval rebuilds the mesh against the oracle", async () => {
        await resetOverview(page);
        for (const interval of [50, 200, 100]) {
          await page.selectOption("#contour-interval", String(interval));
          await page.waitForFunction(
            (value) => window.__YUNJI__.getState().contourInterval === value, interval,
          );
          const state = await getState(page);
          const want = expected.contours[String(interval)];
          assert.deepEqual(state.contours.levels, want.levels, `levels ${interval}`);
          assert.deepEqual(state.contours.indexLevels, want.indexLevels, `index levels ${interval}`);
          assert.equal(state.contours.segments, want.segments, `segments ${interval}`);
          assert.equal(state.contours.indexSegments, want.indexSegments, `index segments ${interval}`);
        }
        await page.waitForTimeout(200);
      });

      await t.test("F7 caption enforces 24 code points, falls back to the default, and is untrusted text", async () => {
        const original = await page.locator("#caption").inputValue();
        await page.fill("#caption", "这是一段超过二十四个字的题记用来测试截断逻辑是否正确处理");
        assert.equal(Array.from(await page.locator("#caption").inputValue()).length, 24);
        assert.equal(Array.from((await getState(page)).caption).length, 24);
        await page.fill("#caption", "");
        assert.equal((await getState(page)).caption, tokens.postcard.defaultCaption);
        await page.evaluate(() => {
          const input = document.getElementById("caption");
          input.value = "😀".repeat(25);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        assert.equal(Array.from(await page.locator("#caption").inputValue()).length, 24);
        assert.equal(Array.from((await getState(page)).caption).length, 24);
        await page.fill("#caption", "<b>山脊</b>");
        assert.equal(await page.locator("#caption").inputValue(), "<b>山脊</b>");
        assert.equal((await getState(page)).caption, "<b>山脊</b>");
        assert.equal(await page.locator("#export-status").textContent(), "导出会保留当前视角、题记与图层。");
        await page.fill("#caption", original);
        assert.equal((await getState(page)).caption, tokens.postcard.defaultCaption);
      });

      await t.test("Q7/F7 postcard: 1600×1000 PNG, current state, legend, caption and download", async () => {
        await resetOverview(page);
        await page.fill("#caption", tokens.postcard.defaultCaption);
        await page.selectOption("#contour-interval", "100");
        await page.waitForTimeout(250);
        const dataUrl1 = await page.evaluate(() => window.__YUNJI__.exportPostcard());
        const buffer1 = Buffer.from(dataUrl1.split(",")[1], "base64");
        assert.equal(buffer1.slice(0, 8).toString("hex"), "89504e470d0a1a0a");
        assert.deepEqual(pngSize(buffer1), { width: 1600, height: 1000 });
        assert.ok(buffer1.length > 100000, `postcard image is too small: ${buffer1.length}`);
        const meta = await page.evaluate(() => window.__YUNJI__.getPostcardMeta());
        assert.equal(meta.width, 1600);
        assert.equal(meta.height, 1000);
        assert.equal(meta.title, tokens.postcard.title);
        assert.equal(meta.subtitle, tokens.postcard.subtitle);
        assert.equal(meta.caption, tokens.postcard.defaultCaption);
        assert.equal(meta.contourInterval, 100);
        assert.equal(meta.landmarkCount, 5);
        assert.equal(meta.viewPreset, "overview");
        assert.deepEqual(meta.legend.map((row) => row.label), expected.legend);
        assert.deepEqual(meta.legend.map((row) => row.color), tokens.terrain.bandColors);
        assert.deepEqual(meta.layers, { contours: true, hillshade: true, labels: true });

        const dataUrl2 = await page.evaluate(() => window.__YUNJI__.exportPostcard());
        assert.equal(dataUrl2, dataUrl1, "same state should export identical bytes");

        await page.click('[data-preset="peak"]');
        await page.waitForFunction(() => window.__YUNJI__.getState().viewPreset === "peak");
        const peakUrl = await page.evaluate(() => window.__YUNJI__.exportPostcard());
        const peakBuffer = Buffer.from(peakUrl.split(",")[1], "base64");
        const peakMeta = await page.evaluate(() => window.__YUNJI__.getPostcardMeta());
        assert.equal(peakMeta.viewPreset, "peak");
        assert.ok(changedPixels(buffer1, peakBuffer, 12) > 100000, "export should reflect the current view");

        await resetOverview(page);
        await page.fill("#caption", tokens.postcard.defaultCaption);
        await page.waitForTimeout(200);
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.click("#btn-export"),
        ]);
        assert.equal(download.suggestedFilename(), "yunji-postcard.png");
        const downloadPath = path.join(ROOT, "test-results");
        const saved = await download.path();
        const downloaded = readFileSync(saved);
        assert.deepEqual(pngSize(downloaded), { width: 1600, height: 1000 });
        const afterDownload = await page.evaluate(() => window.__YUNJI__.exportPostcard());
        assert.equal(downloaded.toString("base64"), afterDownload.split(",")[1], "download matches the API image");
        assert.ok(downloadPath);
        assert.equal(await page.locator("#export-status").textContent(),
          "已生成 1600×1000 明信片（yunji-postcard.png）。");
      });

      await t.test("F9 mobile 390×844: no horizontal overflow, terrain in view, export available", async () => {
        const mobile = await openReference(browser, server.url, { viewport: { width: 390, height: 844 } });
        try {
          const layout = await mobile.page.evaluate(() => {
            const stageElement = document.getElementById("stage").getBoundingClientRect();
            const panel = document.querySelector(".panel").getBoundingClientRect();
            return {
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              stage: { x: stageElement.x, y: stageElement.y, width: stageElement.width, height: stageElement.height },
              panel: { x: panel.x, y: panel.y, width: panel.width, height: panel.height },
              labels: document.querySelectorAll("#labels .landmark").length,
              legend: document.querySelectorAll("#legend .legend-item").length,
              corners: [[0, 0], [128, 0], [0, 128], [128, 128]].map(([i, j]) => window.__YUNJI__.gridToScreen(i, j)),
              labelBoxes: [...document.querySelectorAll("#labels .landmark")].map((node) => {
                const box = node.getBoundingClientRect();
                return { id: node.dataset.landmark, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
              }),
            };
          });
          assert.ok(layout.scrollWidth <= layout.innerWidth + 1);
          assert.ok(layout.stage.height > 250, `mobile stage height ${layout.stage.height}`);
          assert.ok(layout.panel.y >= layout.stage.y + layout.stage.height - 1, "panel should sit below the stage");
          assert.equal(layout.labels, 5);
          assert.equal(layout.legend, 8);
          for (const corner of layout.corners) {
            assert.equal(corner.visible, true);
            assert.ok(corner.x >= 0 && corner.x <= layout.stage.width);
            assert.ok(corner.y >= 0 && corner.y <= layout.stage.height);
          }
          for (let a = 0; a < layout.labelBoxes.length; a += 1) {
            for (let b = a + 1; b < layout.labelBoxes.length; b += 1) {
              const one = layout.labelBoxes[a];
              const two = layout.labelBoxes[b];
              const separated = one.right <= two.left + 1
                || two.right <= one.left + 1
                || one.bottom <= two.top + 1
                || two.bottom <= one.top + 1;
              assert.ok(separated, `mobile labels overlap: ${one.id} / ${two.id}`);
            }
          }
          await mobile.page.locator("#btn-export").scrollIntoViewIfNeeded();
          const [download] = await Promise.all([
            mobile.page.waitForEvent("download"),
            mobile.page.click("#btn-export"),
          ]);
          assert.equal(download.suggestedFilename(), "yunji-postcard.png");
          const buffer = readFileSync(await download.path());
          assert.deepEqual(pngSize(buffer), { width: 1600, height: 1000 });
          const url = await mobile.page.evaluate(() => window.__YUNJI__.exportPostcard());
          assert.deepEqual(pngSize(Buffer.from(url.split(",")[1], "base64")), { width: 1600, height: 1000 });
          assert.deepEqual(mobile.errors, []);
        } finally {
          await mobile.page.close();
        }
      });

      await t.test("S1 no external requests and no runtime errors after the whole suite", async () => {
        assert.ok(requests.every((url) => url.startsWith(`${origin}/`)));
        assert.deepEqual(errors, []);
        assert.ok(!requests.some((url) => url.includes("googleapis") || url.includes("cdn")));
      });
    } finally {
      await browser.close();
    }
  });
});
