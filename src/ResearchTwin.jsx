import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { dataColor, PARAMS } from "./model.js";

const located = (point) =>
  [point?.x_m, point?.north_m, point?.depth_m].every(Number.isFinite);
const number = (value) => Number(value.toFixed(2)).toLocaleString(trEn("tr-TR", "en-GB"));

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
  theme = "light",
}) {
  const host = useRef(null);
  const engine = useRef(null);
  const helpId = useId();
  const [error, setError] = useState("");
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
  const maxStd = useMemo(() => Math.max(0, ...cells.map((point) => point.gp?.std || 0)), [cells]);
  const bounds = useMemo(() => {
    const all = [...points, ...cells];
    if (!all.length) return null;
    return Object.fromEntries(["x_m", "north_m", "depth_m"].map((key) => [key, [
      Math.min(...all.map((point) => point[key])),
      Math.max(...all.map((point) => point[key])),
    ]]));
  }, [points, cells]);

  useEffect(() => {
    const element = host.current;
    setError("");
    engine.current = null;
    if (!element || !bounds || !palette) return;
    const spans = Object.values(bounds).map(([min, max]) => max - min);
    const span = Math.max(...spans, 1);
    if (!Number.isFinite(span)) {
      setError(trEn("Koordinat aralığı 3D görünümde gösterilemiyor. Sayısal tabloyu kullanın.", "The coordinate range cannot be displayed in 3D. Use the numerical table."));
      return;
    }
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError(trEn("WebGL kullanılamıyor. Gözlem ve tahminlere aşağıdaki sayısal tablolardan erişebilirsiniz.", "WebGL is unavailable. Observations and estimates remain available in the numerical tables below."));
      return;
    }
    const dark = theme === "dark";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(dark ? "#10202a" : "#f4f8fa");
    renderer.domElement.setAttribute("aria-hidden", "true");
    element.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, span / 2000, span * 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.enablePan = true;
    controls.minDistance = span * 0.08;
    controls.maxDistance = span * 12;
    const center = Object.fromEntries(Object.entries(bounds).map(([key, [min, max]]) => [key, min + (max - min) / 2]));
    const position = (point) => new THREE.Vector3(
      point.x_m - center.x_m,
      -(point.depth_m - center.depth_m),
      -(point.north_m - center.north_m),
    );
    const radius = Math.max(Math.hypot(...spans) / 2, 0.5);
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.2;
    const home = new THREE.Vector3(0.9, 0.8, 1.15).normalize().multiplyScalar(distance);
    camera.position.copy(home);
    camera.lookAt(0, 0, 0);
    const materialCache = new Map();
    function material(color, opacity = 1) {
      const key = `${color}/${opacity}`;
      if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshBasicMaterial({
        color, transparent: opacity < 1, opacity, depthWrite: opacity === 1,
      }));
      return materialCache.get(key);
    }
    const sphere = new THREE.SphereGeometry(Math.min(span * 0.009, 0.4), 16, 12);
    for (const point of points) {
      const sample = new THREE.Mesh(sphere, material(dataColor(point.value, parameter)));
      sample.position.copy(position(point));
      sample.renderOrder = 2;
      scene.add(sample);
      const edge = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({
        color: dark ? "#ffffff" : "#102b3a", wireframe: true, transparent: true, opacity: 0.35,
      }));
      edge.position.copy(sample.position);
      edge.scale.setScalar(1.05);
      edge.renderOrder = 3;
      scene.add(edge);
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const gridPoints = predictions.filter(located);
    const size = [
      spacing(gridPoints, "x_m", span * 0.025),
      spacing(gridPoints, "depth_m", Math.min(span * 0.015, 0.3)),
      spacing(gridPoints, "north_m", span * 0.025),
    ].map((value) => value * 0.72);
    for (const point of cells) {
      const estimate = point[model];
      const value = uncertainty
        ? palette.min + (maxStd > 0 ? estimate.std / maxStd : 0) * (palette.max - palette.min)
        : estimate.value;
      const cell = new THREE.Mesh(box, material(dataColor(value, parameter), 0.26));
      cell.position.copy(position(point));
      cell.scale.set(...size);
      scene.add(cell);
    }
    const foreground = dark ? "#d4e5ed" : "#354e5c";
    const ranges = bounds;
    const min = position({ x_m: ranges.x_m[0], north_m: ranges.north_m[1], depth_m: ranges.depth_m[1] });
    const max = position({ x_m: ranges.x_m[1], north_m: ranges.north_m[0], depth_m: ranges.depth_m[0] });
    const frame = new THREE.Box3Helper(new THREE.Box3(min, max), foreground);
    scene.add(frame);
    const textures = [];
    function label(text, location) {
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = 96;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.fillStyle = dark ? "#10202a" : "#f4f8fa";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = foreground;
      context.font = "34px sans-serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(text, 384, 48);
      const texture = new THREE.CanvasTexture(canvas);
      textures.push(texture);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
      sprite.scale.set(span * 0.48, span * 0.06, 1);
      sprite.position.copy(location);
      scene.add(sprite);
    }
    const origin = position({ x_m: ranges.x_m[0], north_m: ranges.north_m[0], depth_m: ranges.depth_m[0] });
    const axes = [
      ["x (m)", new THREE.Vector3(max.x, origin.y, origin.z), new THREE.Vector3(0, span * 0.04, span * 0.07)],
      [trEn("Kuzey (m)", "North (m)"), new THREE.Vector3(origin.x, origin.y, min.z), new THREE.Vector3(-span * 0.07, span * 0.04, 0)],
      [trEn("Derinlik (m) ↓", "Depth (m) ↓"), new THREE.Vector3(origin.x, min.y, origin.z), new THREE.Vector3(-span * 0.15, -span * 0.04, span * 0.04)],
    ];
    for (const [title, end, offset] of axes) {
      const geometry = new THREE.BufferGeometry().setFromPoints([origin, end]);
      scene.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: foreground })));
      label(title, end.clone().add(offset));
    }
    let frameId = 0;
    const render = () => {
      if (!frameId) frameId = window.requestAnimationFrame(() => {
        frameId = 0;
        renderer.render(scene, camera);
      });
    };
    controls.addEventListener("change", render);
    const resize = () => {
      const width = Math.max(element.clientWidth, 1);
      const height = Math.max(element.clientHeight, 1);
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const lost = (event) => {
      event.preventDefault();
      setError(trEn("WebGL bağlantısı kesildi. Sayısal tablolar kullanılabilir; görünümü yeniden açabilirsiniz.", "The WebGL context was lost. Numerical tables remain available; you can reopen the view."));
    };
    renderer.domElement.addEventListener("webglcontextlost", lost);
    engine.current = {
      rotate(yaw, pitch = 0) {
        const spherical = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        spherical.theta += yaw;
        spherical.phi = THREE.MathUtils.clamp(spherical.phi + pitch, 0.05, Math.PI - 0.05);
        camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
        controls.update();
        render();
      },
      zoom(factor) {
        const offset = camera.position.clone().sub(controls.target);
        offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance));
        camera.position.copy(controls.target).add(offset);
        controls.update();
        render();
      },
      reset() {
        controls.target.set(0, 0, 0);
        camera.position.copy(home);
        controls.update();
        render();
      },
    };
    resize();
    return () => {
      engine.current = null;
      observer.disconnect();
      controls.removeEventListener("change", render);
      controls.dispose();
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      if (frameId) window.cancelAnimationFrame(frameId);
      const geometries = new Set([sphere, box]);
      const materials = new Set(materialCache.values());
      scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        for (const value of Array.isArray(object.material) ? object.material : [object.material]) {
          if (value) materials.add(value);
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const value of materials) value.dispose();
      for (const texture of textures) texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [points, cells, bounds, palette, parameter, predictions, model, uncertainty, maxStd, theme]);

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
  const gradient = Array.from({ length: 9 }, (_, i) => dataColor(palette.min + (palette.max - palette.min) * i / 8, parameter));
  const disabled = !bounds || Boolean(error);
  return (
    <section className="research-twin" aria-label={trEn("Araştırma verilerinin üç boyutlu görünümü", "Three-dimensional research data view")}>
      <h3>{trEn("3D ölçüm ve", "3D observations and")} {model === "gp" ? "GP" : "IDW"} {trEn("tahmin hacmi", "estimate volume")}</h3>
      <p id={helpId}>{trEn("Küreler gözlem, saydam kutular desteklenen sorgu ızgarasıdır. Yerel metre koordinatları; derinlik aşağı doğru artar. Eksen ölçekleri eşittir. Kıyı ve batimetri gösterilmez.", "Spheres represent observations; translucent boxes represent supported query points. Coordinates are local metres, with depth increasing downwards. All axes use the same scale. Shoreline and bathymetry are not shown.")}</p>
      <div className="toolbar" role="group" aria-label={trEn("3D kamera kontrolleri", "3D camera controls")} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
        <button type="button" className="btn" disabled={disabled} onClick={() => engine.current?.rotate(-0.2)}>{trEn("Sola döndür", "Rotate left")}</button>
        <button type="button" className="btn" disabled={disabled} onClick={() => engine.current?.rotate(0.2)}>{trEn("Sağa döndür", "Rotate right")}</button>
        <button type="button" className="btn" disabled={disabled} onClick={() => engine.current?.zoom(0.8)}>{trEn("Yaklaş", "Zoom in")}</button>
        <button type="button" className="btn" disabled={disabled} onClick={() => engine.current?.zoom(1.25)}>{trEn("Uzaklaş", "Zoom out")}</button>
        <button type="button" className="btn" disabled={disabled} onClick={() => engine.current?.reset()}>{trEn("Kamerayı sıfırla", "Reset camera")}</button>
      </div>
      {error && <p role="status" className="notice warning">{error}</p>}
      {!bounds && <p role="status">{trEn("Bu seçimde konumlu gözlem veya desteklenen tahmin yok.", "This selection has no positioned observations or supported estimates.")}</p>}
      <div ref={host} tabIndex={disabled ? -1 : 0} role="region" aria-label={trEn("Etkileşimli 3D görünüm: oklarla döndürün, artı eksi ile yakınlaştırın, Home ile sıfırlayın", "Interactive 3D view: rotate with the arrow keys, zoom with plus and minus, reset with Home")} aria-describedby={helpId} onKeyDown={keyboard}
        style={{ width: "100%", height: bounds && !error ? "clamp(300px, 42vw, 460px)" : 0, overflow: "hidden", borderRadius: 8 }} />
      {bounds && <p>{points.length} {trEn("gözlem ·", "observations ·")} {cells.length} {trEn("tahmin noktası · x:", "estimate points · x:")} {number(bounds.x_m[0])}–{number(bounds.x_m[1])} {trEn("m · kuzey:", "m · north:")} {number(bounds.north_m[0])}–{number(bounds.north_m[1])} {trEn("m · derinlik:", "m · depth:")} {number(bounds.depth_m[0])}–{number(bounds.depth_m[1])} m</p>}
      <div aria-label={trEn("3D renk ve biçim göstergesi", "3D colour and shape legend")}>
        <p>{trEn("● Küre: gözlem değeri · ▧ Kutu:", "● Sphere: observation value · ▧ Box:")} {uncertainty ? trEn("GP standart sapması", "GP standard deviation") : trEn("interpolasyon", "interpolation")}</p>
        {uncertainty && model !== "gp" ? <p>{trEn("IDW istatistiksel belirsizlik üretmez. Belirsizlik için GP seçin.", "IDW does not provide statistical uncertainty. Select GP to inspect model uncertainty.")}</p> : <>
          <div aria-hidden="true" style={{ height: 12, maxWidth: 360, borderRadius: 4, background: `linear-gradient(to right, ${gradient.join(",")})` }} />
          <p>{uncertainty ? (isEnglish() ? `GP σ: 0–${number(maxStd)} ${palette.unit}; the colour range is scaled to this result. This uncertainty has not been calibrated against field data.` : `GP σ: 0–${number(maxStd)} ${palette.unit}; renk aralığı bu sonuca göre ölçeklenir. Bu, saha kalibrasyonlu güven değildir.`) : `${palette.label}: ${palette.min}–${palette.max} ${palette.unit}`}</p>
        </>}
      </div>
      <p><small>{trEn("Sürükleyerek döndürün, tekerlekle yakınlaştırın; klavyede oklar, +/− ve Home. Sayısal değerler aşağıdaki tablolarda korunur.", "Drag to rotate and use the wheel to zoom, or use the arrow keys, +/− and Home. Numerical values remain available in the tables below.")}</small></p>
    </section>
  );
}
