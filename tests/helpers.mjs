/**
 * Shared test helpers: browser discovery, server startup, oracle calls and
 * small PNG diff utilities. Kept out of the test bodies so the checks read
 * as acceptance statements rather than plumbing.
 */
import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { startServer } from "../tools/server.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const readJson = (relative) => JSON.parse(readFileSync(path.join(ROOT, relative), "utf8"));

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch {
      // ignore unreadable candidates
    }
  }
  return null;
}

export function findChrome() {
  const explicit = firstExisting([process.env.CHROME_PATH, process.env.CHROME_BIN]);
  if (explicit) return explicit;

  const platform = process.platform;
  const candidates = [];
  try {
    candidates.push(chromium.executablePath());
  } catch {
    // playwright-core may not know a cached browser
  }

  if (platform === "win32") {
    const env = process.env;
    candidates.push(
      path.join(env.PROGRAMFILES ?? "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(env.LOCALAPPDATA ?? "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(env.PROGRAMFILES ?? "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    );
    const cacheRoot = path.join(env.LOCALAPPDATA ?? "", "ms-playwright");
    if (existsSync(cacheRoot)) {
      for (const entry of readdirSync(cacheRoot).filter((name) => name.startsWith("chromium-")).sort().reverse()) {
        candidates.push(path.join(cacheRoot, entry, "chrome-win64", "chrome.exe"));
        candidates.push(path.join(cacheRoot, entry, "chrome-win", "chrome.exe"));
      }
    }
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    );
    const cacheRoot = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    if (existsSync(cacheRoot)) {
      for (const entry of readdirSync(cacheRoot).filter((name) => name.startsWith("chromium-")).sort().reverse()) {
        candidates.push(path.join(cacheRoot, entry, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"));
        candidates.push(path.join(cacheRoot, entry, "chrome-mac-arm64", "Chromium.app", "Contents", "MacOS", "Chromium"));
      }
    }
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
    );
    const cacheRoot = path.join(os.homedir(), ".cache", "ms-playwright");
    if (existsSync(cacheRoot)) {
      for (const entry of readdirSync(cacheRoot).filter((name) => name.startsWith("chromium-")).sort().reverse()) {
        candidates.push(path.join(cacheRoot, entry, "chrome-linux", "chrome"));
        candidates.push(path.join(cacheRoot, entry, "chrome-linux64", "chrome"));
      }
    }
  }

  const found = firstExisting(candidates);
  if (!found) {
    throw new Error(
      "找不到 Chrome/Chromium。请设置 CHROME_PATH（或 CHROME_BIN）指向本机浏览器可执行文件后再运行测试。",
    );
  }
  return found;
}

export async function launchBrowser() {
  return chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
      "--ignore-gpu-blocklist",
      "--hide-scrollbars",
    ],
  });
}

export async function withReferenceServer(callback) {
  const server = await startServer({ quiet: true });
  try {
    return await callback(server);
  } finally {
    await server.close();
  }
}

export async function openReference(browser, origin, { viewport = { width: 1440, height: 900 } } = {}) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
  const errors = [];
  const requests = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(`${origin}/reference/`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__YUNJI__?.ready === true, null, { timeout: 45000 });
  await page.waitForTimeout(350);
  return { page, errors, requests };
}

export async function getState(page) {
  return page.evaluate(() => window.__YUNJI__.getState());
}

export async function resetOverview(page) {
  await page.click("#btn-reset");
  await page.waitForFunction(() => {
    const state = window.__YUNJI__.getState();
    return state.viewPreset === "overview"
      && Math.abs(state.view.target[0]) < 0.01
      && Math.abs(state.view.target[1] - 850) < 0.01
      && Math.abs(state.view.target[2]) < 0.01;
  });
  await page.waitForTimeout(250);
}

export function pythonCommand() {
  return process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
}

export function oracleElevation(i, j) {
  const stdout = execFileSync(
    pythonCommand(),
    [path.join(ROOT, "verifier", "oracle.py"), "--at", String(i), String(j)],
    { cwd: ROOT, encoding: "utf8" },
  );
  return Number.parseFloat(stdout.trim());
}

export async function stageScreenshot(page) {
  return page.locator("#stage").screenshot({ type: "png" });
}

export function decodePng(buffer) {
  return PNG.sync.read(buffer);
}

export function changedPixels(bufferA, bufferB, threshold = 12) {
  const a = PNG.sync.read(bufferA);
  const b = PNG.sync.read(bufferB);
  if (a.width !== b.width || a.height !== b.height) return Number.POSITIVE_INFINITY;
  let count = 0;
  for (let offset = 0; offset < a.data.length; offset += 4) {
    const maxDelta = Math.max(
      Math.abs(a.data[offset] - b.data[offset]),
      Math.abs(a.data[offset + 1] - b.data[offset + 1]),
      Math.abs(a.data[offset + 2] - b.data[offset + 2]),
    );
    if (maxDelta > threshold) count += 1;
  }
  return count;
}

/** Find an integer grid point whose projected pixel actually hits the canvas. */
export async function findPickPoint(page) {
  const result = await page.evaluate(() => {
    const stage = document.getElementById("stage").getBoundingClientRect();
    const candidates = [
      [90, 70], [100, 80], [20, 80], [70, 20], [110, 60], [20, 60], [64, 80], [100, 100],
      [30, 100], [50, 30], [80, 90], [15, 40],
    ];
    for (const [i, j] of candidates) {
      const screen = window.__YUNJI__.gridToScreen(i, j);
      if (!screen.visible) continue;
      const element = document.elementFromPoint(stage.left + screen.x, stage.top + screen.y);
      if (element && element.id === "terrain-canvas") {
        return { i, j, x: stage.left + screen.x, y: stage.top + screen.y, screen };
      }
    }
    return null;
  });
  if (!result) throw new Error("找不到可点击的地形投影点");
  return result;
}

export function pngSize(buffer) {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}
