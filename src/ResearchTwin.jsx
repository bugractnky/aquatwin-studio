import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { wheelScrollsPage } from "./pageScroll.js";
import { Focus, Minus, Plus, RotateCcw, RotateCw } from "lucide-react";
import { dataColor, PARAMS } from "./model.js";
import { POND_AREA, depthExaggeration } from "./research.js";
import { DEPTH_SCALE, buildPond } from "./pond.js";

const LABEL_PX = 21; // Screen height of a label, independent of zoom and canvas size.

const located = (point) =>
  [point?.x_m, point?.north_m, point?.depth_m].every(Number.isFinite);
const number = (value) => Number.isFinite(value) ? Number(value.toFixed(2)).toLocaleString(trEn("tr-TR", "en-GB")) : "—";

function spacing(points, key, fallback) {
  const values = [...new Set(points.map((point) => point[key]))].sort((a, b) => a - b);
  const gaps = values.slice(1).map((value, i) => value - values[i]).filter((gap) => gap > 1e-8);
  return gaps.length ? Math.min(...gaps) : fallback;
}

export default function ResearchTwin({
  observations = [],
  predictions = [],
  parameter,
  model = "gp",
  uncertainty = false,
  maxStd = 0,
  range = null,
  theme = "light",
  pond = false,
}) {
  const host = useRef(null);
  const engine = useRef(null);
  const helpId = useId();
  const [error, setError] = useState("");
  const [hover, setHover] = useState(null);
  const english = isEnglish();
  const palette = PARAMS[parameter];
  const points = useMemo(
    () => observations.filter((point) => located(point) && Number.isFinite(point.value)),
    [observations],
  );
  const cells = useMemo(
    () => predictions.filter((point) => {
      const estimate = point?.[model];
      return located(point) && ["interpolated", "gp_estimate"].includes(estimate?.kind) && Number.isFinite(estimate.value)
        && (!uncertainty || (model === "gp" && Number.isFinite(estimate.std) && estimate.std >= 0));
    }),
    [predictions, model, uncertainty],
  );
  // The frame covers the whole query box, so it stays in place while the period changes.
  const bounds = useMemo(() => {
    const all = [...points, ...predictions.filter(located)];
    if (!all.length || (!points.length && !cells.length)) return null;
    if (pond) return {
      x_m: [Number(POND_AREA.xmin), Number(POND_AREA.xmax)],
      north_m: [Number(POND_AREA.ymin), Number(POND_AREA.ymax)],
      depth_m: [0, 4.7], // The schematic bed.
    };
    return Object.fromEntries(["x_m", "north_m", "depth_m"].map((key) => [key, [
      Math.min(...all.map((point) => point[key])),
      Math.max(...all.map((point) => point[key])),
    ]]));
  }, [points, cells, predictions, pond]);
  const usable = Boolean(bounds && palette);
  const size = bounds && Object.fromEntries(Object.entries(bounds).map(([key, [min, max]]) => [key, max - min]));
  const exaggeration = pond ? DEPTH_SCALE : size ? depthExaggeration(Math.max(size.x_m, size.north_m), size.depth_m) : 1;

  // Renderer, camera and controls live as long as the view. New data never moves the camera.
  useEffect(() => {
    const element = host.current;
    setError("");
    if (!element || !usable) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError(trEn("WebGL kullanılamıyor. Gözlem ve tahminlere aşağıdaki sayısal tablolardan erişebilirsiniz.", "WebGL is unavailable. Observations and estimates remain available in the numerical tables below."));
      return;
    }
    const canvas = renderer.domElement;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    canvas.setAttribute("aria-hidden", "true");
    element.appendChild(canvas);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    const controls = new OrbitControls(camera, canvas);
    const releaseWheel = wheelScrollsPage(element);
    controls.enableDamping = false;
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let radius = 0, moved = false, targets = [], labels = [], frameId = 0, scenery = null;
    const render = () => {
      if (!frameId) frameId = window.requestAnimationFrame(() => {
        frameId = 0;
        scenery?.update(0, camera, true);
        renderer.render(scene, camera);
      });
    };
    const reset = () => {
      moved = false;
      const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * (pond ? 0.72 : 0.88) * Math.max(1, 1.7 / camera.aspect);
      controls.target.set(0, 0, 0);
      camera.position.set(...(pond ? [0.45, 1.05, 0.95] : [0.62, 0.62, 1.2])).normalize().multiplyScalar(distance);
      controls.update();
      render();
    };
    const sizeLabels = () => {
      const height = 2 * LABEL_PX * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (element.clientHeight || 1);
      for (const label of labels) label.scale.set(height * label.userData.ratio, height, 1);
    };
    const resize = () => {
      if (!element.clientWidth || !element.clientHeight) return; // Hidden page.
      sizeLabels();
      renderer.setSize(element.clientWidth, element.clientHeight);
      camera.aspect = element.clientWidth / element.clientHeight;
      camera.updateProjectionMatrix();
      if (radius && !moved) reset();
      else render();
    };
    const inspect = (event) => {
      if (event.type === "pointermove" ? event.buttons : event.pointerType === "mouse") {
        if (event.pointerType === "mouse") setHover(null);
        return;
      }
      const box = canvas.getBoundingClientRect();
      pointer.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(targets, false).map((hit) => hit.object.userData.hover);
      setHover(hits.find((hit) => hit.measured) || hits[0] || null);
    };
    const leave = () => setHover(null);
    const started = () => { moved = true; };
    const lost = (event) => {
      event.preventDefault();
      setError(trEn("WebGL bağlantısı kesildi. Sayısal tablolar kullanılabilir; görünümü yeniden açabilirsiniz.", "The WebGL context was lost. Numerical tables remain available; you can reopen the view."));
    };
    controls.addEventListener("change", render);
    controls.addEventListener("start", started);
    canvas.addEventListener("pointermove", inspect);
    canvas.addEventListener("pointerdown", inspect);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("webglcontextlost", lost);
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    engine.current = {
      show(content, interactive, nextLabels, nextRadius, background) {
        renderer.setClearColor(background);
        scene.add(content);
        targets = interactive;
        labels = nextLabels;
        sizeLabels();
        if (Math.abs(nextRadius - radius) > radius * 0.1) {
          radius = nextRadius;
          camera.near = radius / 1000;
          camera.far = radius * 100;
          camera.updateProjectionMatrix();
          controls.minDistance = radius * 0.15;
          controls.maxDistance = radius * 12;
          reset();
        } else render();
        return () => {
          scene.remove(content);
          targets = [];
          labels = [];
        };
      },
      surround(next) {
        scenery = next;
        scene.add(next.group);
        render();
        return () => {
          scene.remove(next.group);
          scenery = null;
          next.dispose();
        };
      },
      rotate(yaw, pitch = 0) {
        moved = true;
        const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        spherical.theta += yaw;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + pitch, 0.05, Math.PI - 0.05);
        camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
        controls.update();
        render();
      },
      zoom(factor) {
        moved = true;
        const offset = camera.position.clone().sub(controls.target);
        offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
        camera.position.copy(controls.target).add(offset);
        controls.update();
        render();
      },
      reset,
    };
    resize();
    return () => {
      engine.current = null;
      observer.disconnect();
      releaseWheel();
      controls.removeEventListener("change", render);
      controls.removeEventListener("start", started);
      controls.dispose();
      canvas.removeEventListener("pointermove", inspect);
      canvas.removeEventListener("pointerdown", inspect);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("webglcontextlost", lost);
      if (frameId) window.cancelAnimationFrame(frameId);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [usable, pond]);

  // Shore, plants and bed around the data. They stay while the period changes.
  useEffect(() => {
    if (!pond || !engine.current || !bounds) return;
    const scenery = buildPond({ water: false });
    const middle = ([min, max]) => (min + max) / 2;
    scenery.group.position.set(-middle(bounds.x_m), middle(bounds.depth_m) * DEPTH_SCALE, middle(bounds.north_m));
    scenery.group.add(new THREE.AmbientLight(0xffffff, 2), new THREE.DirectionalLight(0xffffff, 2));
    scenery.paint(theme);
    return engine.current.surround(scenery);
  }, [pond, theme, usable]);

  // Data, colours and labels of the current period.
  useEffect(() => {
    const view = engine.current;
    setHover(null); // The old value belongs to another period.
    if (!view || !bounds || !palette) return;
    const dark = theme === "dark";
    const ink = dark ? "#d4e5ed" : "#354e5c", paper = dark ? "#10202a" : "#f4f8fa";
    const center = Object.fromEntries(Object.entries(bounds).map(([key, [min, max]]) => [key, min + (max - min) / 2]));
    const position = (point) => new THREE.Vector3(
      point.x_m - center.x_m,
      -(point.depth_m - center.depth_m) * exaggeration,
      -(point.north_m - center.north_m),
    );
    const spans = [size.x_m, size.depth_m * exaggeration, size.north_m];
    const unit = Math.max(...spans, 1);
    if (!Number.isFinite(unit)) {
      setError(trEn("Koordinat aralığı 3D görünümde gösterilemiyor. Sayısal tabloyu kullanın.", "The coordinate range cannot be displayed in 3D. Use the numerical table."));
      return;
    }
    const content = new THREE.Group();
    const interactive = [];
    const materials = new Map();
    function material(color, opacity) {
      const key = `${color}/${opacity}`;
      // Measured points are drawn after the translucent estimates, so they are never hidden by them.
      if (!materials.has(key)) materials.set(key, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: opacity === 1 }));
      return materials.get(key);
    }
    const sphere = new THREE.SphereGeometry(unit * 0.013, 20, 14);
    // A light and a dark ring keep every measurement visible on any colour of the volume.
    const rings = [["#ffffff", 1.3], ["#102b3a", 1.5]].map(([color, scale]) => [
      new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, transparent: true }),
      scale,
    ]);
    for (const point of points) {
      const sample = new THREE.Mesh(sphere, material(dataColor(point.value, parameter, { range }), 1));
      sample.position.copy(position(point));
      sample.renderOrder = 3;
      sample.userData.hover = { measured: true, point };
      for (const [ring, scale] of rings) {
        const edge = new THREE.Mesh(sphere, ring);
        edge.position.copy(sample.position);
        edge.scale.setScalar(scale);
        edge.renderOrder = 2;
        content.add(edge);
      }
      content.add(sample);
      interactive.push(sample);
    }
    const grid = predictions.filter(located);
    const box = new THREE.BoxGeometry(
      spacing(grid, "x_m", unit * 0.025) * 0.86,
      spacing(grid, "depth_m", Math.min(unit * 0.015, 0.3)) * exaggeration * 0.34,
      spacing(grid, "north_m", unit * 0.025) * 0.86,
    );
    for (const point of cells) {
      const estimate = point[model];
      const value = uncertainty
        ? palette.min + (maxStd > 0 ? estimate.std / maxStd : 0) * (palette.max - palette.min)
        : estimate.value;
      const cell = new THREE.Mesh(box, material(dataColor(value, parameter, { range }), pond ? 0.62 : 0.36));
      cell.renderOrder = 1.5;
      cell.position.copy(position(point));
      cell.userData.hover = { measured: false, point };
      content.add(cell);
      interactive.push(cell);
    }
    const [halfX, halfY, halfZ] = spans.map((value) => value / 2);
    if (!pond) content.add(new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(-halfX, -halfY, -halfZ), new THREE.Vector3(halfX, halfY, halfZ)), ink));
    const labels = [];
    function label(text, x, y, z, [anchorX, anchorY] = [0.5, 0.5]) {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");
      if (!context) return;
      const font = "600 40px system-ui, sans-serif";
      context.font = font;
      canvas.width = Math.ceil(context.measureText(text).width) + 24;
      canvas.height = 60;
      context.font = font;
      context.fillStyle = paper;
      context.globalAlpha = 0.86;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.globalAlpha = 1;
      context.fillStyle = ink;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, canvas.width / 2, 32);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, sizeAttenuation: false }));
      sprite.userData.ratio = canvas.width / canvas.height;
      sprite.center.set(anchorX, anchorY);
      sprite.position.set(x, y, z);
      sprite.renderOrder = 4;
      labels.push(sprite);
      content.add(sprite);
    }
    if (pond) label(trEn("Kuzey ↑", "North ↑"), 10, halfY, -halfZ * 1.12);
    if (!pond) label(`${trEn("Doğu", "East")} ${number(bounds.x_m[0])} → ${number(bounds.x_m[1])} m`, 0, -halfY, halfZ + unit * 0.04, [0.5, 1]);
    if (!pond) label(`${trEn("Kuzey", "North")} ${number(bounds.north_m[0])} → ${number(bounds.north_m[1])} m`, halfX + unit * 0.04, -halfY, 0, [0.4, 1]);
    // Beside the box corner, or on the western shore of the pond.
    const depthX = -halfX - unit * 0.02, depthZ = pond ? center.north_m + 20 : halfZ;
    const depths = [...new Set(grid.map((point) => point.depth_m))].sort((a, b) => a - b);
    for (const depth of depths.length && depths.length <= 6 ? depths : bounds.depth_m)
      label(`${number(depth)} m`, depthX, -(depth - center.depth_m) * exaggeration, depthZ, [1, 0.5]);
    label(trEn("Derinlik ↓", "Depth ↓"), depthX, halfY + unit * 0.02, depthZ, [1, -0.6]);
    const stations = new Map();
    for (const point of points) {
      const shallowest = stations.get(point.station_id);
      if (!shallowest || point.depth_m < shallowest.depth_m) stations.set(point.station_id, point);
    }
    if (stations.size <= 16)
      for (const [id, point] of stations) {
        const top = position(point);
        label(id, top.x, top.y, top.z, [0.5, -0.55]);
      }
    const hide = view.show(content, interactive, labels, Math.max(Math.hypot(...spans) / 2, 0.5), paper);
    return () => {
      hide();
      const disposable = new Set([sphere, box, ...materials.values()]);
      content.traverse((object) => {
        if (object.geometry) disposable.add(object.geometry);
        if (object.material) disposable.add(object.material);
        if (object.material?.map) disposable.add(object.material.map);
      });
      for (const item of disposable) item.dispose();
    };
  }, [points, cells, bounds, predictions, palette, parameter, model, uncertainty, maxStd, range, theme, exaggeration, english, usable, pond]);

  function keyboard(event) {
    const actions = {
      ArrowLeft: () => engine.current?.rotate(-0.15),
      ArrowRight: () => engine.current?.rotate(0.15),
      ArrowUp: () => engine.current?.rotate(0, -0.12),
      ArrowDown: () => engine.current?.rotate(0, 0.12),
      "+": () => engine.current?.zoom(0.85),
      "=": () => engine.current?.zoom(0.85),
      "-": () => engine.current?.zoom(1.18),
      Home: () => engine.current?.reset(),
    };
    if (actions[event.key]) {
      event.preventDefault();
      actions[event.key]();
    }
  }
  if (!palette) return <p role="status">{trEn("3D görünüm için desteklenen bir parametre seçin.", "Select a supported parameter for the 3D view.")}</p>;
  const disabled = !bounds || Boolean(error);
  const buttons = [
    [RotateCcw, trEn("Sola döndür", "Rotate left"), () => engine.current?.rotate(-0.3)],
    [RotateCw, trEn("Sağa döndür", "Rotate right"), () => engine.current?.rotate(0.3)],
    [Plus, trEn("Yaklaş", "Zoom in"), () => engine.current?.zoom(0.8)],
    [Minus, trEn("Uzaklaş", "Zoom out"), () => engine.current?.zoom(1.25)],
    [Focus, trEn("Kamerayı sıfırla", "Reset camera"), () => engine.current?.reset()],
  ];
  return (
    <section className="research-twin" aria-label={trEn("Araştırma verilerinin üç boyutlu görünümü", "Three-dimensional research data view")}>
      {error && <p role="status" className="notice warning">{error}</p>}
      {!bounds && <p role="status" className="notice info">{trEn("Bu seçimde konumlu gözlem veya desteklenen tahmin yok.", "This selection has no positioned observations or supported estimates.")}</p>}
      <div className="research-canvas" hidden={disabled}>
        <div ref={host} className="webgl-host" tabIndex={disabled ? -1 : 0} role="region" aria-label={trEn("Etkileşimli 3D görünüm: oklarla döndürün, artı eksi ile yakınlaştırın, Home ile sıfırlayın", "Interactive 3D view: rotate with the arrow keys, zoom with plus and minus, reset with Home")} aria-describedby={helpId} onKeyDown={keyboard} />
        <div className="research-camera" role="group" aria-label={trEn("3D kamera kontrolleri", "3D camera controls")}>
          {buttons.map(([Icon, label, action]) => <button type="button" className="icon-btn" key={label} title={label} aria-label={label} disabled={disabled} onClick={action}><Icon size={18} /></button>)}
        </div>
        {hover && <div className="scene-tooltip">
          <strong>{hover.measured
            ? `${hover.point.station_id} · ${number(hover.point.value)} ${palette.unit}`
            : uncertainty ? `σ ${number(hover.point.gp.std)} ${palette.unit}` : `${number(hover.point[model].value)} ${palette.unit}`}</strong>
          <span>{hover.measured ? trEn("Ölçüm", "Observation") : trEn("Model tahmini", "Model estimate")} · {number(hover.point.depth_m)} {trEn("m derinlik", "m deep")}</span>
          <span>{trEn("Doğu", "East")} {number(hover.point.x_m)} m · {trEn("Kuzey", "North")} {number(hover.point.north_m)} m</span>
        </div>}
        {!hover && <p className="research-hint">{trEn("Döndürmek için sürükleyin · yakınlaştırmak için Ctrl + tekerlek · değer için bir noktaya gelin veya dokunun", "Drag to rotate · Ctrl + wheel to zoom · hover over or tap a point for its value")}</p>}
        {exaggeration > 1 && <span className="chip research-exaggeration">{isEnglish() ? `Depth drawn ${exaggeration}× larger` : `Derinlik ${exaggeration}× büyütülmüş`}</span>}
        {pond && <span className="chip research-pond-note">{trEn("Kıyı yaklaşık · dip temsilî", "Approximate shore · illustrative bed")}</span>}
      </div>
      <p id={helpId} className="sr-only">
        {trEn("Küreler ölçüm, saydam kutular model tahminidir. Değerlerin tamamı sayısal tablolardadır.", "Spheres are observations and translucent boxes are model estimates. All values are in the numerical tables.")}
      </p>
    </section>
  );
}
