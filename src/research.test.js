import test from "node:test";
import assert from "node:assert/strict";
import { RESEARCH_DEFAULTS, researchGrid, researchSelection, inclusiveFrame, researchBody, slicePredictions } from "./research.js";

test("research grid spans the full 3D bounds and keeps zero depth rather than dropping it", () => {
  const points = researchGrid({ ...RESEARCH_DEFAULTS, dmin: "0", dmax: "4" });
  assert.equal(points.length, 147);
  assert.deepEqual(points[0], { x_m: -30, north_m: -20, depth_m: 0 });
  assert.deepEqual(points.at(-1), { x_m: 30, north_m: 20, depth_m: 4 });
  assert.deepEqual([...new Set(points.map((p) => p.depth_m))], [0, 2, 4]);
  assert.throws(() => researchGrid({ ...RESEARCH_DEFAULTS, xmin: "" }), /sayı/);
  assert.throws(() => researchGrid({ ...RESEARCH_DEFAULTS, dmin: "-1" }), /derinlikler/);
});

test("research selection requires explicit data scope and GPS origin", () => {
  assert.throws(() => researchSelection(RESEARCH_DEFAULTS, []), /görev seçin/);
  assert.throws(() => researchSelection(RESEARCH_DEFAULTS, Array.from({ length: 25 }, (_, i) => String(i))), /görev seçin/);
  assert.throws(() => researchSelection({ ...RESEARCH_DEFAULTS, reference_id: "wgs84-enu-v1" }, ["a"]), /enlemi/);
  const body = researchBody({ ...RESEARCH_DEFAULTS, reference_id: "wgs84-enu-v1", latitude: "0", longitude: "0" }, ["a", "a"]);
  assert.deepEqual(body.origin, { latitude: 0, longitude: 0 });
  assert.deepEqual(body.mission_ids, ["a"]);
  assert.throws(() => researchSelection({ ...RESEARCH_DEFAULTS, start: "2026-02-01T00:00Z", end: "2026-01-01T00:00Z" }, ["a"]), /Başlangıç/);
});

test("UTC historical frames cannot accidentally include the next calendar period", () => {
  const frame = inclusiveFrame({ start: "2026-01-01T00:00:00Z", end: "2026-02-01T00:00:00Z" });
  assert.equal(frame.start, "2026-01-01T00:00:00.000000Z");
  assert.equal(frame.end, "2026-01-31T23:59:59.999999Z");
  assert.deepEqual(slicePredictions([{ depth_m: 0, gp: { value: 0 } }, { depth_m: 1 }], "0"), [{ depth_m: 0, gp: { value: 0 } }]);
  assert.throws(() => inclusiveFrame({ start: "2026-02-01", end: "2026-01-01" }), /sınırları/);
  assert.equal(inclusiveFrame({ start: "2026-01-01T00:00:00Z", end: "2026-01-31T12:00:00.000001Z" }).end, "2026-01-31T12:00:00.000000Z");
});
