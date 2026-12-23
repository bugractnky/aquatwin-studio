import { trEn, isEnglish, decimal } from "./language.js";
import React, { useEffect, useMemo, useState } from "react";
import { Lock, Pencil } from "lucide-react";
import PlanEditor from "./PlanEditor.jsx";
import { displayMissionName } from "./api.js";
import { Badge, Fold, Saved } from "./components.jsx";
import { comparePlan, planningRequest } from "./planning.js";

export default function MissionPlan({
  mission,
  records,
  measurementsReady,
  operator,
  refreshes,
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
  }, [mission.id, attempt, refreshes]);
  const comparison = useMemo(
    () => comparePlan(state.data?.plan, records),
    [state.data, records],
  );
  const done = comparison.targets.filter((t) => t.valid.length).length;
  return (
    <section
      className="mission-plan"
      aria-label={trEn("Kaydedilmiş görev planı", "Saved mission plan")}
    >
      <div className="panel mission-plan-body">
        <div className="panel-head">
          <div>
            <h2>{displayMissionName(mission.name)}</h2>
            {state.data?.plan && (
              <p>
                {isEnglish()
                  ? `Plan revision ${state.data.revision} · ${state.data.plan.stations.length} stations`
                  : `Plan sürümü ${state.data.revision} · ${state.data.plan.stations.length} istasyon`}
              </p>
            )}
          </div>
          <div className="plan-actions">
            {state.data && !state.data.locked && operator.session.authenticated && (
              <button
                className="btn primary"
                disabled={Boolean(state.error)}
                onClick={() => {
                  setEditing(state.data);
                  setSaved(false);
                }}
              >
                <Pencil size={16} />
                {state.data.plan ? trEn("Planı düzenle", "Edit plan") : trEn("Bu göreve plan ekle", "Add a plan to this mission")}
              </button>
            )}
          </div>
        </div>
        {state.loading && <p role="status">{trEn("Plan yükleniyor…", "Loading plan…")}</p>}
        {state.error && (
          <p role="alert" className="notice warning">
            {state.error} {trEn("Son okunan plan güncel olmayabilir; düzenleme kapalı.", "The last-read plan may be outdated; editing is disabled.")}
          </p>
        )}
        {saved && <Saved>{trEn("Plan kaydedildi.", "Plan saved.")}</Saved>}
        {state.data && (
          <>
            {!state.data.plan && (
              <div className="empty-state">
                <strong>{trEn("Bu görev için plan yok", "This mission has no plan")}</strong>
                <p>
                  {state.data.locked
                    ? trEn("Görevde ölçüm kaydı olduğu için artık plan eklenemez. Ölçümler korunur; planlı çalışmak için yeni görev oluşturun.", "Measurements exist, so a plan can no longer be added. They are retained; create a new mission to work with a plan.")
                    : trEn("Plan, hangi istasyonda hangi derinliklerin ölçüleceğini listeler. Plansız gönderilen ölçümler de saklanır.", "A plan lists which depths to measure at each station. Measurements sent without a plan are also stored.")}
                </p>
              </div>
            )}
            {state.data.plan && state.data.locked && (
              <p className="plan-lock">
                <Lock size={16} />
                {trEn("Plan kilitli: ölçüm kaydı veya ayrılmış simülasyon çalışması var. Farklı plan için yeni görev oluşturun.", "The plan is locked by measurements or a reserved simulation run. Create a new mission for a different plan.")}
              </p>
            )}
            {state.data.plan && (
              <>
                {measurementsReady && (
                  <div className="plan-progress">
                    <p>
                      <strong>{isEnglish() ? `${done} of ${comparison.targets.length}` : `${comparison.targets.length} hedeften ${done} tanesi`}</strong>{" "}
                      {trEn("için geçerli ölçüm var.", "targets have a valid measurement.")}
                    </p>
                    <progress value={done} max={comparison.targets.length} aria-label={trEn("Planın tamamlanan kısmı", "Completed part of the plan")} />
                  </div>
                )}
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
                              ? `${trEn("doğu", "east")} ${decimal(t.station.position.local_x_m)} m · ${trEn("kuzey", "north")} ${decimal(t.station.position.local_north_m)} m · ${t.station.position.reference_id}`
                              : `${t.station.position.latitude}, ${t.station.position.longitude} · WGS84`}
                          </td>
                          <td>{decimal(t.depth)} m</td>
                          <td>
                            <Badge quality={!measurementsReady || !t.matches.length ? "" : t.valid.length ? "ok" : "unstable"}>
                              {measurementsReady ? t.status : trEn("Doğrulanamadı", "Not verified")}
                            </Badge>
                            {t.matches.length > 0 &&
                              (isEnglish() ? ` ${t.matches.length} records` : ` ${t.matches.length} kayıt`)}
                          </td>
                          <td>
                            {t.matches.length
                              ? t.matches.map((r) => `${decimal(r.depth)} m`).join(" · ")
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
      </div>
      <Fold title={trEn("Plan ne yapar, ne yapmaz?", "What does a plan do, and what not?")}>
        <ul>
          <li>{trEn("Plan yalnız ölçüm hedeflerini kaydeder; botu veya vinci hareket ettirmez.", "A plan only stores measurement targets; it does not move the boat or winch.")}</li>
          <li>{trEn("Kayıtlar istasyon kimliği ve hedef derinliğe göre eşleştirilir. Bu eşleşme konumun veya derinliğin doğru olduğunu kanıtlamaz.", "Records are matched by station ID and target depth. A match does not prove that the position or depth is accurate.")}</li>
          <li>{trEn("İlk ölçüm geldiğinde plan kilitlenir; böylece sonuçlar sonradan değişen bir planla karşılaştırılmaz.", "The plan locks when the first measurement arrives, so results are never compared with a plan changed afterwards.")}</li>
        </ul>
      </Fold>
      {editing && (
        <PlanEditor
          mission={mission}
          currentPlan={editing}
          operator={operator}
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
