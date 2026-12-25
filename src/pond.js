import * as THREE from "three";
import { bottomAt } from "./model.js";
import { SHORE_POINTS, shoreRadius } from "./shoreline.js";

// The pond around the measurements. The outline follows the satellite image (see shoreline.js);
// the bed, water, shore and plants are illustrations, not measured data. Everything is drawn before the measurements and never hides or tints them.
export const DEPTH_SCALE = 8; // Visual exaggeration of depth.
const WATER_ORDER = 2;
const degrees = (angle) => ((((angle * 180) / Math.PI) % 360) + 360) % 360;
// In the image a pale paved bank follows the south-west shore and trees stand to the south.
const paved = (angle) =>
  THREE.MathUtils.smoothstep(degrees(angle), 100, 108) * (1 - THREE.MathUtils.smoothstep(degrees(angle), 146, 154));
const wooded = (angle) => degrees(angle) > 52 && degrees(angle) < 98;

const THEMES = {
  light: { emptyShallow: "#eef2f1", emptyDeep: "#b9c7ca", sand: "#e8d5a5", paved: "#d9d6cd", grass: "#8fbf72", grassDark: "#5f9d59", bedShallow: "#dcc994", bedDeep: "#2f7f86", shallow: "#8fe0d6", deep: "#1583a6", sky: "#f2fbff", light: 1 },
  dark: { emptyShallow: "#31444c", emptyDeep: "#16252c", sand: "#7d755c", paved: "#6f7474", grass: "#3d6246", grassDark: "#26483a", bedShallow: "#6d6a55", bedDeep: "#123f50", shallow: "#2f8b92", deep: "#0a4a68", sky: "#9fd3e6", light: 0.55 },
};

// Repeatable pseudo-random numbers, so the shore looks the same on every visit.
function random(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

// Rings of points that follow the shore; `at` returns the height for a radius factor and an angle.
function rings(radii, at) {
  const segments = SHORE_POINTS,
    factors = [],
    positions = [],
    index = [];
  radii.forEach((r, i) => {
    for (let j = 0; j <= segments; j++) {
      const angle = (j / segments) * Math.PI * 2;
      const reach = shoreRadius(angle) * r,
        x = reach * Math.cos(angle),
        z = reach * Math.sin(angle);
      positions.push(x, at(r, x, z), z);
      factors.push(r);
      if (i && j) {
        const c = i * (segments + 1) + j,
          p = c - segments - 1;
        index.push(p - 1, p, c - 1, p, c, c - 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("factor", new THREE.Float32BufferAttribute(factors, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const waterMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      shallow: { value: new THREE.Color() },
      deep: { value: new THREE.Color() },
      sky: { value: new THREE.Color() },
    },
    vertexShader: `
      attribute float factor;
      varying vec3 place;
      varying float r;
      void main() {
        place = position;
        r = factor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 shallow, deep, sky;
      varying vec3 place;
      varying float r;
      vec2 slope(vec2 p) {
        vec2 s = vec2(0.0);
        s += vec2(0.80, 0.60) * cos(dot(p, vec2(0.80, 0.60)) * 0.55 + time * 0.9);
        s += vec2(-0.55, 0.83) * cos(dot(p, vec2(-0.55, 0.83)) * 0.95 + time * 1.2);
        s += vec2(0.98, -0.20) * cos(dot(p, vec2(0.98, -0.20)) * 1.70 - time * 1.5 + sin(p.y * 0.4));
        s += vec2(0.25, 0.97) * cos(dot(p, vec2(0.25, 0.97)) * 2.60 + time * 1.9 + sin(p.x * 0.3));
        return s * 0.055;
      }
      void main() {
        float depth = sqrt(max(0.0, 1.0 - r * r));
        vec2 s = slope(place.xz);
        vec3 normal = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 eye = normalize(cameraPosition - place);
        float fresnel = pow(1.0 - max(dot(normal, eye), 0.0), 3.0);
        float glint = pow(max(dot(normal, normalize(eye + normalize(vec3(-0.45, 0.75, -0.5)))), 0.0), 160.0);
        vec3 color = mix(shallow, deep, smoothstep(0.15, 0.95, depth));
        color += (s.x + s.y) * 0.35;
        color = mix(color, sky, fresnel * 0.55) + glint * 0.35;
        float wave = sin(atan(place.z, place.x) * 26.0 + time * 0.7) * 0.004;
        float foam = smoothstep(0.972 + wave, 0.992 + wave, r);
        color = mix(color, sky, foam * 0.6);
        gl_FragColor = vec4(color, clamp(mix(0.42, 0.62, depth) + fresnel * 0.2 + glint * 0.25 + foam * 0.2, 0.0, 0.9));
        #include <colorspace_fragment>
      }`,
  });

// With `water: false` the bowl is empty and grey, for views that fill it with data colours.
export function buildPond({ water: filled = true } = {}) {
  const group = new THREE.Group();
  const add = (mesh, order) => {
    mesh.renderOrder = order;
    group.add(mesh);
    return mesh;
  };
  const ground = () =>
    new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const bumps = (x, z) => Math.sin(x * 0.21) * Math.cos(z * 0.27) + 0.5 * Math.sin(x * 0.47 + z * 0.39);

  // The far side of the bed is seen from above; its near side faces away and is not drawn.
  const bed = add(
    new THREE.Mesh(
      rings([0.001, ...Array.from({ length: 26 }, (_, i) => Math.sin(((i + 1) / 26) * (Math.PI / 2)) * 0.9999)], (r, x, z) =>
        -bottomAt(x, -z) * DEPTH_SCALE),
      ground(),
    ),
    0,
  );
  const bank = add(new THREE.Mesh(rings([0.9999, 1.02], (r) => (r < 1 ? -0.4 * DEPTH_SCALE : 0.25)), ground()), 0);
  const land = add(
    new THREE.Mesh(
      rings([1.015, 1.05, 1.1, 1.17, 1.25, 1.34, 1.44, 1.56], (r, x, z) =>
        0.25 + (r - 1.015) * (3 + 2 * bumps(x, z))),
      ground(),
    ),
    1,
  );

  // One thin line per metre of depth keeps the shape of the bed readable.
  const contour = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false });
  for (const depth of [1, 2, 3, 4]) {
    const r = Math.sqrt(1 - ((depth - 0.4) / 4.3) ** 2);
    const points = Array.from({ length: SHORE_POINTS }, (_, i) => {
      const a = (i / SHORE_POINTS) * Math.PI * 2,
        reach = shoreRadius(a) * r;
      return new THREE.Vector3(reach * Math.cos(a), -depth * DEPTH_SCALE, reach * Math.sin(a));
    });
    add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), contour), 1);
  }

  const surface = rings([0.001, 0.2, 0.4, 0.6, 0.75, 0.86, 0.93, 0.97, 1.01], () => 0);
  const water = add(new THREE.Mesh(surface, waterMaterial()), WATER_ORDER);
  water.visible = filled;

  // Reeds, stones and bushes. A clump between the camera and the pond shrinks away.
  const solid = (color) => new THREE.MeshLambertMaterial({ color });
  const materials = {
    reed: solid("#6f9a4a"), tip: solid("#8a5a35"), stone: solid("#a9b0ab"), bush: solid("#5d9a5b"), bushLight: solid("#83b56a"),
  };
  const base = Object.fromEntries(Object.entries(materials).map(([key, m]) => [key, m.color.clone()]));
  const blade = new THREE.CylinderGeometry(0.04, 0.13, 1, 5),
    tip = new THREE.CapsuleGeometry(0.16, 0.5, 2, 6),
    stone = new THREE.DodecahedronGeometry(1, 0),
    leaf = new THREE.IcosahedronGeometry(1, 1);
  const next = random(491);
  const clumps = [];
  for (let i = 0; i < 54; i++) {
    const angle = ((i + next() * 0.7) / 54) * Math.PI * 2,
      kind = wooded(angle) ? 2 : i % 3,
      r = kind === 2 ? 1.2 + next() * 0.14 : 1.03 + next() * 0.035,
      clump = new THREE.Group();
    if (paved(angle) > 0.1) continue;
    const place = (geometry, material, x, y, z, sx, sy = sx, sz = sx) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      clump.add(mesh);
      return mesh;
    };
    if (kind === 0)
      for (let k = 0; k < 9; k++) {
        const x = (next() - 0.5) * 3, z = (next() - 0.5) * 2.2, h = 2.4 + next() * 2.2;
        place(blade, materials.reed, x, h / 2, z, 1, h, 1).rotation.z = (next() - 0.5) * 0.18;
        if (k % 3 === 0) place(tip, materials.tip, x, h, z, 1);
      }
    else if (kind === 1)
      for (let k = 0; k < 4; k++) {
        const size = 0.4 + next() * 0.75;
        place(stone, materials.stone, (next() - 0.5) * 3.4, size * 0.3, (next() - 0.5) * 2, size, size * 0.7, size).rotation.y = next() * 3;
      }
    else
      for (let k = 0; k < 4; k++) {
        const size = (1.3 + next() * 1.3) * (wooded(angle) ? 1.7 : 1);
        place(leaf, k % 2 ? materials.bush : materials.bushLight, (next() - 0.5) * 4, size * 0.6, (next() - 0.5) * 3, size, size * 0.85, size);
      }
    const reach = shoreRadius(angle) * r;
    clump.position.set(reach * Math.cos(angle), 0.4, reach * Math.sin(angle));
    group.add(clump);
    clumps.push(clump);
  }

  function paint(theme) {
    const c = Object.fromEntries(Object.entries(THEMES[theme] || THEMES.light).map(([key, value]) => [key, key === "light" ? value : new THREE.Color(value)]));
    const color = new THREE.Color();
    const tint = (mesh, pick) => {
      const p = mesh.geometry.attributes.position,
        factor = mesh.geometry.attributes.factor,
        values = [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), alpha = pick(factor.getX(i), x, z);
        values.push(color.r, color.g, color.b, alpha);
      }
      mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(values, 4));
    };
    tint(bed, (r) => {
      (filled ? color.copy(c.bedShallow) : color.copy(c.emptyShallow)).lerp(filled ? c.bedDeep : c.emptyDeep, Math.sqrt(Math.max(0, 1 - r * r)) ** 1.3);
      return 1;
    });
    tint(bank, () => {
      color.copy(c.sand);
      return 1;
    });
    tint(land, (r, x, z) => {
      color.copy(c.grass).lerp(c.grassDark, 0.5 + 0.3 * bumps(x, z));
      color.lerp(c.sand, 1 - THREE.MathUtils.smoothstep(r, 1.03, 1.1));
      color.lerp(c.paved, paved(Math.atan2(z, x)) * (1 - THREE.MathUtils.smoothstep(r, 1.2, 1.32)));
      return 1 - THREE.MathUtils.smoothstep(r, 1.28, 1.56); // Fades out: the surroundings are not mapped.
    });
    for (const key of ["shallow", "deep", "sky"]) water.material.uniforms[key].value.copy(c[key]);
    for (const [key, m] of Object.entries(materials)) m.color.copy(base[key]).multiplyScalar(c.light);
    contour.opacity = theme === "dark" ? 0.2 : 0.32;
  }

  function update(time, camera, still) {
    if (!still) water.material.uniforms.time.value = time * 0.001;
    const flat = Math.hypot(camera.position.x, camera.position.z);
    const high = camera.position.y > flat * 2.2;
    for (const clump of clumps) {
      const length = Math.hypot(clump.position.x, clump.position.z) || 1;
      const towards = (clump.position.x * camera.position.x + clump.position.z * camera.position.z) / (length * (flat || 1));
      const target = high || towards < 0.2 ? 1 : 0.001;
      const size = still ? target : clump.scale.x + (target - clump.scale.x) * 0.12;
      clump.scale.setScalar(size);
      clump.visible = size > 0.02;
    }
  }
  function dispose() {
    const items = new Set([...Object.values(materials), blade, tip, stone, leaf]);
    group.traverse((o) => {
      if (o.geometry) items.add(o.geometry);
      if (o.material) items.add(o.material);
    });
    for (const item of items) item.dispose();
  }
  return { group, paint, update, dispose };
}
