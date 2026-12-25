import { inside } from "./model.js";
import { trEn, isEnglish, decimal } from "./language.js";
import { serverFetch } from "./serverMessages.js";
// Boundary between the versioned API contract and the existing chart/table model.
const UNITS = { temp: "degC", ph: "1", do: "mg/L", ec: "uS/cm" };
// Older stored records can hold parameters that are no longer supported; screens skip them.
export const supportedParameters = (packet) =>
  Object.keys(packet.parameters).filter((key) => Object.hasOwn(UNITS, key));
export const QUALITY_LABELS = {
  get ok() { return trEn("Geçerli", "Valid"); },
  get unstable() { return trEn("Kararsız", "Unstable"); },
  get invalid() { return trEn("Geçersiz", "Invalid"); },
  get unreviewed() { return trEn("İncelenmedi", "Unreviewed"); },
};
// Render known generated fixture names in English without changing API/audit data.
export function displayMissionName(name) {
  if (!isEnglish() || typeof name !== "string") return name;
  const research = /^Sentetik araştırma \| (\d{4}-\d{2})$/.exec(name);
  if (research) return `Synthetic research | ${research[1]}`;
  const pond = /^Sentetik gölet \| (\d{4}-\d{2})$/.exec(name);
  if (pond) return `Synthetic pond | ${pond[1]}`;
  return name === "Kurulum kontrolu - sentetik"
    ? "Installation check - synthetic"
    : name;
}
// Every page shows Türkiye time (TRT); storage and downloads stay in UTC.
export const localTime = (value) =>
  new Date(value).toLocaleString(trEn("tr-TR", "en-GB"), {
    timeZone: "Europe/Istanbul",
    dateStyle: "medium",
    timeStyle: "medium",
  });
export function formatReading(value, digits = 1, unit = "") {
  return Number.isFinite(value)
    ? `${decimal(value, digits)}${unit ? ` ${unit}` : ""}`
    : trEn("Ölçülmedi", "Not measured");
}
// Descriptive summary of the valid records only; no estimate is involved.
export function parameterSummary(records, key) {
  const values = records
    .filter((r) => r.quality === "ok" && Number.isFinite(r[key]))
    .map((r) => r[key]);
  if (!values.length) return null;
  return {
    count: values.length,
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}
// Extent of the positioned records of one coordinate reference, and a map rectangle around them.
export function measuredArea(records, reference) {
  const points = records.filter(
    (r) =>
      r.reference_id === reference &&
      [r.x, r.z, r.depth].every(Number.isFinite),
  );
  if (!points.length) return null;
  const range = (key) => {
    const values = points.map((point) => point[key]);
    return [Math.min(...values), Math.max(...values)];
  };
  const x = range("x"),
    north = range("z");
  const margin = Math.max(5, 0.2 * Math.max(x[1] - x[0], north[1] - north[0]));
  return {
    x,
    north,
    depth: range("depth"),
    map: {
      xmin: String(Math.floor(x[0] - margin)),
      xmax: String(Math.ceil(x[1] + margin)),
      ymin: String(Math.floor(north[0] - margin)),
      ymax: String(Math.ceil(north[1] + margin)),
    },
  };
}
// Start point and map area around the positioned records, so the first calculation has data to use.
export function analysisDefaults(records) {
  const reference =
    records.find((r) => r.reference_id && Number.isFinite(r.x))?.reference_id ??
    "demo-pond-v1";
  const area = measuredArea(records, reference);
  const pond = { reference, x: "0", north: "0", depth: "1", xmin: "-40", xmax: "40", ymin: "-24", ymax: "24" };
  if (!area) return pond;
  const middle = ([low, high]) => String(Number(((low + high) / 2).toFixed(2)));
  return {
    ...pond,
    x: middle(area.x),
    north: middle(area.north),
    depth: String(area.depth[0]),
    ...(reference === "demo-pond-v1" ? {} : area.map),
  };
}
export function toDisplayRecord(packet) {
  if (
    packet.schema_version !== 1 ||
    !packet.id ||
    !packet.mission_id ||
    !packet.parameters ||
    !Number.isFinite(packet.actual_depth_m) ||
    !Number.isFinite(Date.parse(packet.measured_at))
  ) {
    throw new Error(trEn("API ölçüm biçimi desteklenmiyor.", "The API measurement format is not supported."));
  }
  const record = {
    id: packet.id,
    mission: packet.mission_id,
    station: packet.station_id,
    time: packet.measured_at,
    depth: packet.actual_depth_m,
    x: packet.position?.local_x_m ?? null,
    z: packet.position?.local_north_m ?? null,
    quality: packet.quality === "valid" ? "ok" : packet.quality,
    reason: packet.quality_reason,
    packet,
    source: packet.source,
    device_id: packet.device_id,
    received_at: packet.received_at,
    target_depth_m: packet.target_depth_m,
    reference_id: packet.position?.reference_id,
    latitude: packet.position?.latitude,
    longitude: packet.position?.longitude,
    accuracy_m: packet.position?.accuracy_m,
    calibration_id: packet.calibration_id,
    n: packet.raw_samples?.length || 0,
  };
  for (const [key, unit] of Object.entries(UNITS)) {
    const p = packet.parameters[key];
    if (p && (p.unit !== unit || !Number.isFinite(p.value)))
      throw new Error((isEnglish() ? `The API ${key} unit or value is invalid.` : `API ${key} birimi veya değeri geçersiz.`));
    record[key] = p?.value ?? null;
  }
  return record;
}
export function sceneRecords(records, param) {
  return records.filter(
    (r) =>
      r.packet.position?.reference_id === "demo-pond-v1" &&
      Number.isFinite(r.x) &&
      Number.isFinite(r.z) &&
      Number.isFinite(r[param]) &&
      inside(r.x, r.z),
  );
}
export async function getAllPages(path, signal) {
  const items = [];
  for (let offset = 0; offset < 10000; offset += 200) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await serverFetch(
        `${path}${path.includes("?") ? "&" : "?"}limit=200&offset=${offset}`,
        {
          signal: AbortSignal.any([signal, controller.signal]),
          headers: { Accept: "application/json" },
        },
      );
      if (!response.ok)
        throw new Error((isEnglish() ? `The API request failed (${response.status}).` : `API isteği başarısız (${response.status}).`));
      const page = await response.json();
      if (
        !Array.isArray(page.items) ||
        !Number.isInteger(page.total) ||
        page.total < 0
      )
        throw new Error(trEn("API yanıtı geçersiz.", "The API response is invalid."));
      items.push(...page.items);
      if (items.length >= page.total) return items;
      if (!page.items.length) throw new Error(trEn("API sayfalaması tamamlanamadı.", "API pagination could not be completed."));
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error(
        error.name === "AbortError"
          ? trEn("API yanıtı zaman aşımına uğradı.", "The API response timed out.")
          : error.message,
      );
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error(
    trEn("Bu görünüm 10.000 kayıt sınırına ulaştı; görev verisini daraltın.", "This view reached the 10,000-record limit; narrow the mission data."),
  );
}
