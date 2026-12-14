import LanguagePicker from "./LanguagePicker.jsx";
import { trEn, isEnglish } from "./language.js";
import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Dialog, RecordsTable } from "./components.jsx";
import { PARAMS, STATIONS, initialMission, legendStops } from "./model.js";
import {
  displayMissionName,
  formatReading,
  getAllPages,
  QUALITY_LABELS,
  sceneRecords,
  toDisplayRecord,
} from "./api.js";
import OperatorAccess, { useOperator } from "./OperatorAccess.jsx";
import PlanEditor from "./PlanEditor.jsx";
import MissionPlan from "./MissionPlan.jsx";
import TelemetryPanel from "./TelemetryPanel.jsx";
import QualityReview from "./QualityReview.jsx";
import AnalysisPanel from "./AnalysisPanel.jsx";
import ResearchPanel from "./ResearchPanel.jsx";
const Twin = lazy(() => import("./Twin.jsx"));

function usePolledData(path, transform) {
  const [state, setState] = useState({
    data: [],
    loading: true,
    error: "",
    syncedAt: null,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function read() {
      try {
        const items = await getAllPages(path, controller.signal);
        if (!controller.signal.aborted)
          setState({
            data: items.map(transform),
            error: "",
            loading: false,
            syncedAt: Date.now(),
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
  }, [path, transform, attempt]);
  return { ...state, retry: () => setAttempt((v) => v + 1) };
}
const identity = (v) => v;

export default function ApiWorkspace({ onLanguage, onOpenDemo }) {
  const missions = usePolledData("/api/v1/missions", identity);
  const [chosen, setChosen] = useState("");
  const operator = useOperator();
  const [creating, setCreating] = useState(false);
  const [createdMission, setCreatedMission] = useState(null);
  useEffect(() => {
    if (missions.data.length)
      setChosen((current) => current || missions.data[0].id);
  }, [chosen, missions.data]);
  const mission =
    missions.data.find((m) => m.id === chosen) ||
    (createdMission?.id === chosen ? createdMission : missions.data[0]);
  return (
    <main className="api-workspace">
      <header className="api-heading">
          <LanguagePicker onChange={onLanguage} />
        <div>
          <span className="eyebrow">{trEn("AquaTwin · kalıcı veri", "AquaTwin · persistent data")}</span>
          <h1>{trEn("API çalışma alanı", "API workspace")}</h1>
          <p>
            {trEn("Görev ve ölçümler PostgreSQL üzerinden okunur. Fiziksel cihaz kontrolü yok.", "Missions and measurements are read from PostgreSQL. Physical device control is unavailable.")}
          </p>
        </div>
        <button className="btn" onClick={onOpenDemo}>
          {trEn("Sentetik demoya dön", "Back to synthetic demo")}
        </button>
      </header>
      <OperatorAccess operator={operator} />
      {operator.session.authenticated && (
        <button className="btn" onClick={() => setCreating(true)}>
          {trEn("Yeni görev oluştur", "New mission")}
        </button>
      )}
      {creating && (
        <PlanEditor
          csrf={operator.session.csrf_token}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false);
            setCreatedMission(created);
            setChosen(created.id);
            missions.retry();
          }}
        />
      )}
      <section className="panel api-controls" aria-label={trEn("Veri kaynağı", "Data source")}>
        <label>
          {trEn("Görev", "Mission")}
          <select
            value={mission?.id || ""}
            onChange={(e) => setChosen(e.target.value)}
          >
            {!missions.data.length && (
              <option value="">{trEn("Görev bulunamadı", "No missions found")}</option>
            )}
            {createdMission &&
              !missions.data.some((m) => m.id === createdMission.id) && (
                <option value={createdMission.id}>{displayMissionName(createdMission.name)}</option>
              )}
            {missions.data.map((m) => (
              <option key={m.id} value={m.id}>
                {displayMissionName(m.name)} · {m.source === "device" ? trEn("Cihaz", "Device") : trEn("Sentetik", "Synthetic")}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={missions.retry}>
          {trEn("Görevleri yenile", "Refresh missions")}
        </button>
        <span role="status">
          {missions.loading
            ? trEn("API bağlantısı kuruluyor…", "Connecting to API…")
            : missions.error
              ? trEn("API bağlantı sorunu", "API connection problem")
              : (isEnglish() ? `${missions.data.length} missions` : `${missions.data.length} görev`)}
        </span>
      </section>
      {missions.error && (
        <div className="notice warning" role="alert">
          {missions.error} {trEn("Son başarılı liste korunuyor. Backend'i başlatıp yeniden deneyin; demo verisi eklenmez.", "The last successful list is retained. Start the backend and try again; demo data is never added.")}
        </div>
      )}
      {!missions.loading && !missions.error && !mission && (
        <div className="panel api-empty">
          <h2>{trEn("Henüz görev yok", "No missions yet")}</h2>
          <p>
            {trEn("Backend örnek göndericisiyle bir görev ve ölçüm ekleyin. Adımlar backend/README.md içinde.", "Add a mission and measurements using the backend sample sender. Instructions are in backend/README.md.")}
          </p>
        </div>
      )}
      {mission && (
        <MissionData
          key={mission.id}
          mission={mission}
          operator={operator}
          missions={missions.data}
        />
      )}
    </main>
  );
}

function MissionData({ mission, operator, missions }) {
  const measurements = usePolledData(
    `/api/v1/measurements?mission_id=${encodeURIComponent(mission.id)}`,
    toDisplayRecord,
  );
  const [param, setParam] = useState("temp");
  const [filters, setFilters] = useState({});
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [view, setView] = useState("3d");
  const [cameraCommand, setCameraCommand] = useState(null);
  const [notice, setNotice] = useState("");
  const records = measurements.data;
  const positioned = useMemo(
    () => sceneRecords(records, param),
    [records, param],
  );
  const stations = useMemo(
    () => [...new Set(records.map((r) => r.station))].map((id) => ({ id })),
    [records],
  );
  function choose(record) {
    setSelected(record);
    setDetail(record);
  }
  const selectedStation = STATIONS.some((s) => s.id === selected?.station)
    ? selected.station
    : "S01";
  const theme = document.documentElement.dataset.theme || "light";
  return (
    <>
      <section className="panel api-summary" aria-label={trEn("Görev özeti", "Mission summary")}>
        <h2>{displayMissionName(mission.name)}</h2>
        <p>
          <strong>
            {mission.source === "device"
              ? trEn("Cihaz ölçümleri", "Device measurements")
              : trEn("SENTETİK KAYNAK · fiziksel ölçüm değil", "SYNTHETIC SOURCE · not a physical measurement")}
          </strong>
        </p>
        <p>
          {trEn("Görev kimliği:", "Mission ID:")} <code>{mission.id}</code>
        </p>
        <div role="status">
          {measurements.loading
            ? trEn("Ölçümler yükleniyor…", "Loading measurements…")
            : (isEnglish() ? `${records.length} measurements · ${records.filter((r) => r.quality === "ok").length} valid` : `${records.length} ölçüm · ${records.filter((r) => r.quality === "ok").length} geçerli`)}
          {measurements.syncedAt &&
            (isEnglish() ? ` · API last read: ${new Date(measurements.syncedAt).toLocaleTimeString("en-GB")}` : ` · API son okuma: ${new Date(measurements.syncedAt).toLocaleTimeString("tr-TR")}`)}
        </div>
        <p>
          {trEn("API 5 saniyede bir sorgulanır. Bu saat cihazın son bağlantı zamanı değildir.", "The API is polled every 5 seconds. This is not the time of the last device connection.")}
        </p>
        <button className="btn" onClick={measurements.retry}>
          {trEn("Ölçümleri yenile", "Refresh measurements")}
        </button>
      </section>
      {measurements.error && (
        <div className="notice warning" role="alert">
          {measurements.error} {trEn("Gösterilenler son başarılı okumadan kalan kayıtlar; güncel akış doğrulanamadı.", "The displayed records are from the last successful read; the current stream could not be verified.")}
        </div>
      )}
      {!measurements.loading && !measurements.error && !records.length && (
        <p className="notice info">{trEn("Bu göreve henüz ölçüm gönderilmedi.", "No measurements have been sent to this mission yet.")}</p>
      )}
      <p className="notice info">
        {trEn("Tablo, geçerli kayıt sayısı ve plan karşılaştırması ilk ingest kalite beyanını gösterir. Güncel parametre değerlendirmesi ölçüm ayrıntısında; analiz bu son değerlendirmeyi kullanır.", "The table, valid-record count and plan comparison show the original ingestion quality declaration. Current parameter assessments appear in measurement details; analysis uses the latest assessment.")}
      </p>
      <TelemetryPanel mission={mission} />
      <MissionPlan
        mission={mission}
        records={records}
        measurementsReady={!measurements.loading && !measurements.error}
        operator={operator}
      />
      <section className="panel api-scene">
        <div className="api-controls">
          <label>
            {trEn("3D parametresi", "3D parameter")}
            <select value={param} onChange={(e) => setParam(e.target.value)}>
              {Object.entries(PARAMS).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn"
            onClick={() => setView((v) => (v === "3d" ? "2d" : "3d"))}
          >
            {view === "3d" ? trEn("Üstten görünüm", "Top view") : trEn("3D görünüm", "3D view")}
          </button>
          {[
            ["in", trEn("Yakınlaştır", "Zoom in")],
            ["out", trEn("Uzaklaştır", "Zoom out")],
            ["reset", trEn("Kamerayı sıfırla", "Reset camera")],
          ].map(([action, label]) => (
            <button
              className="btn"
              key={action}
              onClick={() => setCameraCommand({ action, id: Date.now() })}
            >
              {label}
            </button>
          ))}
        </div>
        <p>
          {positioned.length} / {records.length} {trEn("kayıt bu parametreyle sahneye yerleştirilebilir. Yalnız demo-pond-v1 koordinatları ve seçili parametreyi içeren noktalar gösterilir.", "records can be plotted for this parameter. Only points with demo-pond-v1 coordinates and the selected parameter are shown.")}
        </p>
        <p>
          {trEn("Şematik gölet ve istasyonlar gerçek batimetri değildir. Telemetri ayrı panelde izlenir; sahnede bot/vinç ve rota gösterilmez. Bu aşamada yalnız ölçüm noktaları gösterilir.", "The schematic pond and stations are not surveyed bathymetry. Telemetry appears in a separate panel; the scene has no boat, winch or route. Only measurement points are shown here.")}
        </p>
        <Suspense fallback={<p>{trEn("3D sahne yükleniyor…", "Loading 3D scene…")}</p>}>
          <Twin
            mission={initialMission()}
            records={positioned}
            baseline={[]}
            param={param}
            depth={selected?.depth ?? 1}
            selectedStation={selectedStation}
            selectedRecord={selected}
            onSelectStation={() => {}}
            onSelectRecord={choose}
            view={view}
            mode="value"
            layer="points"
            theme={theme}
            reducedMotion={true}
            cameraCommand={cameraCommand}
            monitoringOnly={true}
          />
        </Suspense>
        <div
          className="api-colorbar"
          aria-hidden="true"
          style={{
            background: `linear-gradient(to right, ${legendStops(param).join(",")})`,
          }}
        />
        <p className="api-legend">
          {PARAMS[param].label}: {PARAMS[param].min}–{PARAMS[param].max}{" "}
          {PARAMS[param].unit} {trEn("· Cividis. Aralık dışı değerler uç renge kırpılır; ham değer tabloda korunur. Geçerli olmayan kayıtlar kırmızı işaretlenir.", "· Cividis. Out-of-range colors are clipped to the scale endpoints; the raw values remain in the table. Records that are not valid are marked in red.")}
        </p>
      </section>
      <AnalysisPanel mission={mission} missions={missions} />
      <ResearchPanel mission={mission} missions={missions} records={records} theme={theme} />
      <RecordsTable
        records={records}
        filters={filters}
        setFilters={setFilters}
        onSelect={choose}
        selectedId={selected?.id}
        notify={setNotice}
        missionName={displayMissionName(mission.name)}
        stationOptions={stations}
        depthOptions={[...new Set(records.map((r) => r.depth))].sort(
          (a, b) => a - b,
        )}
      />
      {notice && <p role="status">{notice}</p>}
      {detail && (
        <Dialog
          title={(isEnglish() ? `${detail.station} · ${detail.depth} m measurement` : `${detail.station} · ${detail.depth} m ölçümü`)}
          onClose={() => setDetail(null)}
        >
          <p>
            {QUALITY_LABELS[detail.quality]} ·{" "}
            {detail.packet.source === "device" ? trEn("Cihaz", "Device") : trEn("Sentetik", "Synthetic")}
          </p>
          <p>{detail.reason}</p>
          <dl className="api-details">
            <dt>{trEn("Ölçüm kimliği", "Measurement ID")}</dt>
            <dd>{detail.id}</dd>
            <dt>{trEn("Ölçüm zamanı · UTC", "Measurement time · UTC")}</dt>
            <dd>{detail.time}</dd>
            <dt>{trEn("Sunucu alım zamanı · UTC", "Server receipt time · UTC")}</dt>
            <dd>{detail.packet.received_at}</dd>
            <dt>{trEn("Hedef / gerçek derinlik", "Target / actual depth")}</dt>
            <dd>
              {detail.packet.target_depth_m} / {detail.depth} m
            </dd>
            <dt>{trEn("Konum", "Position")}</dt>
            <dd>{JSON.stringify(detail.packet.position)}</dd>
            <dt>{trEn("Kalibrasyon", "Calibration")}</dt>
            <dd>{detail.packet.calibration_id || trEn("Belirtilmedi", "Not specified")}</dd>
            {Object.entries(PARAMS).map(([key, p]) => (
              <div key={key}>
                <dt>{p.label}</dt>
                <dd>
                  {formatReading(detail[key], p.digits, p.unit)}
                  {detail.packet.parameters[key] &&
                    ` · ${detail.packet.parameters[key].sensor_id}`}
                </dd>
              </div>
            ))}
            <dt>{trEn("Ham örnek sayısı", "Raw sample count")}</dt>
            <dd>{detail.packet.raw_samples.length}</dd>
          </dl>
          <QualityReview key={detail.id} record={detail} operator={operator} />
          <details>
            <summary>{trEn("Orijinal API kaydı ve ham örnekler", "Original API record and raw samples")}</summary>
            <pre className="api-json">
              {JSON.stringify(detail.packet, null, 2)}
            </pre>
          </details>
        </Dialog>
      )}
    </>
  );
}
