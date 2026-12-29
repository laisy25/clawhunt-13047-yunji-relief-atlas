import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  bilinear, bandIndex, buildContours, legendBands, clamp,
} from "../reference/src/terrain-core.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (relative) => JSON.parse(readFileSync(path.join(ROOT, relative), "utf8"));

const terrain = readJson("input/terrain.json");
const landmarksDoc = readJson("input/landmarks.json");
const tokens = readJson("input/design-tokens.json");
const expected = readJson("verifier/expected.json");
const { heights, width: W, height: H } = terrain;
const cell = terrain.cellSize;
const lo = terrain.min;
const hi = terrain.max;

test("DEM metadata is internally consistent and matches the independent oracle", () => {
  assert.equal(W, 129);
  assert.equal(H, 129);
  assert.equal(cell, 40);
  assert.equal(terrain.unit, "m");
  assert.equal(terrain.seed, 4046);
  assert.equal(heights.length, H);
  assert.ok(heights.every((row) => row.length === W));
  const flat = heights.flat();
  assert.equal(Math.round(Math.min(...flat) * 10) / 10, lo);
  assert.equal(Math.round(Math.max(...flat) * 10) / 10, hi);
  const mean = Math.round((flat.reduce((sum, value) => sum + value, 0) / flat.length) * 10) / 10;
  assert.equal(terrain.mean, mean);
  assert.equal(lo, expected.terrain.min);
  assert.equal(hi, expected.terrain.max);
  assert.equal(mean, expected.terrain.mean);
  assert.equal(expected.landmarks.length, 5);
});

test("landmarks are unique, in bounds, and their elevations equal the DEM", () => {
  const ids = new Set();
  for (const landmark of landmarksDoc.landmarks) {
    assert.ok(!ids.has(landmark.id), `duplicate id ${landmark.id}`);
    ids.add(landmark.id);
    const [i, j] = landmark.grid;
    assert.ok(Number.isInteger(i) && Number.isInteger(j));
    assert.ok(i >= 0 && i < W && j >= 0 && j < H);
    assert.equal(landmark.elevation, heights[j][i]);
    const oracle = expected.landmarks.find((row) => row.id === landmark.id);
    assert.ok(oracle, `oracle missing ${landmark.id}`);
    assert.deepEqual(oracle.grid, landmark.grid);
    assert.equal(oracle.elevation, landmark.elevation);
  }
  assert.deepEqual(
    landmarksDoc.landmarks.map((row) => row.kind),
    ["peak", "peak", "saddle", "valley", "viewpoint"],
  );
  assert.equal(landmarksDoc.landmarks[0].elevation, hi);
});

test("bilinear sampling clamps, hits raw grid values, averages cells, and matches oracle samples", () => {
  assert.equal(bilinear(heights, W, H, 0, 0), heights[0][0]);
  assert.equal(bilinear(heights, W, H, W - 1, H - 1), heights[H - 1][W - 1]);
  assert.equal(bilinear(heights, W, H, 39, 43), heights[43][39]);
  assert.equal(bilinear(heights, W, H, -5, -5), heights[0][0]);
  assert.equal(bilinear(heights, W, H, 500, 500), heights[H - 1][W - 1]);
  const middle = bilinear(heights, W, H, 64.5, 64.5);
  const expectedMiddle = (
    heights[64][64] + heights[64][65] + heights[65][64] + heights[65][65]
  ) / 4;
  assert.ok(Math.abs(middle - expectedMiddle) < 1e-9);
  for (const sample of expected.samples) {
    const value = bilinear(heights, W, H, sample.grid[0], sample.grid[1]);
    assert.ok(Math.abs(value - sample.elevation) < 0.001, `sample ${sample.grid}`);
  }
});

test("hypsometric bands cover the full range and the legend labels match the oracle", () => {
  const bounds = tokens.terrain.bandUpperBounds;
  assert.equal(bounds.length + 1, tokens.terrain.bandColors.length);
  assert.equal(bandIndex(lo, bounds), 0);
  assert.equal(bandIndex(hi, bounds), bounds.length);
  assert.equal(bandIndex(bounds[0] - 0.01, bounds), 0);
  assert.equal(bandIndex(bounds[0], bounds), 1);
  for (let index = 0; index < bounds.length; index += 1) {
    assert.equal(bandIndex((bounds[index] + (bounds[index + 1] ?? hi + 1)) / 2, bounds), index + 1);
  }
  const labels = legendBands(bounds, lo, hi).map((band) => band.label);
  assert.deepEqual(labels, expected.legend);
  assert.equal(labels[0], "269–500 m");
  assert.equal(labels.at(-1), "1650–1730 m");
});

test("contour levels, index levels and segment counts match the independent oracle", () => {
  for (const interval of tokens.contour.options) {
    const result = buildContours(heights, W, H, cell, interval, tokens.contour.indexEveryLines);
    const want = expected.contours[String(interval)];
    assert.deepEqual(result.levels, want.levels, `levels at ${interval} m`);
    assert.deepEqual(result.indexLevels, want.indexLevels, `index levels at ${interval} m`);
    assert.equal(result.segmentCount, want.segments, `segments at ${interval} m`);
    assert.equal(result.indexSegmentCount, want.indexSegments, `index segments at ${interval} m`);
    assert.equal(result.normalSegmentCount + result.indexSegmentCount, result.segmentCount);
    assert.equal(result.normalPositions.length, result.normalSegmentCount * 6);
    assert.equal(result.indexPositions.length, result.indexSegmentCount * 6);
    assert.equal(result.levels.length, want.levels.length);
    for (const level of result.indexLevels) {
      assert.equal(level % (interval * tokens.contour.indexEveryLines), 0);
    }
  }
});

test("contour geometry is finite, inside the tile, level-flat and deterministic", () => {
  const first = buildContours(heights, W, H, cell, 100, 5);
  const second = buildContours(heights, W, H, cell, 100, 5);
  assert.deepEqual(Array.from(first.normalPositions), Array.from(second.normalPositions));
  assert.deepEqual(Array.from(first.indexPositions), Array.from(second.indexPositions));
  const half = ((W - 1) * cell) / 2;
  for (const [positions, expectedLevels] of [
    [first.normalPositions, first.levels.filter((level) => level % 500 !== 0)],
    [first.indexPositions, first.indexLevels],
  ]) {
    assert.ok(positions.length > 0);
    for (let offset = 0; offset < positions.length; offset += 6) {
      const [ax, ay, az, bx, by, bz] = positions.slice(offset, offset + 6);
      assert.ok([ax, ay, az, bx, by, bz].every(Number.isFinite));
      assert.equal(ay, by);
      assert.ok(expectedLevels.includes(ay), `unexpected contour level ${ay}`);
      assert.ok(Math.abs(ax) <= half + 1e-6 && Math.abs(az) <= half + 1e-6);
      assert.ok(Math.abs(bx) <= half + 1e-6 && Math.abs(bz) <= half + 1e-6);
    }
  }
});

test("camera, contour and postcard tokens stay inside their documented ranges", () => {
  assert.deepEqual(tokens.contour.options, [50, 100, 200]);
  assert.equal(tokens.contour.interval, 100);
  assert.equal(tokens.contour.indexEveryLines, 5);
  assert.ok(tokens.contour.options.includes(tokens.contour.interval));
  assert.equal(tokens.postcard.width, 1600);
  assert.equal(tokens.postcard.height, 1000);
  assert.ok(tokens.postcard.maxCaptionChars >= 1);
  const views = tokens.camera.views;
  for (const name of ["overview", "peak", "valley"]) {
    assert.ok(views[name], `missing view ${name}`);
    assert.ok(views[name].azimuthDeg >= -180 && views[name].azimuthDeg <= 180);
    assert.ok(views[name].polarDeg >= tokens.camera.minPolarDeg);
    assert.ok(views[name].polarDeg <= tokens.camera.maxPolarDeg);
    assert.ok(views[name].distance >= tokens.camera.minDistance);
    assert.ok(views[name].distance <= tokens.camera.maxDistance);
    if (views[name].targetLandmark) {
      assert.ok(landmarksDoc.landmarks.some((row) => row.id === views[name].targetLandmark));
    } else {
      assert.equal(views[name].target.length, 3);
    }
  }
});

test("clamp keeps orbit and zoom limits finite", () => {
  assert.equal(clamp(5, 1, 3), 3);
  assert.equal(clamp(-5, 1, 3), 1);
  assert.equal(clamp(2, 1, 3), 2);
});
