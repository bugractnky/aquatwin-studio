import { trEn, isEnglish } from "./language.js";
import { serverFetch, serverMessage } from "./serverMessages.js";
import { measuredArea } from "./api.js";
import { bottomAt } from "./model.js";
// Research requests contain selected data and settings only; never credentials.
export const RESEARCH_DEFAULTS = {
  parameter: "temp", reference_id: "research-fixture-v1", start: "", end: "",
  period: "month", xmin: "-30", xmax: "30", ymin: "-20", ymax: "20",
  dmin: "1", dmax: "3", depth_scale: "1", power: "2", radius_m: "35",
  gp_length_m: "15", gp_noise: "0.1", latitude: "", longitude: "",
};

// Local metres of the pond model. In this reference the 4D view calculates the pond, not a box.
export const POND_REFERENCE = "demo-pond-v1";
export const POND_CELL = 5;
export const POND_AREA = { xmin: "-55", xmax: "45", ymin: "-50", ymax: "55" };
export const inPond = (reference_id) => reference_id?.trim() === POND_REFERENCE;

// "Sentetik gölet | 2026-01" and "Sentetik gölet | 2026-02" are one series of missions.
const series = (mission) => (mission.name?.includes(" | ") ? mission.name.split(" | ")[0] : null);

// The 4D view opens with the chosen mission first, then the newest ones: of its series when it has
// one, otherwise of the same source.
export function defaultMissionIds(mission, missions, limit = 24, ownSeries = true) {
  const name = ownSeries ? series(mission) : null;
  const others = missions.filter((item) => item.source === mission.source && item.id !== mission.id && (!name || series(item) === name));
  return [mission, ...others].slice(0, limit).map((item) => item.id);
}

// The calculated box. The default stays while it contains the measured points; otherwise it follows them.
export function researchBox(records, reference_id) {
  const { xmin, xmax, ymin, ymax, dmin, dmax } = RESEARCH_DEFAULTS;
  const pond = inPond(reference_id);
  const box = { xmin, xmax, ymin, ymax, dmin, dmax, ...(pond && POND_AREA) }, area = measuredArea(records, reference_id);
  if (!area) return box;
  const inside = ([low, high], min, max) => low >= Number(min) && high <= Number(max);
  if (!pond && (!inside(area.x, xmin, xmax) || !inside(area.north, ymin, ymax))) Object.assign(box, area.map);
  const [shallow, deep] = area.depth;
  if (!inside(area.depth, dmin, dmax))
    Object.assign(box, { dmin: String(shallow), dmax: String(deep > shallow ? deep : shallow + 1) });
  return box;
}

// The period containing the given time, otherwise the latest period with observations.
export function frameAt(frames, time) {
  const at = time ? new Date(time).getTime() : NaN;
  const index = frames.findIndex((frame) => new Date(frame.start).getTime() <= at && at < new Date(frame.end).getTime());
  return index >= 0 ? index : Math.max(0, frames.length - 1);
}

// Readable UTC calendar name of a period, for example "Temmuz 2026" or "2026 3. çeyrek".
export function periodLabel(frame, period, short = false) {
  const start = new Date(frame.calendar_start || frame.start);
  const format = (date, options) => date.toLocaleDateString(trEn("tr-TR", "en-GB"), { timeZone: "UTC", ...options });
  const day = { day: "numeric", month: "short", year: "numeric" };
  const year = start.getUTCFullYear(), quarter = Math.floor(start.getUTCMonth() / 3) + 1;
  switch (period) {
    case "year": return String(year);
    case "season": return isEnglish() ? `Q${quarter} ${year}` : `${year} ${quarter}. çeyrek`;
    case "month": return format(start, { month: short ? "short" : "long", year: "numeric" });
    case "week": {
      const last = new Date(new Date(frame.calendar_end || frame.end).getTime() - 86400000);
      return short ? format(start, day) : `${format(start, day)} – ${format(last, day)}`;
    }
    default: return format(start, day);
  }
}

// A pond is far wider than it is deep. The scene labels this factor wherever it is applied.
export function depthExaggeration(horizontal, vertical) {
  return [50, 20, 10, 5, 2].find((factor) => vertical > 0 && vertical * factor <= horizontal * 0.4) ?? 1;
}

function numeric(value, name) {
  if (String(value).trim() === "" || !Number.isFinite(Number(value)))
    throw new Error((isEnglish() ? `${name}: enter a valid number.` : `${name}: geçerli bir sayı girin.`));
  return Number(value);
}

export function researchGrid(form) {
  const xmin = numeric(form.xmin, trEn("Doğu alt sınırı", "East minimum"));
  const xmax = numeric(form.xmax, trEn("Doğu üst sınırı", "East maximum"));
  const ymin = numeric(form.ymin, trEn("Kuzey alt sınırı", "North minimum"));
  const ymax = numeric(form.ymax, trEn("Kuzey üst sınırı", "North maximum"));
  const dmin = numeric(form.dmin, trEn("En sığ derinlik", "Minimum depth"));
  const dmax = numeric(form.dmax, trEn("En derin derinlik", "Maximum depth"));
  if (!(xmin < xmax && ymin < ymax && dmin >= 0 && dmin < dmax))
    throw new Error(trEn("Izgara alt sınırları üst sınırlardan küçük, derinlikler sıfır veya pozitif olmalı.", "Grid minima must be below maxima, and depths must be zero or positive."));
  const points = [];
  if (inPond(form.reference_id)) {
    // Square cells inside the shore and above the schematic bed; nothing is estimated on land.
    for (const depth_m of [dmin, (dmin + dmax) / 2, dmax])
      for (let north_m = ymin + POND_CELL / 2; north_m < ymax; north_m += POND_CELL)
        for (let x_m = xmin + POND_CELL / 2; x_m < xmax; x_m += POND_CELL) {
          if (bottomAt(x_m, north_m) >= Math.max(depth_m, 0.1)) points.push({ x_m, north_m, depth_m });
          if (points.length > 800) throw new Error(trEn("Alan çok büyük. Sınırları daraltın.", "The area is too large. Narrow the limits."));
        }
    if (!points.length) throw new Error(trEn("Seçilen alan ve derinlikler göletin dışında kalıyor.", "The selected area and depths are outside the pond."));
    return points;
  }
  for (let d = 0; d < 3; d++)
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 7; x++)
        points.push({ x_m: xmin + (xmax - xmin) * x / 6,
          north_m: ymin + (ymax - ymin) * y / 6,
          depth_m: dmin + (dmax - dmin) * d / 2 });
  return points;
}

function time(value, label) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error((isEnglish() ? `${label}: enter a valid time.` : `${label}: geçerli zaman girin.`));
  return date.toISOString();
}

export function researchSelection(form, missionIds) {
  const mission_ids = [...new Set(missionIds)];
  if (!mission_ids.length || mission_ids.length > 24)
    throw new Error(trEn("Aynı kaynak türünden 1–24 görev seçin.", "Select 1–24 missions of the same source type."));
  const reference_id = form.reference_id.trim();
  if (!reference_id || reference_id.length > 120) throw new Error(trEn("Koordinat referansını girin (en çok 120 karakter).", "Enter a coordinate reference (up to 120 characters)."));
  const start = time(form.start, trEn("Başlangıç", "Start")), end = time(form.end, trEn("Bitiş", "End"));
  if (start && end && start > end) throw new Error(trEn("Başlangıç zamanı bitişten sonra olamaz.", "The start time cannot be after the end time."));
  const origin = reference_id === "wgs84-enu-v1" ? {
    latitude: numeric(form.latitude, trEn("Orijin enlemi", "Origin latitude")),
    longitude: numeric(form.longitude, trEn("Orijin boylamı", "Origin longitude")),
  } : null;
  if (origin && (Math.abs(origin.latitude) > 90 || Math.abs(origin.longitude) > 180))
    throw new Error(trEn("Orijin enlemi -90…90, boylamı -180…180 aralığında olmalı.", "Origin latitude must be between -90 and 90, and longitude between -180 and 180."));
  return { mission_ids, parameter: form.parameter, reference_id, start, end, origin };
}

function microseconds(value) {
  const milliseconds = new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) throw new Error(trEn("Zaman dilimi sınırları geçersiz.", "Invalid time period bounds."));
  const fraction = String(value).match(/\.(\d+)(?:Z|[+-]\d\d:\d\d)$/)?.[1] || "";
  return BigInt(milliseconds) * 1000n + BigInt(fraction.padEnd(6, "0").slice(3, 6));
}
function microsecondISO(value) {
  let ms = value / 1000n, remainder = value % 1000n;
  if (remainder < 0n) { ms -= 1n; remainder += 1000n; }
  return new Date(Number(ms)).toISOString().replace(/(\.\d{3})Z$/, (_, fraction) => `${fraction}${String(remainder).padStart(3, "0")}Z`);
}

// Timeline ends are exclusive; analysis API end is inclusive, including sub-ms records.
export function inclusiveFrame(frame) {
  if (!frame) return {};
  const start = microseconds(frame.start), end = microseconds(frame.end);
  if (end <= start)
    throw new Error(trEn("Zaman dilimi sınırları geçersiz.", "Invalid time period bounds."));
  return { start: microsecondISO(start), end: microsecondISO(end - 1n) };
}

export function researchBody(form, missionIds, frame = null) {
  const body = { ...researchSelection(form, missionIds), ...inclusiveFrame(frame), points: researchGrid(form), recommendation_count: 5 };
  const labels = { depth_scale: trEn("Derinlik çarpanı", "Depth distance multiplier"), power: trEn("IDW kuvveti", "IDW power"), radius_m: trEn("Destek yarıçapı", "Support radius"), gp_length_m: trEn("GP uzunluk ölçeği", "GP length scale"), gp_noise: trEn("GP normalize gürültü sapması", "GP normalised noise SD") };
  for (const key of Object.keys(labels))
    body[key] = numeric(form[key], labels[key]);
  if (body.depth_scale <= 0 || body.depth_scale > 100 || body.power < 1 || body.power > 4 || body.radius_m <= 0 || body.radius_m > 100000 || body.gp_length_m <= 0 || body.gp_noise <= 0)
    throw new Error(trEn("Model ölçekleri ve gürültü pozitif olmalı; IDW kuvveti 1–4 arasında olmalı.", "Model scales and noise must be positive; IDW power must be between 1 and 4."));
  return body;
}

export function slicePredictions(predictions, depth) {
  return predictions.filter((p) => Math.abs(p.depth_m - Number(depth)) < 1e-6);
}

// Lowest and highest value drawn for one period, or null when a scale of its own would mean nothing.
export function periodRange(analysis, model) {
  const drawn = (analysis?.predictions || []).filter((p) => ["interpolated", "gp_estimate"].includes(p[model]?.kind));
  const values = [...(analysis?.observations || []).map((o) => o.value), ...drawn.map((p) => p[model].value)].filter(Number.isFinite);
  const min = Math.min(...values), max = Math.max(...values);
  return max - min > 1e-6 ? [min, max] : null;
}

export function researchDownload(result) {
  return JSON.stringify({ exported_at: new Date().toISOString(), ...result }, null, 2);
}

export async function researchRequest(path, body, signal) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 30000);
  try {
    const response = await serverFetch(`/api/v1${path}`, {
      method: "POST", credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal,
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;
    throw new Error(`${response.status}: ${
      typeof data?.detail === "string"
        ? serverMessage(data.detail)
        : response.ok || response.status >= 500
          ? trEn("Sunucu yanıtı okunamadı.", "The server response could not be read.")
          : trEn("Analiz alanlarını ve veri sınırlarını kontrol edin.", "Check the analysis fields and data limits.")
    }`);
  } catch (error) {
    if (timeout.signal.aborted && !signal?.aborted) throw new Error(trEn("Araştırma isteği zaman aşımına uğradı. Daha dar zaman aralığı seçin.", "The research request timed out. Select a narrower time range."));
    throw error;
  } finally { clearTimeout(timer); }
}
