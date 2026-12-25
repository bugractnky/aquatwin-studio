import test from "node:test";
import assert from "node:assert/strict";
import { setLanguage } from "./language.js";
import { readFileSync } from "node:fs";
import { bottomAt, inside } from "./model.js";
import { POND_REFERENCE, RESEARCH_DEFAULTS, researchBox, researchGrid, researchSelection, inclusiveFrame, researchBody, slicePredictions, periodRange, defaultMissionIds, frameAt, periodLabel, depthExaggeration } from "./research.js";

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

test("the 4D view opens with same-source missions only, the chosen one first and at most 24", () => {
  const chosen = { id: "chosen", source: "simulated" };
  const missions = [{ id: "new", source: "simulated" }, { id: "boat", source: "device" }, chosen, { id: "old", source: "simulated" }];
  assert.deepEqual(defaultMissionIds(chosen, missions), ["chosen", "new", "old"]);
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, source: "simulated" }));
  const ids = defaultMissionIds(many[39], many);
  assert.equal(ids.length, 24);
  assert.equal(ids[0], "m39");
  assert.equal(new Set(ids).size, 24);
});

test("the calculated box follows the measurements only when the default does not contain them", () => {
  const at = (x, z, depth, reference_id = "survey-a") => ({ x, z, depth, reference_id });
  const standard = { xmin: "-30", xmax: "30", ymin: "-20", ymax: "20", dmin: "1", dmax: "3" };
  assert.deepEqual(researchBox([], "survey-a"), standard);
  assert.deepEqual(researchBox([at(-20, -12, 1), at(20, 14, 3)], "survey-a"), standard);
  assert.deepEqual(researchBox([at(900, 900, 40, "elsewhere"), at(null, null, 2)], "survey-a"), standard);
  assert.deepEqual(
    researchBox([at(100, 60, 0.5), at(150, 80, 6)], "survey-a"),
    { xmin: "90", xmax: "160", ymin: "50", ymax: "90", dmin: "0.5", dmax: "6" },
  );
  const surface = researchBox([at(0, 0, 0)], "survey-a");
  assert.deepEqual([surface.xmin, surface.dmin, surface.dmax], ["-30", "0", "1"]);
  assert.equal(researchGrid({ ...RESEARCH_DEFAULTS, ...surface }).length, 147);
});

test("the opening period contains the requested time and falls back to the latest one", () => {
  const frames = [
    { start: "2026-01-01T00:00:00+00:00", end: "2026-02-01T00:00:00+00:00" },
    { start: "2026-07-01T00:00:00+00:00", end: "2026-08-01T00:00:00+00:00" },
    { start: "2026-12-01T00:00:00+00:00", end: "2027-01-01T00:00:00+00:00" },
  ];
  assert.equal(frameAt(frames, "2026-07-15T09:00:00Z"), 1);
  assert.equal(frameAt(frames, "2026-02-01T00:00:00Z"), 2, "period ends are exclusive");
  assert.equal(frameAt(frames, undefined), 2);
  assert.equal(frameAt([], "2026-07-15T09:00:00Z"), 0);
});

test("period names use the full UTC calendar period in both languages", () => {
  const july = { start: "2026-07-01T00:00:00+00:00", end: "2026-08-01T00:00:00+00:00" };
  assert.equal(periodLabel(july, "month"), "Temmuz 2026");
  assert.equal(periodLabel(july, "month", true), "Tem 2026");
  assert.equal(periodLabel(july, "season"), "2026 3. çeyrek");
  assert.equal(periodLabel(july, "year"), "2026");
  // A range that starts mid-week still names the whole Monday-to-Sunday week.
  const week = { start: "2026-12-16T00:00:00+00:00", end: "2026-12-21T00:00:00+00:00", calendar_start: "2026-12-14T00:00:00+00:00", calendar_end: "2026-12-21T00:00:00+00:00" };
  assert.equal(periodLabel(week, "week"), "14 Ara 2026 – 20 Ara 2026");
  setLanguage("en");
  try {
    assert.equal(periodLabel(july, "month"), "July 2026");
    assert.equal(periodLabel(july, "season"), "Q3 2026");
  } finally {
    setLanguage("tr");
  }
});

test("depth is only exaggerated for shallow volumes and never beyond the labelled steps", () => {
  assert.equal(depthExaggeration(60, 2), 10);
  assert.equal(depthExaggeration(60, 4), 5);
  assert.equal(depthExaggeration(10, 10), 1);
  assert.equal(depthExaggeration(60, 0), 1);
  assert.equal(depthExaggeration(0, 2), 1);
});

test("a period range covers what is drawn and refuses a flat or empty period", () => {
  const cell = (kind, value) => ({ gp: { kind, value }, idw: { kind: "no_support", value: null } });
  const analysis = { observations: [{ value: 16 }, { value: 17 }], predictions: [cell("gp_estimate", 17.5), cell("no_support", 99)] };
  assert.deepEqual(periodRange(analysis, "gp"), [16, 17.5]);
  assert.deepEqual(periodRange(analysis, "idw"), [16, 17]);
  assert.equal(periodRange({ observations: [{ value: 5 }], predictions: [] }, "gp"), null);
  assert.equal(periodRange(null, "gp"), null);
});

test("the pond grid stays inside the shore, above the schematic bed and within the API limit", () => {
  const box = researchBox([{ x: 0, z: 0, depth: 1, reference_id: POND_REFERENCE }], POND_REFERENCE);
  const points = researchGrid({ ...RESEARCH_DEFAULTS, ...box, reference_id: POND_REFERENCE });
  assert.ok(points.length > 500 && points.length <= 800, String(points.length));
  assert.ok(points.every((p) => inside(p.x_m, p.north_m) && bottomAt(p.x_m, p.north_m) >= p.depth_m));
  assert.throws(() => researchGrid({ ...RESEARCH_DEFAULTS, ...box, reference_id: POND_REFERENCE, dmin: "20", dmax: "30" }), /dışında/);
});

test("synthetic pond stations lie inside the outline and leave no wide gap", () => {
  const source = readFileSync(new URL("../backend/send_research_fixture.py", import.meta.url), "utf8");
  const stations = [...source.matchAll(/\("G\d+", (-?\d+), (-?\d+), (\d)\)/g)].map((m) => m.slice(1).map(Number));
  assert.equal(stations.length, 24);
  for (const [x, north, depths] of stations) assert.ok(bottomAt(x, north) >= depths + 0.4, `${x}, ${north}`);
  for (let x = -55; x < 50; x += 2)
    for (let north = -50; north < 58; north += 2)
      if (inside(x, north)) assert.ok(Math.min(...stations.map((s) => Math.hypot(s[0] - x, s[1] - north))) < 15);
});

test("missions of one series open together; every mission can still be selected", () => {
  const named = (name) => ({ id: name, name, source: "simulated" });
  const missions = ["Sentetik gölet | 2026-02", "Sentetik gölet | 2026-01", "Sentetik araştırma | 2026-01", "Test"].map(named);
  assert.deepEqual(defaultMissionIds(missions[1], missions), ["Sentetik gölet | 2026-01", "Sentetik gölet | 2026-02"]);
  assert.equal(defaultMissionIds(missions[1], missions, 24, false).length, 4);
  assert.equal(defaultMissionIds(missions[3], missions).length, 4);
});
