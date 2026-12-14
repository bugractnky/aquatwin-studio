import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useMemo, useState } from "react";
import PlanEditor from "./PlanEditor.jsx";
import { comparePlan, planningRequest } from "./planning.js";

export default function MissionPlan({
  mission,
  records,
  measurementsReady,
  operator,
}) {
  const [state, setState] = useState({ loading: true, data: null, error: "" });
  const [attempt, setAttempt] = useState(0),
    [editing, setEditing] = useState(null),
    [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await planningRequest(`/missions/${mission.id}/plan`, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted)
          setState({ loading: false, data, error: "" });
      } catch (e) {
        if (!controller.signal.aborted)
          setState((old) => ({ ...old, loading: false, error: e.message }));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [mission.id, attempt]);
  const comparison = useMemo(
    () => comparePlan(state.data?.plan, records),
    [state.data, records],
  );
  return (
    <section
      className="panel mission-plan"
      aria-label={trEn("Kaydedilmiş görev planı", "Saved mission plan")}
    >
      <div className="plan-actions">
        <h2>{trEn("Ölçüm planı", "Measurement plan")}</h2>
        <button className="btn" onClick={() => setAttempt((n) => n + 1)}>
          {trEn("Planı yenile", "Refresh plan")}
        </button>
      </div>
      {state.loading && <p role="status">{trEn("Plan yükleniyor…", "Loading plan…")}</p>}
      {state.error && (
        <p role="alert" className="notice warning">
          {state.error} {trEn("Son okunan plan güncel olmayabilir; düzenleme kapalı.", "The last-read plan may be outdated; editing is disabled.")}
        </p>
      )}
      {saved && <p role="status">{trEn("Plan kaydedildi.", "Plan saved.")}</p>}
      {state.data && (
        <>
          <p>
            {state.data.plan
              ? (isEnglish() ? `Plan revision ${state.data.revision} · ${state.data.plan.stations.length} stations` : `Plan sürümü ${state.data.revision} · ${state.data.plan.stations.length} istasyon`)
              : trEn("Bu görev için kaydedilmiş bir plan yok. Önceki ölçümler korunur.", "No plan is saved for this mission. Previous measurements are retained.")}
          </p>
          {state.data.locked ? (
            <p>
              {trEn("Plan kilitli: ölçüm kaydı veya ayrılmış simülasyon çalışması var. Farklı plan için yeni görev oluşturun.", "The plan is locked by measurements or a reserved simulation run. Create a new mission for a different plan.")}
            </p>
          ) : (
            operator.session.authenticated && (
              <button
                className="btn"
                disabled={Boolean(state.error)}
                onClick={() => {
                  setEditing(state.data);
                  setSaved(false);
                }}
              >
                {state.data.plan ? trEn("Planı düzenle", "Edit plan") : trEn("Bu göreve plan ekle", "Add a plan to this mission")}
              </button>
            )
          )}
          {state.data.plan && (
            <>
              <p>
                {trEn("Bu plan fiziksel bir hareket başlatmaz. Kayıt eşleştirmesi istasyon kimliği ve hedef derinliğe göredir; konum ve derinlik doğruluğu onayı değildir.", "This plan does not initiate physical movement. Records are matched by station ID and target depth; matching does not verify position or depth accuracy.")}
              </p>
              {!measurementsReady && (
                <p className="notice warning">
                  {trEn("Ölçümler güncel olarak alınamadı; aşağıdaki kayıt karşılaştırması doğrulanamadı.", "Current measurements could not be retrieved; the record comparison below could not be verified.")}
                </p>
              )}
              <div
                className="table-wrap"
                tabIndex={0}
                role="region"
                aria-label={trEn("Plan ve ölçüm karşılaştırması", "Plan and measurement comparison")}
              >
                <table>
                  <caption>{trEn("Planlanan hedefler ve kayıt durumu", "Planned targets and record status")}</caption>
                  <thead>
                    <tr>
                      <th>{trEn("İstasyon", "Station")}</th>
                      <th>{trEn("Planlanan konum", "Planned position")}</th>
                      <th>{trEn("Hedef derinlik", "Target depth")}</th>
                      <th>{trEn("Kayıt durumu", "Record status")}</th>
                      <th>{trEn("Ölçülen derinlikler", "Measured depths")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.targets.map((t) => (
                      <tr key={`${t.station.station_id}-${t.depth}`}>
                        <th scope="row">
                          {t.station.station_id} · {t.station.name}
                        </th>
                        <td>
                          {t.station.position.local_x_m != null
                            ? (isEnglish() ? `x ${t.station.position.local_x_m}, north ${t.station.position.local_north_m} m · ${t.station.position.reference_id}` : `x ${t.station.position.local_x_m}, kuzey ${t.station.position.local_north_m} m · ${t.station.position.reference_id}`)
                            : `${t.station.position.latitude}, ${t.station.position.longitude} · WGS84`}
                        </td>
                        <td>{t.depth} m</td>
                        <td>
                          {measurementsReady ? t.status : trEn("Doğrulanamadı", "Not verified")}
                          {t.matches.length > 0 &&
                            (isEnglish() ? ` · ${t.matches.length} records` : ` · ${t.matches.length} kayıt`)}
                        </td>
                        <td>
                          {t.matches.length
                            ? t.matches.map((r) => `${r.depth} m`).join(", ")
                            : trEn("Henüz yok", "None yet")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {comparison.unplanned.length > 0 && (
                <p>
                  {comparison.unplanned.length} {trEn("ölçüm plan hedefleriyle eşleşmiyor; kayıt tablosunda korunuyor.", "measurements do not match planned targets; they are retained in the record table.")}
                </p>
              )}
            </>
          )}
        </>
      )}
      {editing && (
        <PlanEditor
          mission={mission}
          currentPlan={editing}
          csrf={operator.session.csrf_token}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setSaved(true);
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}
