import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useState } from "react";
import { localTime } from "./api.js";
import { planningRequest } from "./planning.js";
import { recordNote } from "./serverMessages.js";
import { depthText, EVENTS, reportStatus, STAGES } from "./telemetry.js";
import { Fold, PageIntro } from "./components.jsx";

const timestamp = (value) => `${localTime(value)} TRT`;
const unknown = () => trEn("Bilinmiyor", "Unknown");
const SEVERITY = {
  get info() { return trEn("Bilgi", "Info"); },
  get warning() { return trEn("Uyarı", "Warning"); },
  get error() { return trEn("Hata", "Error"); },
};
function ageText(seconds) {
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  if (days) return isEnglish() ? `${days} d ago` : `${days} gün önce`;
  if (hours) return isEnglish() ? `${hours} h ago` : `${hours} saat önce`;
  if (minutes) return isEnglish() ? `${minutes} min ago` : `${minutes} dakika önce`;
  return isEnglish() ? `${Math.floor(seconds)} s ago` : `${Math.floor(seconds)} sn önce`;
}

export default function TelemetryPanel({ mission, refreshes }) {
  const [state, setState] = useState({
    data: null,
    error: "",
    loading: true,
    readAt: null,
  });
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function read() {
      try {
        const [telemetry, events] = await Promise.all([
          planningRequest(`/missions/${mission.id}/telemetry`, {
            signal: controller.signal,
          }),
          planningRequest(`/missions/${mission.id}/events?limit=20`, {
            signal: controller.signal,
          }),
        ]);
        if (!controller.signal.aborted)
          setState({
            data: { telemetry, events },
            loading: false,
            error: "",
            readAt: performance.now(),
          });
      } catch (error) {
        if (!controller.signal.aborted)
          setState((old) => ({ ...old, loading: false, error: error.message }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, 5000);
      }
    }
    read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [mission.id, refreshes]);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed =
    state.readAt === null ? 0 : Math.max(0, now - state.readAt) / 1000;
  const telemetry = state.data?.telemetry,
    events = state.data?.events;
  return (
    <section
      className="telemetry-panel"
      aria-label={trEn("Telemetri ve görev olayları", "Telemetry and mission events")}
    >
      <PageIntro
        title={trEn("Cihaz durumu", "Device status")}
        text={trEn("Cihazın en son ne bildirdiğini ve görev sırasında yaşananları görün. Bu sayfa kendiliğinden yenilenir.", "See the latest device report and what happened during the mission. This page updates by itself.")}
      />
      {state.loading && <p role="status">{trEn("Telemetri yükleniyor…", "Loading telemetry…")}</p>}
      {state.error && (
        <p className="notice warning" role="alert">
          {trEn("Telemetri API erişimi doğrulanamadı.", "Telemetry API access could not be verified.")} {state.error} {trEn("Son başarılı kayıtlar korunuyor; güncel kabul etmeyin.", "The last successful records are retained; do not treat them as current.")}
        </p>
      )}
      {telemetry && !telemetry.items.length && (
        <div className="panel empty-state">
          <strong>{trEn("Henüz telemetri yok", "No telemetry yet")}</strong>
          <p>{trEn("Bu görev için hiçbir cihaz durum bildirmedi; cihazın durumu bilinmiyor. Bildirim geldiğinde burada kendiliğinden görünür.", "No device has reported its status for this mission, so its status is unknown. Reports appear here automatically.")}</p>
        </div>
      )}
      <div className="telemetry-devices">
        {telemetry?.items.map((report) => {
          const status = reportStatus(report, elapsed);
          const usable = report.validity === "valid";
          return (
            <article className="panel telemetry-device" key={report.device_id}>
              <div className="telemetry-title">
                <h2>{report.device_id}</h2>
                <span className="chip">
                  {report.source === "simulated"
                    ? trEn("SENTETİK · fiziksel cihaz değil", "SYNTHETIC · not a physical device")
                    : trEn("Cihazın bildirdiği durum", "Device-reported status")}
                </span>
              </div>
              <p className={`notice ${state.error ? "warning" : status.tone}`}>
                <strong>
                  {state.error
                    ? trEn("API erişimi yok · son bilinen rapor", "No API access · last known report")
                    : status.label}
                </strong>
                {status.age !== null && `${trEn("son bildirim", "last report")} ${ageText(status.age)}`}
              </p>
              {!usable && (
                <p className="notice warning">
                  {trEn("Cihaz raporu geçersiz · alanlar kullanılmıyor.", "Device report invalid · fields are not used.")} {recordNote(report.validity_reason)}
                </p>
              )}
              <dl className="telemetry-facts">
                <div>
                  <dt>{trEn("Vinç", "Winch")}</dt>
                  <dd>{(usable && STAGES[report.winch_stage]) || unknown()}</dd>
                </div>
                <div>
                  <dt>{trEn("Hedef / gerçek derinlik", "Target / actual depth")}</dt>
                  <dd>
                    {usable
                      ? `${depthText(report.target_depth_m)} / ${depthText(report.actual_depth_m)}`
                      : unknown()}
                  </dd>
                </div>
                <div>
                  <dt>{trEn("İstasyon", "Station")}</dt>
                  <dd>{(usable && report.station_id) || unknown()}</dd>
                </div>
                <div>
                  <dt>{trEn("Hata kodu", "Error code")}</dt>
                  <dd>{report.error_code || trEn("Bildirilmedi", "Not reported")}</dd>
                </div>
              </dl>
              <details>
                <summary>{trEn("Zamanlar, oturum ve orijinal kayıt", "Times, session and original record")}</summary>
                <dl className="api-details">
                  <dt>{trEn("Cihaz raporu", "Device report")}</dt>
                  <dd>
                    {usable ? trEn("geçerli", "valid") : trEn("geçersiz", "invalid")} · {recordNote(report.validity_reason)}
                  </dd>
                  <dt>{trEn("Cihaz zamanı", "Device time")}</dt>
                  <dd>{timestamp(report.observed_at)}</dd>
                  <dt>{trEn("Sunucu alım zamanı", "Server receipt time")}</dt>
                  <dd>{timestamp(report.received_at)}</dd>
                  <dt>{trEn("Oturum / sıra", "Session / sequence")}</dt>
                  <dd>
                    {report.session_id} / {report.sequence}
                  </dd>
                </dl>
                <pre className="api-json">
                  {JSON.stringify(report, null, 2)}
                </pre>
              </details>
            </article>
          );
        })}
      </div>
      {events && (
        <section className="panel telemetry-log">
          <h2>{trEn("Görev olayları", "Mission events")}</h2>
          {!events.items.length ? (
            <p>{trEn("Henüz görev olayı yok.", "No mission events yet.")}</p>
          ) : (
            <>
              <p>
                {isEnglish()
                  ? `Latest ${events.items.length} of ${events.total} events, newest first by device time.`
                  : `Toplam ${events.total} olaydan son ${events.items.length} tanesi; cihaz zamanına göre en yeni üstte.`}
              </p>
              <ol className="telemetry-events">
                {events.items.map((event) => (
                  <li key={event.id}>
                    <strong>{EVENTS[event.kind] || recordNote(event.message)}</strong>
                    <span>
                      {EVENTS[event.kind] && `${event.message} · `}
                      {SEVERITY[event.severity] || event.severity} · {timestamp(event.observed_at)}
                      {event.station_id && ` · ${trEn("istasyon", "station")} ${event.station_id}`} · {event.device_id}
                      {event.source === "simulated" && ` · ${trEn("Sentetik", "Synthetic")}`}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}
      <Fold title={trEn("Bu bilgiler nasıl okunur?", "How to read this information")}>
        <ul>
          <li>{trEn("Sayfa 5 saniyede bir sunucudan okunur. Olaylar telemetri güncelliğini yenilemez.", "The page reads the server every 5 seconds. Events do not refresh telemetry freshness.")}</li>
          <li>{trEn("15 saniyeden eski rapor “gecikti”, 60 saniyeden eski rapor “telemetri yok” sayılır. Bu eşikler geçici yazılım tercihleridir; bağlantının koptuğunu kanıtlamaz.", "A report older than 15 seconds counts as delayed, and older than 60 seconds as no telemetry. These thresholds are provisional software choices; they do not prove a disconnection.")}</li>
          <li>{trEn("Gösterilen durum cihazın kendi bildirimidir; fiziksel doğrulama değildir. Bu sayfadan motor komutu gönderilmez.", "The status shown is reported by the device itself; it is not physical verification. No motor command is sent from this page.")}</li>
          {telemetry && <li>{trEn("Sunucu değerlendirme zamanı:", "Server assessment time:")} {timestamp(telemetry.server_time)}</li>}
        </ul>
      </Fold>
    </section>
  );
}
