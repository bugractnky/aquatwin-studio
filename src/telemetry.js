import { trEn, decimal } from "./language.js";
// Server-derived packet age is advanced only by elapsed browser time between polls.
export function reportStatus(report, elapsedSeconds = 0) {
  const age = report.age_seconds + Math.max(0, elapsedSeconds);
  if (!Number.isFinite(age) || age < 0)
    return { age: null, label: trEn("Güncellik bilinmiyor", "Freshness unknown"), tone: "warning" };
  return {
    age,
    label:
      age >= 60
        ? trEn("Telemetri yok", "No telemetry")
        : age >= 15
          ? trEn("Telemetri gecikti", "Telemetry delayed")
          : trEn("Telemetri güncel", "Telemetry current"),
    tone: age >= 15 ? "warning" : "info",
  };
}
export function depthText(value) {
  return Number.isFinite(value) ? `${decimal(value)} m` : trEn("Bilinmiyor", "Unknown");
}
export const STAGES = {
  get idle() { return trEn("Bekliyor", "Idle"); },
  get lowering() { return trEn("İndiriliyor", "Lowering"); },
  get settling() { return trEn("Stabilizasyon", "Stabilizing"); },
  get measuring() { return trEn("Ölçüm", "Measuring"); },
  get retracting() { return trEn("Toplanıyor", "Retracting"); },
  get fault() { return trEn("Hata", "Fault"); },
};
// "info" has no title of its own; the message says what happened.
export const EVENTS = {
  get mission_started() { return trEn("Görev başladı", "Mission started"); },
  get station_arrived() { return trEn("İstasyona varıldı", "Arrived at the station"); },
  get depth_reached() { return trEn("Hedef derinliğe inildi", "Target depth reached"); },
  get measurement_started() { return trEn("Ölçüm başladı", "Measurement started"); },
  get measurement_completed() { return trEn("Ölçüm tamamlandı", "Measurement completed"); },
  get retraction_completed() { return trEn("Sensör toplandı", "Sensor retracted"); },
  get mission_completed() { return trEn("Görev tamamlandı", "Mission completed"); },
  get fault() { return trEn("Arıza bildirildi", "Fault reported"); },
};
