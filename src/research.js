// Research requests contain selected data and settings only; never credentials.
export const RESEARCH_DEFAULTS = {
  parameter: "temp", reference_id: "research-fixture-v1", start: "", end: "",
  period: "month", xmin: "-30", xmax: "30", ymin: "-20", ymax: "20",
  dmin: "1", dmax: "3", depth_scale: "1", power: "2", radius_m: "35",
  gp_length_m: "15", gp_noise: "0.1", latitude: "", longitude: "",
};

function numeric(value, name) {
  if (String(value).trim() === "" || !Number.isFinite(Number(value)))
    throw new Error(`${name}: geçerli bir sayı girin.`);
  return Number(value);
}

export function researchGrid(form) {
  const xmin = numeric(form.xmin, "Doğu alt sınırı");
  const xmax = numeric(form.xmax, "Doğu üst sınırı");
  const ymin = numeric(form.ymin, "Kuzey alt sınırı");
  const ymax = numeric(form.ymax, "Kuzey üst sınırı");
  const dmin = numeric(form.dmin, "En sığ derinlik");
  const dmax = numeric(form.dmax, "En derin derinlik");
  if (!(xmin < xmax && ymin < ymax && dmin >= 0 && dmin < dmax))
    throw new Error("Izgara alt sınırları üst sınırlardan küçük, derinlikler sıfır veya pozitif olmalı.");
  const points = [];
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
  if (!Number.isFinite(date.getTime())) throw new Error(`${label}: geçerli zaman girin.`);
  return date.toISOString();
}

export function researchSelection(form, missionIds) {
  const mission_ids = [...new Set(missionIds)];
  if (!mission_ids.length || mission_ids.length > 24)
    throw new Error("Aynı kaynak türünden 1–24 görev seçin.");
  const reference_id = form.reference_id.trim();
  if (!reference_id || reference_id.length > 120) throw new Error("Koordinat referansını girin (en çok 120 karakter).");
  const start = time(form.start, "Başlangıç"), end = time(form.end, "Bitiş");
  if (start && end && start > end) throw new Error("Başlangıç zamanı bitişten sonra olamaz.");
  const origin = reference_id === "wgs84-enu-v1" ? {
    latitude: numeric(form.latitude, "Orijin enlemi"),
    longitude: numeric(form.longitude, "Orijin boylamı"),
  } : null;
  if (origin && (Math.abs(origin.latitude) > 90 || Math.abs(origin.longitude) > 180))
    throw new Error("Orijin enlemi -90…90, boylamı -180…180 aralığında olmalı.");
  return { mission_ids, parameter: form.parameter, reference_id, start, end, origin };
}

function microseconds(value) {
  const milliseconds = new Date(value).getTime();
  if (!Number.isFinite(milliseconds)) throw new Error("Zaman dilimi sınırları geçersiz.");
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
    throw new Error("Zaman dilimi sınırları geçersiz.");
  return { start: microsecondISO(start), end: microsecondISO(end - 1n) };
}

export function researchBody(form, missionIds, frame = null) {
  const body = { ...researchSelection(form, missionIds), ...inclusiveFrame(frame), points: researchGrid(form), recommendation_count: 5 };
  for (const key of ["depth_scale", "power", "radius_m", "gp_length_m", "gp_noise"])
    body[key] = numeric(form[key], key);
  if (body.depth_scale <= 0 || body.depth_scale > 100 || body.power < 1 || body.power > 4 || body.radius_m <= 0 || body.radius_m > 100000 || body.gp_length_m <= 0 || body.gp_noise <= 0)
    throw new Error("Model ölçekleri ve gürültü pozitif olmalı; IDW kuvveti 1–4 arasında olmalı.");
  return body;
}

export function slicePredictions(predictions, depth) {
  return predictions.filter((p) => Math.abs(p.depth_m - Number(depth)) < 1e-6);
}

export function researchDownload(result) {
  return JSON.stringify({ exported_at: new Date().toISOString(), ...result }, null, 2);
}

export async function researchRequest(path, body, signal) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 30000);
  try {
    const response = await fetch(`/api/v1${path}`, {
      method: "POST", credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`${response.status}: ${typeof data.detail === "string" ? data.detail : "Analiz alanlarını ve veri sınırlarını kontrol edin."}`);
    return data;
  } catch (error) {
    if (timeout.signal.aborted && !signal?.aborted) throw new Error("Araştırma isteği zaman aşımına uğradı. Daha dar zaman aralığı seçin.");
    throw error;
  } finally { clearTimeout(timer); }
}
