import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useState } from "react";
import { planningRequest } from "./planning.js";
import { depthText, reportStatus, STAGES } from "./telemetry.js";

const timestamp = (value) =>
  new Date(value).toLocaleString(trEn("tr-TR", "en-GB"), { timeZone: "UTC" }) + " UTC";

export default function TelemetryPanel({ mission }) {
  const [state, setState] = useState({
    data: null,
    error: "",
    loading: true,
    readAt: null,
  });
  const [attempt, setAttempt] = useState(0);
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
  }, [mission.id, attempt]);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const elapsed =
    state.readAt === null ? 0 : Math.max(0, now - state.readAt) / 1000;
  return (
    <section
      className="panel telemetry-panel"
      aria-label={trEn("Telemetri ve görev olayları", "Telemetry and mission events")}
    >
      <div className="api-controls">
        <h2>{trEn("Telemetri ve görev olayları", "Telemetry and mission events")}</h2>
        <button className="btn" onClick={() => setAttempt((n) => n + 1)}>
          {trEn("Telemetriyi yenile", "Refresh telemetry")}
        </button>
      </div>
      <p>
        {mission.source === "simulated"
          ? trEn("SENTETİK TELEMETRİ · fiziksel cihaz değil.", "SYNTHETIC TELEMETRY · not a physical device.")
          : trEn("Cihaz tarafından bildirilen durum; fiziksel doğrulama değildir.", "Device-reported status; not physical verification.")}{" "}
        {trEn("Motor komutu gönderilmez.", "No motor command is sent.")}
      </p>
      <p>
        {trEn("5 saniyede bir okunur. 15/60 saniye eşikleri geçici yazılım tercihleridir; bağlantı kesildiğinin fiziksel kanıtı değildir.", "Read every 5 seconds. The 15/60-second thresholds are provisional software choices; they are not physical proof of disconnection.")}
      </p>
      {state.loading && <p role="status">{trEn("Telemetri yükleniyor…", "Loading telemetry…")}</p>}
      {state.error && (
        <p className="notice warning" role="alert">
          {trEn("Telemetri API erişimi doğrulanamadı.", "Telemetry API access could not be verified.")} {state.error} {trEn("Son başarılı kayıtlar korunuyor; güncel kabul etmeyin.", "The last successful records are retained; do not treat them as current.")}
        </p>
      )}
      {state.data && (
        <>
          <p>
            {trEn("Sunucu değerlendirme zamanı:", "Server assessment time:")}{" "}
            {timestamp(state.data.telemetry.server_time)}
          </p>
          {!state.data.telemetry.items.length && (
            <p>{trEn("Henüz telemetri yok. Cihaz durumu bilinmiyor.", "No telemetry yet. Device status is unknown.")}</p>
          )}
          <div className="telemetry-devices">
            {state.data.telemetry.items.map((report) => {
              const status = reportStatus(report, elapsed);
              const usable = report.validity === "valid";
              return (
                <article className="telemetry-device" key={report.device_id}>
                  <h3>{report.device_id}</h3>
                  <p
                    className={`notice ${state.error ? "warning" : status.tone}`}
                  >
                    {state.error
                      ? trEn("API erişimi yok · son bilinen rapor", "No API access · last known report")
                      : status.label}
                    {status.age !== null &&
                      (isEnglish() ? ` · report age ${Math.floor(status.age)} s` : ` · rapor yaşı ${Math.floor(status.age)} sn`)}
                  </p>
                  <p>
                    {usable
                      ? trEn("Cihaz raporu: geçerli", "Device report: valid")
                      : trEn("Cihaz raporu: geçersiz · alanlar kullanılmıyor", "Device report: invalid · fields are not used")}{" "}
                    · {report.validity_reason}
                  </p>
                  <dl className="api-details">
                    <dt>{trEn("Son bildirilen vinç aşaması", "Last reported winch stage")}</dt>
                    <dd>
                      {usable
                        ? STAGES[report.winch_stage] || trEn("Bilinmiyor", "Unknown")
                        : trEn("Bilinmiyor", "Unknown")}
                    </dd>
                    <dt>{trEn("Hedef / gerçek derinlik", "Target / actual depth")}</dt>
                    <dd>
                      {usable
                        ? `${depthText(report.target_depth_m)} / ${depthText(report.actual_depth_m)}`
                        : trEn("Bilinmiyor", "Unknown")}
                    </dd>
                    <dt>{trEn("İstasyon", "Station")}</dt>
                    <dd>
                      {usable
                        ? report.station_id || trEn("Bilinmiyor", "Unknown")
                        : trEn("Bilinmiyor", "Unknown")}
                    </dd>
                    <dt>{trEn("Hata kodu", "Error code")}</dt>
                    <dd>{report.error_code || trEn("Bildirilmedi", "Not reported")}</dd>
                    <dt>{trEn("Cihaz zamanı", "Device time")}</dt>
                    <dd>{timestamp(report.observed_at)}</dd>
                    <dt>{trEn("Sunucu alım zamanı", "Server receipt time")}</dt>
                    <dd>{timestamp(report.received_at)}</dd>
                    <dt>{trEn("Oturum / sıra", "Session / sequence")}</dt>
                    <dd className="telemetry-id">
                      {report.session_id} / {report.sequence}
                    </dd>
                  </dl>
                  <details>
                    <summary>{trEn("Orijinal telemetri kaydı ve konum", "Original telemetry record and position")}</summary>
                    <pre className="api-json">
                      {JSON.stringify(report, null, 2)}
                    </pre>
                  </details>
                </article>
              );
            })}
          </div>
          <h3>{trEn("Görev olayları", "Mission events")}</h3>
          <p>
            {trEn("Son", "Latest")} {state.data.events.items.length} / {state.data.events.total}{" "}
            {trEn("olay · cihaz zamanına göre en yeni önce. Olaylar telemetri güncelliğini yenilemez.", "events · newest first by device time. Events do not refresh telemetry freshness.")}
          </p>
          {!state.data.events.items.length && <p>{trEn("Henüz görev olayı yok.", "No mission events yet.")}</p>}
          <ol className="telemetry-events">
            {state.data.events.items.map((event) => (
              <li key={event.id}>
                <strong>
                  {event.severity} · {event.kind}
                </strong>{" "}
                — {event.message}
                <div>
                  {event.device_id} · {timestamp(event.observed_at)} ·{" "}
                  {event.source === "simulated" ? trEn("Sentetik", "Synthetic") : trEn("Cihaz", "Device")}
                </div>
                {event.station_id && <div>{trEn("İstasyon:", "Station:")} {event.station_id}</div>}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
