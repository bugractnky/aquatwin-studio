import test from "node:test";
import assert from "node:assert/strict";
import { analysisDefaults, formatReading, localTime, parameterSummary, sceneRecords, supportedParameters, toDisplayRecord } from "./api.js";
import { percent, setLanguage } from "./language.js";
import { recordNote } from "./serverMessages.js";
import { accepted } from "./model.js";
const packet = {
  schema_version: 1,
  id: "reading-a",
  mission_id: "mission-a",
  station_id: "S01",
  measured_at: "2026-11-25T09:00:00Z",
  actual_depth_m: 1,
  position: { local_x_m: 0, local_north_m: 0, reference_id: "demo-pond-v1" },
  parameters: { temp: { value: 23, unit: "degC", sensor_id: "t" } },
  quality: "valid",
};
test("API adapter preserves missing sensors and quality without fabricating values", () => {
  const record = toDisplayRecord(packet);
  assert.equal(record.temp, 23);
  assert.equal(record.do, null);
  assert.equal(record.quality, "ok");
  assert.equal(formatReading(record.do), "Ölçülmedi");
  assert.equal(formatReading(0, 1, "°C"), "0,0 °C");
  assert.equal(
    toDisplayRecord({ ...packet, quality: "unreviewed" }).quality,
    "unreviewed",
  );
});
test("only known local coordinates and available parameters enter schematic scene", () => {
  const record = toDisplayRecord(packet);
  assert.equal(sceneRecords([record], "temp").length, 1);
  assert.equal(sceneRecords([record], "do").length, 0);
  assert.equal(
    sceneRecords(
      [
        toDisplayRecord({
          ...packet,
          position: { latitude: 35, longitude: 33 },
        }),
      ],
      "temp",
    ).length,
    0,
  );
  assert.equal(
    sceneRecords(
      [
        toDisplayRecord({
          ...packet,
          position: { ...packet.position, reference_id: "another-lake" },
        }),
      ],
      "temp",
    ).length,
    0,
  );
});
test("API adapter rejects unsupported units instead of silently mislabelling values", () => {
  assert.throws(() =>
    toDisplayRecord({
      ...packet,
      parameters: { temp: { value: 23, unit: "F" } },
    }),
  );
  assert.throws(() => toDisplayRecord({ ...packet, schema_version: 2 }));
});
test("accepted readings are distinct across missions at the same station and depth", () => {
  const a = toDisplayRecord(packet);
  const b = { ...a, id: "reading-b", mission: "mission-b" };
  assert.equal(accepted([a, b]).length, 2);
});
test("overview summary uses valid records only and reports absence instead of zero", () => {
  const reading = (value, quality = "valid") =>
    toDisplayRecord({
      ...packet,
      quality,
      parameters: { temp: { value, unit: "degC", sensor_id: "t" } },
    });
  const records = [reading(20), reading(24), reading(90, "invalid"), reading(0, "unstable")];
  assert.deepEqual(parameterSummary(records, "temp"), { count: 2, mean: 22, min: 20, max: 24 });
  assert.equal(parameterSummary(records, "do"), null);
});
test("readings use the decimal separator of the chosen language", () => {
  assert.equal(formatReading(16.04, 1, "°C"), "16,0 °C");
  assert.equal(formatReading(1234.5, 0, "µS/cm"), "1235 µS/cm");
  setLanguage("en");
  assert.equal(formatReading(16.04, 1, "°C"), "16.0 °C");
  setLanguage("tr");
});
test("analysis starts inside the measured area and never relabels a coordinate reference", () => {
  const at = (x, north, depth, reference_id) =>
    toDisplayRecord({
      ...packet,
      actual_depth_m: depth,
      position: { local_x_m: x, local_north_m: north, reference_id },
    });
  assert.deepEqual(
    analysisDefaults([at(-20, -12, 3, "survey-a"), at(20, 14, 1.5, "survey-a"), at(900, 900, 0, "demo-pond-v1")]),
    { reference: "survey-a", x: "0", north: "1", depth: "1.5", xmin: "-28", xmax: "28", ymin: "-20", ymax: "22" },
  );
  const pond = analysisDefaults([at(-25, -8, 1, "demo-pond-v1")]);
  assert.deepEqual([pond.x, pond.north, pond.xmin, pond.ymax], ["-25", "-8", "-40", "24"]);
  const single = analysisDefaults([at(5, 5, 2, "survey-a")]);
  assert.deepEqual([single.xmin, single.xmax], ["0", "10"]);
  const gps = toDisplayRecord({ ...packet, position: { latitude: 35, longitude: 33 } });
  assert.equal(analysisDefaults([gps]).reference, "demo-pond-v1");
  assert.equal(analysisDefaults([]).depth, "1");
});
test("percentages and Türkiye time follow the chosen language", () => {
  assert.equal(percent(43), "%43");
  assert.match(localTime("2026-12-23T21:30:00Z"), /24.*2026.*00:30:00/);
  setLanguage("en");
  try {
    assert.equal(percent(43), "43%");
  } finally {
    setLanguage("tr");
  }
});
test("only the project's own sample notes are translated", () => {
  assert.equal(recordNote("Synthetic replay"), "Sentetik görev kaydı");
  assert.equal(recordNote("Probe touched mud"), "Probe touched mud");
});
test("stored parameters that are no longer supported are skipped", () => {
  const old = {
    ...packet,
    parameters: { ...packet.parameters, turb: { value: 5, unit: "NTU", sensor_id: "n" } },
  };
  assert.deepEqual(supportedParameters(old), ["temp"]);
  assert.equal("turb" in toDisplayRecord(old), false);
});
