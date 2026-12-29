#!/usr/bin/env node
/**
 * Regenerate the machine-checkable evidence under evidence/:
 * oracle, generator check, unit/browser tests, screenshots, identify + env.
 *
 *   npm run collect
 *
 * CHROME_PATH (or the usual Chrome/Edge locations) is used by the browser
 * steps. No network access is made by the checks themselves.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, findChrome } from "../tests/helpers.mjs";

const EVIDENCE = path.join(ROOT, "evidence");
mkdirSync(EVIDENCE, { recursive: true });

const python = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
const chrome = findChrome();
const steps = [
  { name: "oracle.txt", command: `${python} verifier/oracle.py`, args: ["verifier/oracle.py"] },
  { name: "generator-check.txt", command: `${python} input/generate_terrain.py --check`, args: ["input/generate_terrain.py", "--check"] },
  { name: "hash-inputs.txt", command: `${python} scripts/hash-inputs.py`, args: ["scripts/hash-inputs.py"] },
  { name: "unit.txt", command: "node --test tests/unit.test.mjs", args: ["--test", "tests/unit.test.mjs"] },
  { name: "e2e.txt", command: "node --test tests/e2e.test.mjs", args: ["--test", "tests/e2e.test.mjs"] },
  { name: "capture.txt", command: "node scripts/capture-screenshots.mjs", args: ["scripts/capture-screenshots.mjs"] },
  { name: "identify.json", command: `${python} identify.py --json`, args: ["identify.py", "--json"] },
];

let failed = false;
for (const step of steps) {
  const started = Date.now();
  const result = spawnSync(step.args[0].endsWith(".py") ? python : process.execPath, step.args, {
    cwd: ROOT,
    env: { ...process.env, CHROME_PATH: chrome },
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 600000,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  writeFileSync(
    path.join(EVIDENCE, step.name),
    step.name.endsWith(".json")
      ? (result.stdout ?? "")
      : `$ ${step.command}\n# exit=${result.status ?? "null"} elapsed=${((Date.now() - started) / 1000).toFixed(1)}s\n\n${output}`,
    "utf8",
  );
  console.log(`${result.status === 0 ? "OK" : "FAIL"} ${step.name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  if (result.status !== 0) failed = true;
}

const envLines = [
  `generatedAt: ${new Date().toISOString()}`,
  `platform: ${process.platform} ${os.release()} ${os.arch()}`,
  `node: ${process.version}`,
  `python: ${python}`,
  `chrome: local CHROME_PATH or auto-detected (version below)`,
];
for (const [label, args] of [
  ["npm", ["--version"]],
  ["python", ["--version"]],
  ["chrome", ["--version"]],
]) {
  const executable = label === "chrome"
    ? chrome
    : label === "python"
      ? python
      : process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(executable, args, {
    encoding: "utf8", timeout: 30000, shell: label === "npm" && process.platform === "win32",
  });
  envLines.push(`${label} version: ${(result.stdout || result.stderr || "unknown").trim()}`);
}
envLines.push(`PYTHON=${python}`);
writeFileSync(path.join(EVIDENCE, "env.txt"), envLines.join("\n") + "\n", "utf8");

const skipped = new Set(["node_modules", ".git", ".tmp", "test-results", "playwright-report", "evidence", "__pycache__"]);
const hashLines = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (skipped.has(entry.name)) continue;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute);
    else if (entry.isFile()) {
      const relative = path.relative(ROOT, absolute).split(path.sep).join("/");
      const digest = createHash("sha256").update(readFileSync(absolute)).digest("hex");
      hashLines.push(`${digest}  ${relative}`);
    }
  }
};
walk(ROOT);
writeFileSync(
  path.join(EVIDENCE, "sha256sums.txt"),
  `${hashLines.join("\n")}\n`,
  "utf8",
);

const identify = spawnSync(python, ["identify.py"], { cwd: ROOT, encoding: "utf8" });
writeFileSync(path.join(EVIDENCE, "identify.txt"), identify.stdout ?? "", "utf8");

console.log(`wrote ${steps.length + 3} evidence files; ${hashLines.length} tracked-file hashes`);
process.exit(failed ? 1 : 0);
