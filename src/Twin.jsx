import { trEn, isEnglish, decimal } from "./language.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { wheelScrollsPage } from "./pageScroll.js";
import {
  STATIONS as LOCAL_STATIONS,
  PARAMS,
  bottomAt,
  predict,
  dataColor,
  vesselPosition,
} from "./model.js";
import { DEPTH_SCALE, buildPond } from "./pond.js";
import { BOAT_REACH, BOAT_TOP, WINCH_HEIGHT, boatHeading, buildBoat } from "./boat.js";
const Z = DEPTH_SCALE;
// Records use z for north; the scene's z axis points south, so everything is turned here once.
const toScene = (item) => ({ ...item, z: -item.z });
const STATIONS = LOCAL_STATIONS.map(toScene);
const bedAt = (x, z) => bottomAt(x, -z);
const fromLocal = (records) => records.map((r) => ({ ...toScene(r), source: r }));
// The middle of the outline, and where the camera stands when a view opens.
const MIDDLE = [-4, -4];
const TOP_LEFT = -14; // The top view leaves room for the note in the corner.
const cameraStart = (view) => (view === "2d" ? [TOP_LEFT, 158, MIDDLE[1] + 0.01] : [50, 92, 88]);
const cameraTarget = (view) => (view === "2d" ? [TOP_LEFT, 0, MIDDLE[1]] : [MIDDLE[0], -6, MIDDLE[1]]);
const FARTHEST = 230;
export default function Twin({
  mission,
  records,
  baseline,
  param,
  depth,
  selectedStation,
  selectedRecord,
  onSelectStation,
  onSelectRecord,
  view,
  mode,
  layer,
  theme,
  reducedMotion,
  cameraCommand,
  monitoringOnly = false,
}) {
  const host = useRef(),
    labels = useRef(),
    north = useRef(),
    engine = useRef(),
    latest = useRef(),
    [error, setError] = useState(""),
    [hover, setHover] = useState(null);
  const sceneRecords = useMemo(() => fromLocal(records), [records]),
    sceneBaseline = useMemo(() => fromLocal(baseline), [baseline]);
  latest.current = {
    mission,
    records: sceneRecords,
    baseline: sceneBaseline,
    param,
    depth,
    selectedStation,
    selectedRecord,
    onSelectStation,
    onSelectRecord,
    view,
    mode,
    layer,
    theme,
    reducedMotion,
    monitoringOnly,
  };
  useEffect(() => {
    const el = host.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setError(
        trEn("WebGL kullanılamıyor. Üstteki istasyon seçicisi, profil ve ölçüm tablosu aynı verilere erişim sağlar.", "WebGL is unavailable. The station selector, profile and measurement table provide access to the same data."),
      );
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    camera.position.set(...cameraStart(view));
    const controls = new OrbitControls(camera, renderer.domElement);
    const releaseWheel = wheelScrollsPage(el);
    controls.target.set(...cameraTarget(view));
    controls.enableDamping = true;
    controls.minDistance = 28;
    controls.maxDistance = FARTHEST;
    controls.maxPolarAngle = Math.PI * 0.48;
    scene.add(new THREE.AmbientLight(0xffffff, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(20, 60, 30);
    scene.add(sun);
    // Shore, bed and water are illustrations; measurements are drawn after them in true colour.
    const pond = buildPond();
    scene.add(pond.group);
    const above = (mesh, order = 5) => {
      mesh.renderOrder = order;
      mesh.material.transparent = true;
      return mesh;
    };
    const route = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
        STATIONS.map((s) => new THREE.Vector3(s.x, 0.15, s.z)),
      ),
      new THREE.LineDashedMaterial({
        color: 0xffffff,
        dashSize: 1,
        gapSize: 1,
        transparent: true,
        opacity: 0.85,
      }),
    );
    route.computeLineDistances();
    scene.add(above(route, 3));
    const boat = buildBoat();
    scene.add(boat);
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.7, 2.1, 14),
      new THREE.MeshStandardMaterial({
        color: 0xf2b85c,
        metalness: 0.2,
        roughness: 0.5,
      }),
    );
    scene.add(above(pod));
    const cable = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, -1, 0),
      ]),
      new THREE.LineBasicMaterial({ color: 0x546d78 }),
    );
    scene.add(above(cable));
    const stationMeshes = STATIONS.map((s) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(2, 0.3, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(s.x, 0.2, s.z);
      m.userData = { station: s.id };
      scene.add(above(m, 4));
      return m;
    });
    const vertical = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]),
      new THREE.LineDashedMaterial({
        color: 0xffc861,
        dashSize: 0.6,
        gapSize: 0.5,
      }),
    );
    scene.add(above(vertical));
    const sampleGroup = new THREE.Group(),
      fieldGroup = new THREE.Group();
    scene.add(sampleGroup, fieldGroup);
    const raycaster = new THREE.Raycaster(),
      mouse = new THREE.Vector2();
    let down = null;
    const hitAt = (e) => {
      const r = el.getBoundingClientRect();
      mouse.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        (-(e.clientY - r.top) / r.height) * 2 + 1,
      );
      raycaster.setFromCamera(mouse, camera);
      return raycaster.intersectObjects([
        ...sampleGroup.children,
        ...stationMeshes.filter((m) => m.visible),
      ])[0];
    };
    const pointerdown = (e) => {
      down = [e.clientX, e.clientY];
    };
    const click = (e) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5)
        return;
      const h = hitAt(e);
      if (h) {
        if (h.object.userData.record)
          latest.current.onSelectRecord(h.object.userData.record.source);
        else latest.current.onSelectStation(h.object.userData.station);
      }
    };
    const move = (e) => {
      const h = hitAt(e);
      if (!h) {
        setHover(null);
        return;
      }
      const r = h.object.userData.record;
      setHover(
        r
          ? {
              title: `${r.station} · ${decimal(r.depth, 1)} m`,
              text: (isEnglish() ? `${decimal(r[latest.current.param], PARAMS[latest.current.param].digits)} ${PARAMS[latest.current.param].unit} · ${r.quality === "ok" ? "Valid" : "Unstable"}` : `${decimal(r[latest.current.param], PARAMS[latest.current.param].digits)} ${PARAMS[latest.current.param].unit} · ${r.quality === "ok" ? "Geçerli" : "Kararsız"}`),
            }
          : {
              title: h.object.userData.station,
              text: trEn("İstasyon profilini seç", "Select station profile"),
            },
      );
    };
    const leave = () => setHover(null);
    const contextLost = (e) => {
      e.preventDefault();
      setError(
        trEn("3D bağlamı kayboldu. Sayfayı yenileyin veya profil/tablo ile devam edin.", "The 3D context was lost. Refresh the page or continue with the profile and table."),
      );
    };
    renderer.domElement.addEventListener("pointerdown", pointerdown);
    renderer.domElement.addEventListener("click", click);
    renderer.domElement.addEventListener("pointermove", move);
    renderer.domElement.addEventListener("pointerleave", leave);
    renderer.domElement.addEventListener("webglcontextlost", contextLost);
    const resize = new ResizeObserver(() => {
      renderer.setSize(el.clientWidth, el.clientHeight);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
    });
    resize.observe(el);
    let signature = "",
      lastView,
      lastTheme,
      lastHeading,
      raf;
    function clear(group) {
      while (group.children.length) {
        const o = group.children[0];
        group.remove(o);
        o.geometry?.dispose();
        o.material?.dispose();
      }
    }
    function animate(time) {
      const s = latest.current;
      if (lastTheme !== s.theme) {
        lastTheme = s.theme;
        pond.paint(s.theme);
        cable.material.color.set(s.theme === "light" ? "#123b4c" : "#dff3f6");
      }
      if (lastView !== s.view) {
        lastView = s.view;
        camera.position.set(
          ...cameraStart(s.view),
        );
        controls.target.set(...cameraTarget(s.view));
        controls.enableRotate = s.view !== "2d";
      }
      pond.update(time, camera, s.reducedMotion);
      const measuredHere = (id) => !s.monitoringOnly || s.records.some((r) => r.station === id);
      stationMeshes.forEach((m) => { m.visible = measuredHere(m.userData.station); });
      route.visible = !s.monitoringOnly;
      boat.visible = !s.monitoringOnly;
      cable.visible = !s.monitoringOnly;
      const v = toScene(vesselPosition(s.mission));
      boat.position.set(
        v.x,
        s.reducedMotion ? 0 : Math.sin(time * 0.0015) * 0.035,
        v.z,
      );
      const heading = boatHeading(s.mission, STATIONS);
      if (heading !== lastHeading) {
        // Turn the short way round; the first drawing starts in place.
        const turn = Math.atan2(
          Math.sin(heading - boat.rotation.y),
          Math.cos(heading - boat.rotation.y),
        );
        if (lastHeading === undefined || s.reducedMotion || Math.abs(turn) < 0.01) {
          boat.rotation.y = heading;
          lastHeading = heading;
        } else boat.rotation.y += turn * 0.06;
      }
      pod.position.set(v.x, -s.mission.depth * Z - 0.5, v.z);
      pod.visible =
        !s.monitoringOnly && (s.view !== "2d" || s.mission.depth === 0);
      cable.geometry.setFromPoints([
        new THREE.Vector3(v.x, WINCH_HEIGHT, v.z),
        new THREE.Vector3(v.x, -s.mission.depth * Z, v.z),
      ]);
      const selected =
        STATIONS.find((st) => st.id === s.selectedStation) ||
        s.records.filter((r) => r.station === s.selectedStation).map((r) => ({ x: r.x, z: r.z, bottom: bedAt(r.x, r.z) }))[0] ||
        STATIONS[0];
      vertical.geometry.setFromPoints([
        new THREE.Vector3(selected.x, 0, selected.z),
        new THREE.Vector3(selected.x, -selected.bottom * Z, selected.z),
      ]);
      vertical.computeLineDistances();
      const sig = JSON.stringify([
        s.records.map((r) => r.id),
        s.param,
        s.depth,
        s.selectedStation,
        s.selectedRecord?.id,
        s.mode,
        s.layer,
        s.view,
      ]);
      if (signature !== sig) {
        signature = sig;
        clear(sampleGroup);
        clear(fieldGroup);
        stationMeshes.forEach((m) =>
          m.material.color.set(
            m.userData.station === s.selectedStation ? "#ff9d2e" : "#ffffff",
          ),
        );
        s.records.forEach((r) => {
          const chosen = s.selectedRecord?.id === r.id;
          const color =
            r.quality === "ok" ? dataColor(r[s.param], s.param) : "#b64a37";
          const mesh = new THREE.Mesh(
            r.quality === "ok"
              ? new THREE.SphereGeometry(
                  chosen
                    ? 2
                    : Math.abs(r.depth - s.depth) < 0.6
                      ? 1.65
                      : 1.3,
                  20,
                  14,
                )
              : new THREE.OctahedronGeometry(1.9),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 1,
            }),
          );
          mesh.renderOrder = 6;
          mesh.position.set(r.x, -r.depth * Z, r.z);
          mesh.userData = { record: r };
          // A white edge keeps every value readable on the water; clicking it selects the same record.
          const edge = new THREE.Mesh(
            mesh.geometry.clone(),
            new THREE.MeshBasicMaterial({ color: "#ffffff", side: THREE.BackSide, transparent: true }),
          );
          edge.scale.setScalar(1.25);
          edge.position.copy(mesh.position);
          edge.renderOrder = 5;
          edge.userData = { record: r };
          sampleGroup.add(mesh, edge);
          if (chosen) {
            const ring = new THREE.Mesh(
              new THREE.TorusGeometry(3.1, 0.27, 8, 32),
              new THREE.MeshBasicMaterial({ color: "#ff9d2e", transparent: true }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.renderOrder = 6;
            ring.position.copy(mesh.position);
            ring.userData = { record: r };
            sampleGroup.add(ring);
          }
        });
        if (
          s.layer !== "points" &&
          s.records.filter((r) => r.quality === "ok").length >= 4
        ) {
          const vertices = [],
            colors = [];
          const addQuad = (corners, pred) => {
            let color;
            if (s.mode === "delta") {
              const base = predict(s.baseline, s.param, pred.x, pred.z, pred.d);
              color = dataColor(pred.value, s.param, {
                mode: "delta",
                delta: base ? pred.value - base.value : 0,
              });
            } else
              color = dataColor(pred.value, s.param, {
                mode: s.mode,
                support: pred.support,
              });
            const c = new THREE.Color(color);
            for (const i of [0, 1, 2, 0, 2, 3]) {
              vertices.push(...corners[i]);
              colors.push(c.r, c.g, c.b);
            }
          };
          if (s.layer === "section") {
            for (let x = -55; x < 50; x += 2.5)
              for (let d = 0.1; d < 4.6; d += 0.2) {
                if (
                  bedAt(x, selected.z) < d + 0.2 ||
                  bedAt(x + 2.5, selected.z) < d + 0.2
                )
                  continue;
                const p = predict(s.records, s.param, x, selected.z, d);
                if (p)
                  addQuad(
                    [
                      [x, -d * Z, selected.z],
                      [x + 2.5, -d * Z, selected.z],
                      [x + 2.5, -(d + 0.2) * Z, selected.z],
                      [x, -(d + 0.2) * Z, selected.z],
                    ],
                    { ...p, x, z: selected.z, d },
                  );
              }
          } else
            for (let x = -56; x < 50; x += 2)
              for (let z = -58; z < 50; z += 2) {
                if (
                  ![
                    [x, z],
                    [x + 2, z],
                    [x + 2, z + 2],
                    [x, z + 2],
                  ].every(([a, b]) => bedAt(a, b) >= s.depth)
                )
                  continue;
                const p = predict(s.records, s.param, x + 1, z + 1, s.depth);
                if (p)
                  addQuad(
                    [
                      [x, -s.depth * Z, z],
                      [x + 2, -s.depth * Z, z],
                      [x + 2, -s.depth * Z, z + 2],
                      [x, -s.depth * Z, z + 2],
                    ],
                    { ...p, x: x + 1, z: z + 1, d: s.depth },
                  );
              }
          const g = new THREE.BufferGeometry();
          g.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(vertices, 3),
          );
          g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
          const m = new THREE.Mesh(
            g,
            new THREE.MeshBasicMaterial({
              vertexColors: true,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 1,
              depthWrite: true,
            }),
          );
          m.renderOrder = 4;
          fieldGroup.add(m);
        }
      }
      controls.update();
      renderer.render(scene, camera);
      const width = el.clientWidth,
        height = el.clientHeight;
      if (labels.current) {
        const nodes = labels.current.children;
        const boatAt = (st) =>
          boat.visible && Math.hypot(v.x - st.x, v.z - st.z) < BOAT_REACH;
        STATIONS.forEach((st, i) => {
          const p = new THREE.Vector3(
              st.x,
              // The label stays above the boat while it is at this station.
              boatAt(st) ? BOAT_TOP : 1.6,
              s.view === "2d" && boatAt(st) ? st.z - BOAT_REACH : st.z,
            ).project(camera),
            node = nodes[i];
          if (node) {
            node.style.transform = `translate(${(p.x * 0.5 + 0.5) * width}px,${(-p.y * 0.5 + 0.5) * height}px) translate(-50%,-100%)`;
            node.style.visibility = p.z > 1 || !measuredHere(st.id) ? "hidden" : "visible";
          }
        });
        // The surface label moves aside when the boat is at the selected station.
        const side = new THREE.Vector3(selected.x, 0, selected.z)
          .addScaledVector(
            new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0),
            -BOAT_REACH,
          )
          .project(camera);
        for (let d = 0; d <= 4; d++) {
          const p = new THREE.Vector3(selected.x, -d * Z, selected.z).project(
              camera,
            ),
            node = nodes[5 + d];
          if (d === 0 && boatAt(selected)) p.x = side.x;
          if (node) {
            // Left of the line: in the opening view the next stations are on its right.
            node.style.transform = `translate(${(p.x * 0.5 + 0.5) * width - 12}px,${(-p.y * 0.5 + 0.5) * height}px) translate(-100%,-50%)`;
            node.style.display =
              s.view === "2d" || d > selected.bottom ? "none" : "block";
          }
        }
      }
      if (north.current) {
        const a = controls.target.clone().project(camera),
          b = controls.target
            .clone()
            .add(new THREE.Vector3(0, 0, -10))
            .project(camera);
        const angle =
          (Math.atan2((b.x - a.x) * width, (b.y - a.y) * height) * 180) /
          Math.PI;
        north.current.style.transform = `rotate(${angle}deg)`;
      }
      raf = requestAnimationFrame(animate);
    }
    raf = requestAnimationFrame(animate);
    engine.current = { camera, controls };
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      releaseWheel();
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", pointerdown);
      renderer.domElement.removeEventListener("click", click);
      renderer.domElement.removeEventListener("pointermove", move);
      renderer.domElement.removeEventListener("pointerleave", leave);
      renderer.domElement.removeEventListener("webglcontextlost", contextLost);
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material)
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
            m.dispose(),
          );
      });
      renderer.dispose();
      el.replaceChildren();
      engine.current = null;
    };
  }, []);
  useEffect(() => {
    if (!engine.current || !cameraCommand) return;
    const { camera, controls } = engine.current;
    const delta = camera.position.clone().sub(controls.target);
    const sph = new THREE.Spherical().setFromVector3(delta);
    switch (cameraCommand.action) {
      case "left":
        sph.theta -= Math.PI / 10;
        break;
      case "right":
        sph.theta += Math.PI / 10;
        break;
      case "up":
        sph.phi = Math.max(0.12, sph.phi - 0.15);
        break;
      case "down":
        sph.phi = Math.min(Math.PI * 0.48, sph.phi + 0.15);
        break;
      case "in":
        sph.radius = Math.max(28, sph.radius * 0.85);
        break;
      case "out":
        sph.radius = Math.min(FARTHEST, sph.radius * 1.15);
        break;
      default:
        camera.position.set(
          ...cameraStart(view),
        );
        controls.target.set(...cameraTarget(view));
        controls.update();
        return;
    }
    camera.position
      .copy(controls.target)
      .add(new THREE.Vector3().setFromSpherical(sph));
    controls.update();
  }, [cameraCommand]);
  return (
    <div className="scene-shell">
      <div
        className="webgl-host"
        ref={host}
        role="img"
        aria-label={(isEnglish() ? `Schematic ${view === "2d" ? "top-down" : "3D"} pond. Selected station ${selectedStation}, depth ${depth} metres. Equivalent data in profile and table.` : `Şematik ${view === "2d" ? "üstten" : "3D"} gölet. Seçili istasyon ${selectedStation}, derinlik ${depth} metre. Eşdeğer veriler profil ve tabloda.`)}
      />
      <div className="scene-labels" ref={labels} aria-hidden="true">
        {STATIONS.map((s) => (
          <span
            key={s.id}
            className={
              s.id === selectedStation
                ? "station-label picked"
                : "station-label"
            }
          >
            {s.id}
          </span>
        ))}
        {[0, 1, 2, 3, 4].map((d) => (
          <span className="depth-label" key={d}>
            {d} m
          </span>
        ))}
      </div>
      <div className="scene-compass" aria-hidden="true">
        <span ref={north}>↑</span>
        <strong>N</strong>
      </div>
      <div className="scene-note">
        {trEn("Kıyı şekli uydu görüntüsünden, yaklaşık", "Shore outline from a satellite image, approximate")}
        <br />
        {trEn(`Dip temsilî, derinlik ölçülmedi · ${Z}× abartılı`, `Illustrative bed, depth not measured · exaggerated ${Z}×`)}
        <br />
        {monitoringOnly
          ? trEn("Bitkiler temsilî", "Plants are illustrative")
          : trEn("Bot, bitkiler ve istasyonlar temsilî", "Boat, plants and stations are illustrative")}
      </div>
      {hover && (
        <div className="scene-tooltip">
          <strong>{hover.title}</strong>
          <span>{hover.text}</span>
        </div>
      )}
      {error && (
        <div className="scene-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
