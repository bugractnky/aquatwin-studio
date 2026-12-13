import { trEn } from "./language.js";
// Server-derived packet age is advanced only by elapsed browser time between polls.
export function reportStatus(report, elapsedSeconds = 0) {
  const age = report.age_seconds + Math.max(0, elapsedSeconds);
  if (!Number.isFinite(age) || age < 0)
    return { age: null, label: trEn("Güncellik bilinmiyor", "Freshness unknown"), tone: "warning" };
  return {
    age,
    label:
      age >= 60
        ? trEn("Telemetri yok · ≥60 sn", "No telemetry · ≥60 s")
        : age >= 15
          ? trEn("Telemetri gecikti · ≥15 sn", "Telemetry delayed · ≥15 s")
          : trEn("Telemetri güncel · <15 sn", "Telemetry current · <15 s"),
    tone: age >= 15 ? "warning" : "info",
  };
}
export function depthText(value) {
  return Number.isFinite(value) ? `${value} m` : trEn("Bilinmiyor", "Unknown");
}
export const STAGES = {
  get idle() { return trEn("Bekliyor", "Idle"); },
  get lowering() { return trEn("İndiriliyor", "Lowering"); },
  get settling() { return trEn("Stabilizasyon", "Stabilizing"); },
  get measuring() { return trEn("Ölçüm", "Measuring"); },
  get retracting() { return trEn("Toplanıyor", "Retracting"); },
  get fault() { return trEn("Hata", "Fault"); },
};
