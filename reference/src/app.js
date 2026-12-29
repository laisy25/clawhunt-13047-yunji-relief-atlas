import * as THREE from "three";
import { bilinear, bandIndex, buildContours, legendBands, clamp } from "./terrain-core.js";

const $ = (selector, root = document) => root.querySelector(selector);

const stage = $("#stage");
const labelsLayer = $("#labels");
const northArrow = $("#north-arrow");
const scaleLine = $("#scale-line");
const scaleLabel = $("#scale-label");
const readoutValue = $("#readout-value");
const readoutGrid = $("#readout-grid");
const captionInput = $("#caption");
const exportStatus = $("#export-status");

async function fetchJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error(`无法加载 ${path}（HTTP ${response.status}）`);
  return response.json();
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function roundRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const characters = Array.from(text);
  while (characters.length > 0 && ctx.measureText(`${characters.join("")}…`).width > maxWidth) {
    characters.pop();
  }
  return `${characters.join("")}…`;
}

/**
 * Minimal declutter: labels keep the same x, but when their boxes would
 * overlap, later boxes are lifted above earlier ones. `items` need x, y,
 * width and height; chipTop/chipBottom are filled in. Both the DOM labels and
 * the postcard canvas use this routine so the layout stays consistent.
 */
function layoutLabelBoxes(items, pointGap = 18, gap = 5) {
  const placed = [];
  for (const item of [...items].sort((a, b) => (a.y - b.y) || (a.x - b.x))) {
    let bottom = item.y - pointGap;
    let top = bottom - item.height;
    let guard = 0;
    const overlaps = () => placed.some((box) => !(
      item.x + item.width / 2 <= box.left
      || item.x - item.width / 2 >= box.right
      || bottom <= box.top
      || top >= box.bottom
    ));
    while (guard < 12 && overlaps()) {
      bottom -= item.height + gap;
      top = bottom - item.height;
      guard += 1;
    }
    item.chipTop = top;
    item.chipBottom = bottom;
    placed.push({
      left: item.x - item.width / 2,
      right: item.x + item.width / 2,
      top,
      bottom,
    });
  }
  return items;
}

async function boot() {
  const [terrain, landmarksDoc, tokens] = await Promise.all([
    fetchJson("../input/terrain.json"),
    fetchJson("../input/landmarks.json"),
    fetchJson("../input/design-tokens.json"),
  ]);

  const n = terrain.width;
  const heights = terrain.heights;
  const cell = terrain.cellSize;
  const lo = terrain.min;
  const hi = terrain.max;
  const half = (n - 1) / 2;
  const worldX = (i) => (i - half) * cell;
  const worldZ = (j) => (j - half) * cell;
  const gridPoint = (i, j, h) => new THREE.Vector3(worldX(i), h, worldZ(j));
  const landmarks = landmarksDoc.landmarks;
  const landmarkWorld = new Map(
    landmarks.map((landmark) => [landmark.id, gridPoint(landmark.grid[0], landmark.grid[1], landmark.elevation)]),
  );
  const bands = legendBands(tokens.terrain.bandUpperBounds, lo, hi);

  // ------------------------------------------------------------------ scene
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(new THREE.Color(tokens.color.background), 1);
  renderer.domElement.id = "terrain-canvas";
  renderer.domElement.className = "terrain-canvas";
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute("role", "application");
  renderer.domElement.setAttribute(
    "aria-label",
    "云脊地形三维视图。拖动旋转，右键或按住 Shift 拖动平移，滚轮缩放，方向键可旋转和缩放，Home 回到全景。",
  );
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(tokens.color.background);

  const camera = new THREE.PerspectiveCamera(
    tokens.camera.fov, 1, tokens.camera.near, tokens.camera.far,
  );

  // ---------------------------------------------------------------- terrain
  const positions = new Float32Array(n * n * 3);
  const baseColors = new Float32Array(n * n * 3);
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  const color = new THREE.Color();
  let vertex = 0;
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const h = heights[j][i];
      positions[vertex * 3] = worldX(i);
      positions[vertex * 3 + 1] = h;
      positions[vertex * 3 + 2] = worldZ(j);
      color.set(tokens.terrain.bandColors[bandIndex(h, tokens.terrain.bandUpperBounds)]);
      baseColors[vertex * 3] = color.r;
      baseColors[vertex * 3 + 1] = color.g;
      baseColors[vertex * 3 + 2] = color.b;
      vertex += 1;
    }
  }
  let index = 0;
  for (let j = 0; j < n - 1; j += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n + 1;
      const d = a + n;
      indices[index] = a;
      indices[index + 1] = d;
      indices[index + 2] = b;
      indices[index + 3] = b;
      indices[index + 4] = d;
      indices[index + 5] = c;
      index += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(baseColors), 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const normals = geometry.getAttribute("normal");
  const colorAttribute = geometry.getAttribute("color");
  const sun = new THREE.Vector3(...tokens.terrain.hillshade.sunVector).normalize();
  const { ambient, diffuse } = tokens.terrain.hillshade;

  function paintTerrain(hillshadeOn) {
    for (let v = 0; v < n * n; v += 1) {
      let shade = 1;
      if (hillshadeOn) {
        const dot = Math.max(
          0,
          normals.getX(v) * sun.x + normals.getY(v) * sun.y + normals.getZ(v) * sun.z,
        );
        shade = ambient + diffuse * dot;
      }
      colorAttribute.setXYZ(
        v,
        baseColors[v * 3] * shade,
        baseColors[v * 3 + 1] * shade,
        baseColors[v * 3 + 2] * shade,
      );
    }
    colorAttribute.needsUpdate = true;
  }
  paintTerrain(true);

  const terrainMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  );
  terrainMesh.frustumCulled = false;
  scene.add(terrainMesh);

  // A relief model sits on a cream base plate with side walls, so the tile
  // reads as a physical museum model rather than a floating sheet.
  const baseY = lo - 220;
  const basePlate = new THREE.Mesh(
    new THREE.PlaneGeometry((n - 1) * cell + 340, (n - 1) * cell + 340),
    new THREE.MeshBasicMaterial({ color: tokens.color.terrainBase }),
  );
  basePlate.rotation.x = -Math.PI / 2;
  basePlate.position.y = baseY;
  scene.add(basePlate);

  {
    const skirtPositions = [];
    const skirtColors = [];
    const sideColor = (hex) => new THREE.Color(hex);
    const colorsBySide = {
      north: sideColor(tokens.color.terrainSkirt),
      south: sideColor("#D2C2A9"),
      east: sideColor("#BFAD92"),
      west: sideColor("#C3B298"),
    };
    const addQuad = (topA, topB, bottomA, bottomB, tint) => {
      for (const point of [topA, topB, bottomB, topA, bottomB, bottomA]) {
        skirtPositions.push(point.x, point.y, point.z);
        skirtColors.push(tint.r, tint.g, tint.b);
      }
    };
    for (let i = 0; i < n - 1; i += 1) {
      addQuad(
        gridPoint(i, 0, heights[0][i]),
        gridPoint(i + 1, 0, heights[0][i + 1]),
        new THREE.Vector3(worldX(i), baseY, worldZ(0)),
        new THREE.Vector3(worldX(i + 1), baseY, worldZ(0)),
        colorsBySide.north,
      );
      addQuad(
        gridPoint(i, n - 1, heights[n - 1][i]),
        gridPoint(i + 1, n - 1, heights[n - 1][i + 1]),
        new THREE.Vector3(worldX(i), baseY, worldZ(n - 1)),
        new THREE.Vector3(worldX(i + 1), baseY, worldZ(n - 1)),
        colorsBySide.south,
      );
    }
    for (let j = 0; j < n - 1; j += 1) {
      addQuad(
        gridPoint(0, j, heights[j][0]),
        gridPoint(0, j + 1, heights[j + 1][0]),
        new THREE.Vector3(worldX(0), baseY, worldZ(j)),
        new THREE.Vector3(worldX(0), baseY, worldZ(j + 1)),
        colorsBySide.west,
      );
      addQuad(
        gridPoint(n - 1, j, heights[j][n - 1]),
        gridPoint(n - 1, j + 1, heights[j + 1][n - 1]),
        new THREE.Vector3(worldX(n - 1), baseY, worldZ(j)),
        new THREE.Vector3(worldX(n - 1), baseY, worldZ(j + 1)),
        colorsBySide.east,
      );
    }
    const skirtGeometry = new THREE.BufferGeometry();
    skirtGeometry.setAttribute("position", new THREE.Float32BufferAttribute(skirtPositions, 3));
    skirtGeometry.setAttribute("color", new THREE.Float32BufferAttribute(skirtColors, 3));
    const skirt = new THREE.Mesh(
      skirtGeometry,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    );
    skirt.frustumCulled = false;
    scene.add(skirt);
  }

  // ---------------------------------------------------------------- contours
  const contourRoot = new THREE.Group();
  contourRoot.position.y = 1.2;
  scene.add(contourRoot);
  const normalContourMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(tokens.color.contour), transparent: true, opacity: 0.56, depthWrite: false,
  });
  const indexContourMaterial = new THREE.LineBasicMaterial({
    color: new THREE.Color(tokens.color.contourIndex), transparent: true, opacity: 0.9, depthWrite: false,
  });
  let contourInfo = null;

  function rebuildContours(interval) {
    while (contourRoot.children.length > 0) {
      const child = contourRoot.children.pop();
      child.geometry.dispose();
    }
    contourInfo = buildContours(
      heights, n, n, cell, interval, tokens.contour.indexEveryLines,
    );
    const normalGeometry = new THREE.BufferGeometry();
    normalGeometry.setAttribute(
      "position", new THREE.BufferAttribute(contourInfo.normalPositions, 3),
    );
    const normalLines = new THREE.LineSegments(normalGeometry, normalContourMaterial);
    normalLines.frustumCulled = false;
    normalLines.renderOrder = 1;
    contourRoot.add(normalLines);

    const indexGeometry = new THREE.BufferGeometry();
    indexGeometry.setAttribute(
      "position", new THREE.BufferAttribute(contourInfo.indexPositions, 3),
    );
    const indexLines = new THREE.LineSegments(indexGeometry, indexContourMaterial);
    indexLines.frustumCulled = false;
    indexLines.renderOrder = 2;
    contourRoot.add(indexLines);
    contourRoot.visible = state.layers.contours;
  }

  // ------------------------------------------------------------------ marker
  const marker = new THREE.Mesh(
    new THREE.TorusGeometry(62, 9, 8, 40),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(tokens.color.accent),
      side: THREE.DoubleSide,
      depthTest: false,
    }),
  );
  marker.rotation.x = Math.PI / 2;
  marker.visible = false;
  marker.renderOrder = 6;
  scene.add(marker);

  // ------------------------------------------------------------------ state
  const state = {
    contourInterval: tokens.contour.interval,
    caption: tokens.postcard.defaultCaption,
    viewPreset: "overview",
    selectedLandmark: null,
    probe: null,
    layers: { contours: true, hillshade: true, labels: true },
  };
  const cam = {
    target: new THREE.Vector3(...tokens.camera.views.overview.target),
    azimuthDeg: tokens.camera.views.overview.azimuthDeg,
    polarDeg: tokens.camera.views.overview.polarDeg,
    distance: tokens.camera.views.overview.distance,
  };
  let stageWidth = 0;
  let stageHeight = 0;
  let lastScaleBar = null;
  let lastNorthAngle = 0;

  camera.position.set(0, 1000, 10000);
  camera.lookAt(cam.target);

  function applyCamera() {
    const azimuth = THREE.MathUtils.degToRad(cam.azimuthDeg);
    const polar = THREE.MathUtils.degToRad(cam.polarDeg);
    camera.position.set(
      cam.target.x + cam.distance * Math.sin(polar) * Math.sin(azimuth),
      cam.target.y + cam.distance * Math.cos(polar),
      cam.target.z + cam.distance * Math.sin(polar) * Math.cos(azimuth),
    );
    camera.lookAt(cam.target);
    camera.updateMatrixWorld();
  }

  function projectPoint(point, width, height) {
    const projected = point.clone().project(camera);
    const x = (projected.x * 0.5 + 0.5) * width;
    const y = (-projected.y * 0.5 + 0.5) * height;
    const inside = projected.z >= -1 && projected.z <= 1
      && x >= 0 && x <= width && y >= 0 && y <= height;
    return { x, y, inside, z: projected.z };
  }

  function northAngleFor(cameraObject, width, height) {
    const from = cam.target.clone();
    const to = new THREE.Vector3(cam.target.x, cam.target.y, cam.target.z - 1000);
    const a = from.project(cameraObject);
    const b = to.project(cameraObject);
    const x1 = (a.x * 0.5 + 0.5) * width;
    const y1 = (-a.y * 0.5 + 0.5) * height;
    const x2 = (b.x * 0.5 + 0.5) * width;
    const y2 = (-b.y * 0.5 + 0.5) * height;
    return Math.atan2(x2 - x1, -(y2 - y1)) * (180 / Math.PI);
  }

  function scaleBarFor(distance, heightPixels) {
    const metersPerPixel = (
      2 * distance * Math.tan(THREE.MathUtils.degToRad(tokens.camera.fov / 2))
    ) / heightPixels;
    const candidates = [4000, 2000, 1000, 500, 200, 100, 50, 20];
    let chosen = candidates.find((meters) => {
      const pixels = meters / metersPerPixel;
      return pixels >= 48 && pixels <= 170;
    });
    if (chosen === undefined) {
      chosen = candidates.reduce((best, meters) => (
        Math.abs(meters / metersPerPixel - 100) < Math.abs(best / metersPerPixel - 100) ? meters : best
      ), candidates[0]);
    }
    return {
      meters: chosen,
      pixels: chosen / metersPerPixel,
      label: chosen >= 1000 ? `${chosen / 1000} km` : `${chosen} m`,
    };
  }

  function updateOrientationHud() {
    if (!stageWidth || !stageHeight) return;
    lastNorthAngle = northAngleFor(camera, stageWidth, stageHeight);
    northArrow.style.transform = `rotate(${lastNorthAngle.toFixed(2)}deg)`;
    lastScaleBar = scaleBarFor(cam.distance, stageHeight);
    scaleLine.style.width = `${lastScaleBar.pixels.toFixed(1)}px`;
    scaleLabel.textContent = lastScaleBar.label;
  }

  // ------------------------------------------------------------------ labels
  const labelRefs = new Map();
  for (const landmark of landmarks) {
    const dot = document.createElement("span");
    dot.className = "landmark-dot";
    dot.dataset.landmark = landmark.id;
    labelsLayer.append(dot);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "landmark";
    button.dataset.landmark = landmark.id;
    button.textContent = landmark.name;
    button.title = `${landmark.kindLabel} · ${landmark.elevation.toFixed(1)} m`;
    button.setAttribute(
      "aria-label",
      `${landmark.name}，${landmark.kindLabel}，海拔 ${landmark.elevation.toFixed(1)} 米。选择后飞往此处。`,
    );
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      selectLandmark(landmark.id, true);
    });
    labelsLayer.append(button);
    labelRefs.set(landmark.id, { button, dot });
  }

  const landmarkList = $("#landmark-list");
  for (const landmark of landmarks) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "landmark-item";
    item.dataset.landmark = landmark.id;

    const name = document.createElement("span");
    name.className = "li-name";
    name.textContent = landmark.name;
    const kind = document.createElement("span");
    kind.className = "li-kind";
    kind.textContent = landmark.kindLabel;
    const elevation = document.createElement("span");
    elevation.className = "li-elev";
    elevation.textContent = `${landmark.elevation.toFixed(1)} m`;

    item.title = `${landmark.note}（${landmark.kindLabel}，${landmark.elevation.toFixed(1)} m）`;
    item.append(name, kind, elevation);
    item.addEventListener("click", () => selectLandmark(landmark.id, true));
    landmarkList.append(item);
  }

  const legend = $("#legend");
  for (const band of bands) {
    const item = document.createElement("div");
    item.className = "legend-item";
    const swatch = document.createElement("span");
    swatch.className = "swatch";
    swatch.style.backgroundColor = tokens.terrain.bandColors[band.index];
    const label = document.createElement("span");
    label.textContent = band.label;
    item.append(swatch, label);
    legend.append(item);
  }

  function updateSelectionUi() {
    for (const landmark of landmarks) {
      const selected = state.selectedLandmark === landmark.id;
      const refs = labelRefs.get(landmark.id);
      refs.button.classList.toggle("is-selected", selected);
      refs.button.setAttribute("aria-pressed", String(selected));
      refs.dot.classList.toggle("is-selected", selected);
      const listItem = landmarkList.querySelector(`[data-landmark="${landmark.id}"]`);
      listItem.classList.toggle("is-selected", selected);
      listItem.setAttribute("aria-pressed", String(selected));
    }
  }

  function updatePresetUi() {
    for (const button of document.querySelectorAll(".preset")) {
      const active = button.dataset.preset === state.viewPreset;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function updateLabelPositions() {
    if (!stageWidth || !stageHeight) return;
    const visibleItems = [];
    for (const landmark of landmarks) {
      const screen = projectPoint(landmarkWorld.get(landmark.id), stageWidth, stageHeight);
      const refs = labelRefs.get(landmark.id);
      const visible = state.layers.labels && screen.inside;
      refs.button.hidden = !visible;
      refs.dot.hidden = !visible;
      if (!visible) continue;
      refs.button.style.left = `${screen.x.toFixed(2)}px`;
      refs.dot.style.left = `${screen.x.toFixed(2)}px`;
      refs.dot.style.top = `${screen.y.toFixed(2)}px`;
      visibleItems.push({
        refs,
        x: screen.x,
        y: screen.y,
        width: refs.button.offsetWidth || 62,
        height: refs.button.offsetHeight || 23,
      });
    }
    layoutLabelBoxes(visibleItems);
    for (const item of visibleItems) {
      item.refs.button.style.top = `${item.chipBottom.toFixed(2)}px`;
      item.refs.button.style.setProperty(
        "--leader",
        `${Math.max(8, item.y - item.chipBottom).toFixed(2)}px`,
      );
    }
  }

  // ------------------------------------------------------------- camera moves
  function setView(name) {
    const view = tokens.camera.views[name];
    if (!view) return;
    cam.azimuthDeg = view.azimuthDeg;
    cam.polarDeg = view.polarDeg;
    cam.distance = view.distance * (
      name === "overview" ? Math.max(1, 1.12 / Math.max(camera.aspect, 0.2)) : 1
    );
    if (view.target) {
      cam.target.fromArray(view.target);
    } else {
      const landmark = landmarks.find((entry) => entry.id === view.targetLandmark);
      if (landmark) cam.target.copy(landmarkWorld.get(landmark.id));
    }
    state.viewPreset = name;
    applyCamera();
    updatePresetUi();
    scheduleRender();
  }

  function resetView() {
    state.selectedLandmark = null;
    state.probe = null;
    marker.visible = false;
    updateReadout();
    setView("overview");
    updateSelectionUi();
  }

  function flyToLandmark(id) {
    const landmark = landmarks.find((entry) => entry.id === id);
    if (!landmark) return;
    cam.target.copy(landmarkWorld.get(id));
    if (id === "wanghai") {
      cam.distance = 2800;
      cam.polarDeg = 58;
      cam.azimuthDeg = 42;
    } else if (id === "dieshi") {
      cam.distance = 2600;
      cam.polarDeg = 66;
      cam.azimuthDeg = -28;
    } else {
      cam.distance = 3200;
      cam.polarDeg = 58;
    }
    state.viewPreset = null;
    state.selectedLandmark = id;
    applyCamera();
    updatePresetUi();
    updateSelectionUi();
    scheduleRender();
  }

  function selectLandmark(id, fly) {
    if (fly) flyToLandmark(id);
    else {
      state.selectedLandmark = id;
      updateSelectionUi();
    }
  }

  function orbitBy(dx, dy) {
    cam.azimuthDeg -= dx * 0.28;
    cam.polarDeg = clamp(
      cam.polarDeg - dy * 0.22,
      tokens.camera.minPolarDeg,
      tokens.camera.maxPolarDeg,
    );
    applyCamera();
    scheduleRender();
  }

  function panBy(dx, dy) {
    const forward = new THREE.Vector3().subVectors(cam.target, camera.position).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const metersPerPixel = (
      2 * cam.distance * Math.tan(THREE.MathUtils.degToRad(tokens.camera.fov / 2))
    ) / Math.max(stageHeight, 1);
    cam.target.addScaledVector(right, -dx * metersPerPixel);
    cam.target.addScaledVector(up, dy * metersPerPixel);
    const limit = (n - 1) * cell / 2 + 900;
    cam.target.x = clamp(cam.target.x, -limit, limit);
    cam.target.z = clamp(cam.target.z, -limit, limit);
    cam.target.y = clamp(cam.target.y, lo - 300, hi + 400);
    applyCamera();
    scheduleRender();
  }

  function zoomBy(factor) {
    cam.distance = clamp(
      cam.distance * factor,
      tokens.camera.minDistance,
      tokens.camera.maxDistance,
    );
    applyCamera();
    scheduleRender();
  }

  // ---------------------------------------------------------------- rendering
  let pendingFrame = 0;
  function scheduleRender() {
    if (pendingFrame) return;
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      render();
    });
  }

  function render() {
    if (!stageWidth || !stageHeight) return;
    updateLabelPositions();
    renderer.render(scene, camera);
    updateOrientationHud();
  }

  function syncSize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    if (width === stageWidth && height === stageHeight) return;
    stageWidth = width;
    stageHeight = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    scheduleRender();
  }
  const resizeObserver = new ResizeObserver(syncSize);
  resizeObserver.observe(stage);

  // ------------------------------------------------------------------ pointer
  const raycaster = new THREE.Raycaster();
  const pointers = new Map();
  let drag = {
    moved: false, button: 0, shiftKey: false, pinchDistance: 0, pinchCenter: null,
    startX: 0, startY: 0,
  };

  function updateReadout() {
    if (!state.probe) {
      readoutValue.textContent = "点击地形读取高程";
      readoutGrid.textContent = "";
      return;
    }
    readoutValue.textContent = `${state.probe.elevation.toFixed(1)} m`;
    readoutGrid.textContent = `格点 ${state.probe.grid[0].toFixed(1)} / ${state.probe.grid[1].toFixed(1)}`;
  }

  function pick(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointer = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(terrainMesh, false);
    if (hits.length === 0) return;
    const point = hits[0].point;
    const column = point.x / cell + half;
    const row = point.z / cell + half;
    const elevation = bilinear(heights, n, n, column, row);
    state.probe = {
      grid: [round(column, 3), round(row, 3)],
      elevation,
    };
    marker.visible = true;
    marker.position.set(point.x, point.y + 8, point.z);
    updateReadout();
    scheduleRender();
  }

  renderer.domElement.addEventListener("pointerdown", (event) => {
    renderer.domElement.focus({ preventScroll: true });
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      renderer.domElement.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort (for example on synthetic events).
    }
    if (pointers.size === 1) {
      drag = {
        moved: false,
        button: event.button,
        shiftKey: event.shiftKey,
        pinchDistance: 0,
        pinchCenter: null,
        startX: event.clientX,
        startY: event.clientY,
      };
    } else if (pointers.size === 2) {
      const points = [...pointers.values()];
      drag.pinchDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      drag.pinchCenter = {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      };
      drag.moved = true;
    }
  });

  renderer.domElement.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.size === 1) {
      if (!drag.moved
        && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) {
        drag.moved = true;
      }
      if (Math.abs(dx) + Math.abs(dy) === 0) return;
      if (drag.button === 2 || drag.shiftKey) panBy(dx, dy);
      else orbitBy(dx, dy);
    } else if (pointers.size === 2) {
      const points = [...pointers.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      const center = {
        x: (points[0].x + points[1].x) / 2,
        y: (points[0].y + points[1].y) / 2,
      };
      if (drag.pinchDistance > 0) {
        zoomBy(drag.pinchDistance / Math.max(distance, 1));
      }
      if (drag.pinchCenter) {
        panBy(center.x - drag.pinchCenter.x, center.y - drag.pinchCenter.y);
      }
      drag.pinchDistance = distance;
      drag.pinchCenter = center;
      drag.moved = true;
    }
  });

  function endPointer(event, cancelled) {
    const wasSingle = pointers.size === 1;
    pointers.delete(event.pointerId);
    if (wasSingle && !cancelled && !drag.moved && drag.button === 0) {
      pick(event.clientX, event.clientY);
    }
    if (pointers.size === 0) {
      drag = {
        moved: false, button: 0, shiftKey: false, pinchDistance: 0, pinchCenter: null,
        startX: 0, startY: 0,
      };
    }
  }
  renderer.domElement.addEventListener("pointerup", (event) => endPointer(event, false));
  renderer.domElement.addEventListener("pointercancel", (event) => endPointer(event, true));
  renderer.domElement.addEventListener("contextmenu", (event) => event.preventDefault());

  renderer.domElement.addEventListener("wheel", (event) => {
    event.preventDefault();
    zoomBy(Math.exp(event.deltaY * 0.0012));
  }, { passive: false });

  renderer.domElement.addEventListener("keydown", (event) => {
    let handled = true;
    switch (event.key) {
      case "ArrowLeft":
        cam.azimuthDeg += 5;
        break;
      case "ArrowRight":
        cam.azimuthDeg -= 5;
        break;
      case "ArrowUp":
        cam.polarDeg = clamp(cam.polarDeg - 3, tokens.camera.minPolarDeg, tokens.camera.maxPolarDeg);
        break;
      case "ArrowDown":
        cam.polarDeg = clamp(cam.polarDeg + 3, tokens.camera.minPolarDeg, tokens.camera.maxPolarDeg);
        break;
      case "+":
      case "=":
        zoomBy(0.9);
        break;
      case "-":
      case "_":
        zoomBy(1.1);
        break;
      case "Home":
      case "0":
        resetView();
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      applyCamera();
      scheduleRender();
    }
  });

  // ---------------------------------------------------------------- controls
  for (const button of document.querySelectorAll(".preset")) {
    button.addEventListener("click", () => {
      state.selectedLandmark = null;
      setView(button.dataset.preset);
      updateSelectionUi();
    });
  }
  $("#btn-reset").addEventListener("click", resetView);
  $("#btn-zoom-in")?.addEventListener("click", () => zoomBy(0.85));
  $("#btn-zoom-out")?.addEventListener("click", () => zoomBy(1.18));

  for (const layer of ["contours", "hillshade", "labels"]) {
    const button = $(`#toggle-${layer}`);
    button.addEventListener("click", () => {
      state.layers[layer] = !state.layers[layer];
      button.setAttribute("aria-pressed", String(state.layers[layer]));
      if (layer === "contours") contourRoot.visible = state.layers.contours;
      if (layer === "hillshade") paintTerrain(state.layers.hillshade);
      if (layer === "labels") updateLabelPositions();
      scheduleRender();
    });
  }

  const intervalSelect = $("#contour-interval");
  intervalSelect.addEventListener("change", () => {
    state.contourInterval = Number(intervalSelect.value);
    rebuildContours(state.contourInterval);
    scheduleRender();
  });

  captionInput.addEventListener("input", () => {
    const characters = Array.from(captionInput.value);
    if (characters.length > tokens.postcard.maxCaptionChars) {
      captionInput.value = characters.slice(0, tokens.postcard.maxCaptionChars).join("");
    }
    state.caption = captionInput.value.trim() || tokens.postcard.defaultCaption;
  });

  // ---------------------------------------------------------------- postcard
  function drawPostcard(ctx, width, height, exportLabels, exportNorthAngle) {
    const ink = tokens.color.ink;
    const muted = tokens.color.muted;
    const accent = tokens.color.accent;
    const serif = tokens.fonts.display;
    const sans = tokens.fonts.body;

    ctx.font = `600 18px ${sans}`;
    const labelItems = exportLabels
      .filter((entry) => entry.visible)
      .map((entry) => ({
        ...entry,
        width: ctx.measureText(entry.name).width + 22,
        height: 30,
      }));
    layoutLabelBoxes(labelItems);
    for (const entry of labelItems) {
      const chipWidth = entry.width;
      const chipHeight = entry.height;
      const left = entry.x - chipWidth / 2;
      const top = entry.chipTop;
      ctx.strokeStyle = "rgba(43,42,38,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(entry.x, entry.chipBottom);
      ctx.lineTo(entry.x, entry.y);
      ctx.stroke();
      roundRectPath(ctx, left, top, chipWidth, chipHeight, 3);
      ctx.fillStyle = entry.selected ? accent : tokens.color.labelBackground;
      ctx.fill();
      ctx.strokeStyle = entry.selected ? accent : tokens.color.labelBorder;
      ctx.stroke();
      ctx.fillStyle = entry.selected ? "#FFF9F0" : ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(entry.name, entry.x, top + chipHeight / 2 + 1);
      ctx.beginPath();
      ctx.arc(entry.x, entry.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = tokens.color.labelBackground;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // outer frame
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, width - 44, height - 44);
    ctx.strokeStyle = "rgba(43,42,38,0.35)";
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, width - 60, height - 60);

    // title block
    ctx.fillStyle = "rgba(251,248,241,0.94)";
    roundRectPath(ctx, 48, 44, 680, 186, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(43,42,38,0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ink;
    ctx.font = `600 48px ${serif}`;
    ctx.fillText(tokens.postcard.title, 76, 116);
    ctx.fillStyle = accent;
    ctx.font = `600 16px ${sans}`;
    ctx.fillText(tokens.postcard.subtitle, 78, 148);
    ctx.fillStyle = ink;
    let captionSize = 27;
    ctx.font = `italic ${captionSize}px ${serif}`;
    while (captionSize > 17 && ctx.measureText(state.caption).width > 610) {
      captionSize -= 1;
      ctx.font = `italic ${captionSize}px ${serif}`;
    }
    ctx.fillText(state.caption, 78, 190);

    // footer band
    const bandTop = height - 156;
    ctx.fillStyle = "rgba(251,248,241,0.95)";
    ctx.fillRect(30, bandTop, width - 60, height - 30 - bandTop);
    ctx.strokeStyle = "rgba(43,42,38,0.25)";
    ctx.beginPath();
    ctx.moveTo(30, bandTop);
    ctx.lineTo(width - 30, bandTop);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `600 11px ${sans}`;
    const legendStartX = 58;
    const legendColumnWidth = 296;
    for (let bandIndexValue = 0; bandIndexValue < bands.length; bandIndexValue += 1) {
      const column = bandIndexValue % 4;
      const row = Math.floor(bandIndexValue / 4);
      const x = legendStartX + column * legendColumnWidth;
      const y = bandTop + 34 + row * 36;
      ctx.fillStyle = tokens.terrain.bandColors[bandIndexValue];
      ctx.fillRect(x, y - 7, 30, 14);
      ctx.strokeStyle = "rgba(43,42,38,0.18)";
      ctx.strokeRect(x, y - 7, 30, 14);
      ctx.fillStyle = muted;
      ctx.font = `500 11.5px ${sans}`;
      ctx.fillText(bands[bandIndexValue].label, x + 40, y + 1);
    }

    ctx.fillStyle = muted;
    ctx.font = `500 12px ${sans}`;
    ctx.fillText(
      `云脊 DEM-01 · 129×129 · 40 m 格网 · 等高距 ${state.contourInterval} m · 合成数据`,
      58, height - 44,
    );

    // north arrow
    const nx = width - 92;
    const ny = 100;
    ctx.beginPath();
    ctx.arc(nx, ny, 38, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(251,248,241,0.93)";
    ctx.fill();
    ctx.strokeStyle = "rgba(43,42,38,0.28)";
    ctx.stroke();
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate((exportNorthAngle * Math.PI) / 180);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(0, -8);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(7, -5);
    ctx.lineTo(0, -9);
    ctx.lineTo(-7, -5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = `700 15px ${serif}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("N", 0, -30);
    ctx.restore();

    // scale bar (computed for the export camera at the target distance)
    const exportScale = scaleBarFor(cam.distance, height);
    const barWidth = exportScale.pixels;
    const barRight = width - 62;
    const barLeft = barRight - barWidth;
    const barY = height - 70;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barLeft, barY - 7);
    ctx.lineTo(barLeft, barY);
    ctx.lineTo(barRight, barY);
    ctx.lineTo(barRight, barY - 7);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.font = `600 13px ${sans}`;
    ctx.textAlign = "center";
    ctx.fillText(exportScale.label, (barLeft + barRight) / 2, barY - 16);
    ctx.fillStyle = muted;
    ctx.font = `500 10px ${sans}`;
    ctx.fillText("目标点处近似", (barLeft + barRight) / 2, barY + 18);
  }

  function exportPostcard() {
    const width = tokens.postcard.width;
    const height = tokens.postcard.height;
    const previousSize = renderer.getSize(new THREE.Vector2());
    const previousAspect = camera.aspect;

    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);

    const exportLabels = landmarks.map((landmark) => {
      const screen = projectPoint(landmarkWorld.get(landmark.id), width, height);
      return {
        name: landmark.name,
        x: screen.x,
        y: screen.y,
        visible: state.layers.labels && screen.inside,
        selected: state.selectedLandmark === landmark.id,
      };
    });
    const exportNorthAngle = northAngleFor(camera, width, height);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(renderer.domElement, 0, 0, width, height);
    drawPostcard(ctx, width, height, exportLabels, exportNorthAngle);

    renderer.setSize(previousSize.x, previousSize.y, false);
    camera.aspect = previousAspect;
    camera.updateProjectionMatrix();
    render();

    return canvas.toDataURL("image/png");
  }

  $("#btn-export").addEventListener("click", () => {
    const dataUrl = exportPostcard();
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = "yunji-postcard.png";
    document.body.append(link);
    link.click();
    link.remove();
    exportStatus.textContent = "已生成 1600×1000 明信片（yunji-postcard.png）。";
  });

  // ------------------------------------------------------------------- start
  rebuildContours(state.contourInterval);
  syncSize();
  setView("overview");
  updateSelectionUi();
  updateReadout();
  render();

  const api = {
    version: "1.0.0",
    ready: true,
    getState() {
      return {
        version: "1.0.0",
        view: {
          target: [round(cam.target.x, 2), round(cam.target.y, 2), round(cam.target.z, 2)],
          azimuthDeg: round(cam.azimuthDeg, 4),
          polarDeg: round(cam.polarDeg, 4),
          distance: round(cam.distance, 2),
        },
        viewPreset: state.viewPreset,
        layers: { ...state.layers },
        contourInterval: state.contourInterval,
        contours: contourInfo ? {
          levels: [...contourInfo.levels],
          indexLevels: [...contourInfo.indexLevels],
          levelsCount: contourInfo.levels.length,
          segments: contourInfo.segmentCount,
          indexSegments: contourInfo.indexSegmentCount,
        } : null,
        selectedLandmark: state.selectedLandmark,
        probe: state.probe ? {
          grid: [...state.probe.grid],
          elevation: state.probe.elevation,
        } : null,
        caption: state.caption,
        landmarks: landmarks.length,
        scaleBar: lastScaleBar ? {
          meters: lastScaleBar.meters,
          pixels: round(lastScaleBar.pixels, 2),
          label: lastScaleBar.label,
        } : null,
        northAngleDeg: round(lastNorthAngle, 3),
      };
    },
    gridToScreen(i, j) {
      const elevation = bilinear(heights, n, n, i, j);
      const screen = projectPoint(gridPoint(i, j, elevation), stageWidth, stageHeight);
      return {
        x: round(screen.x, 3),
        y: round(screen.y, 3),
        visible: screen.inside,
      };
    },
    sampleElevation(i, j) {
      return bilinear(heights, n, n, i, j);
    },
    getPostcardMeta() {
      return {
        width: tokens.postcard.width,
        height: tokens.postcard.height,
        title: tokens.postcard.title,
        subtitle: tokens.postcard.subtitle,
        caption: state.caption,
        contourInterval: state.contourInterval,
        landmarkCount: landmarks.length,
        legend: bands.map((band) => ({
          label: band.label,
          color: tokens.terrain.bandColors[band.index],
        })),
        selectedLandmark: state.selectedLandmark,
        viewPreset: state.viewPreset,
        layers: { ...state.layers },
      };
    },
    exportPostcard,
  };

  window.__YUNJI__ = api;
  window.dispatchEvent(new CustomEvent("yunji:ready"));
}

boot().catch((error) => {
  console.error(error);
  const message = document.createElement("p");
  message.className = "hint";
  message.textContent = `加载失败：${error.message}`;
  stage.append(message);
});
