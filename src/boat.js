import * as THREE from "three";

// Illustrative twin-hull boat, drawn larger than scale so it stays visible.
// It faces +z; the sensor cable runs through the open middle at x = z = 0.
const SCALE = 1.25,
  FRAME = 4.9;
export const WINCH_HEIGHT = FRAME * SCALE;
export const BOAT_TOP = 7.6 * SCALE;
export const BOAT_REACH = 5.6 * SCALE;

export function buildBoat() {
  const boat = new THREE.Group();
  const paint = (color, roughness = 0.6) =>
    new THREE.MeshStandardMaterial({ color, roughness });
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    boat.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, x, y, z) =>
    add(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  const hull = paint(0xf2b134),
    deck = paint(0x136a7c),
    dark = paint(0x2b3f4b),
    metal = paint(0x8fa3ad, 0.35),
    white = paint(0xf4f7f9);

  // Hull outline seen from above, with a pointed bow.
  const outline = new THREE.Shape();
  outline.moveTo(-0.85, -4.6);
  outline.lineTo(0.85, -4.6);
  outline.lineTo(0.85, 2.6);
  outline.quadraticCurveTo(0.75, 4.2, 0, 5.2);
  outline.quadraticCurveTo(-0.75, 4.2, -0.85, 2.6);
  outline.closePath();
  for (const x of [-2.3, 2.3]) {
    const geometry = new THREE.ExtrudeGeometry(outline, {
      depth: 1.5,
      bevelEnabled: false,
    });
    geometry.rotateX(Math.PI / 2);
    add(geometry, hull, x, 1.2, 0);
    // Thruster behind each hull.
    const motor = add(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 14), dark, x, 0.1, -5);
    motor.rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.6, 0.12, 8, 20), metal, x, 0.1, -5.6);
  }

  // Two deck plates leave the middle open for the winch cable.
  box(6, 0.35, 2.6, deck, 0, 1.4, 2.4);
  box(6, 0.35, 2.6, deck, 0, 1.4, -2.7);
  // Electronics box in front, battery box at the back.
  box(2.6, 1.3, 1.7, white, 0, 2.2, 2.5);
  box(2.2, 0.14, 1.3, dark, 0, 2.92, 2.5);
  box(2.8, 0.9, 1.5, dark, 0, 2, -2.9);

  // Winch frame and drum above the opening.
  for (const x of [-1.9, 1.9]) box(0.28, 3.6, 0.28, metal, x, 3.1, 0);
  box(4.1, 0.28, 0.28, metal, 0, FRAME, 0);
  const drum = add(new THREE.CylinderGeometry(0.55, 0.55, 1.5, 18), dark, 0, FRAME, 0);
  drum.rotation.z = Math.PI / 2;

  // Positioning antenna.
  add(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), dark, 1.9, 3.4, -2.9);
  add(new THREE.CylinderGeometry(0.5, 0.5, 0.25, 16), white, 1.9, 5.3, -2.9);
  boat.scale.setScalar(SCALE);
  return boat;
}

// Direction of travel: towards the next station in transit, otherwise as it arrived.
export function boatHeading(mission, stations) {
  const last = stations.length - 1;
  const from = Math.min(
    last - 1,
    Math.max(0, mission.stationIndex - (mission.phase === "transit" ? 0 : 1)),
  );
  const a = stations[from],
    b = stations[from + 1];
  return Math.atan2(b.x - a.x, b.z - a.z);
}
