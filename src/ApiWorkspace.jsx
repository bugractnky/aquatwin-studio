import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useRef, useState } from "react";
import {
  ChartNoAxesCombined,
  CheckCircle2,
  ClipboardList,
  Database,
  LayoutDashboard,
  RadioTower,
  RefreshCw,
  Rotate3d,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { PageIntro, RecordsTable } from "./components.jsx";
import { displayMissionName, getAllPages, toDisplayRecord } from "./api.js";
import { useTheme } from "./theme.js";
import Shell from "./Shell.jsx";
import MissionOverview from "./MissionOverview.jsx";
import MeasurementDetail from "./MeasurementDetail.jsx";
import OperatorAccess, { useOperator } from "./OperatorAccess.jsx";
import PlanEditor from "./PlanEditor.jsx";
import MissionPlan from "./MissionPlan.jsx";
import TelemetryPanel from "./TelemetryPanel.jsx";
import AnalysisPanel from "./AnalysisPanel.jsx";
import ResearchPanel from "./ResearchPanel.jsx";

const PAGE_KEY = "aquatwin-api-page",
  MISSION_KEY = "aquatwin-api-mission";
const pages = () => [
  ["overview", LayoutDashboard, trEn("Genel bakış", "Overview")],
  ["4d", Rotate3d, trEn("4D görünüm", "4D view")],
  ["records", Database, trEn("Ölçüm kayıtları", "Measurement records")],
  ["analysis", ChartNoAxesCombined, trEn("Analiz", "Analysis")],
  ["device", RadioTower, trEn("Cihaz durumu", "Device status")],
  ["plan", ClipboardList, trEn("Görev planı", "Mission plan")],
];
const knownPage = (id) => (pages().some(([key]) => key === id) ? id : "");
function savedChoice(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}
function saveChoice(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // The choice still applies until the page is reloaded.
  }
}

const EMPTY = { data: [], loading: true, error: "", syncedAt: null };
// Reads now and every 5 seconds. A new path never shows data of the previous one.
function usePolledData(path, transform) {
  const [state, setState] = useState({ ...EMPTY, path });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer;
    async function read() {
      try {
        const items = await getAllPages(path, controller.signal);
        if (!controller.signal.aborted)
          setState({
            path,
            data: items.map(transform),
            error: "",
            loading: false,
            syncedAt: Date.now(),
          });
      } catch (error) {
        if (!controller.signal.aborted)
          setState((old) => ({
            ...(old.path === path ? old : EMPTY),
            path,
            loading: false,
            error: error.message,
          }));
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
  return {
    ...(state.path === path ? state : EMPTY),
    retry: () => setAttempt((v) => v + 1),
  };
}
const identity = (v) => v;

export default function ApiWorkspace({ onLanguage, onOpenDemo, startPage }) {
  const [theme, setTheme] = useTheme();
  const [page, setPage] = useState(
    () => knownPage(startPage) || knownPage(savedChoice(PAGE_KEY)) || "overview",
  );
  const [param, setParam] = useState("temp");
  const missions = usePolledData("/api/v1/missions", identity);
  const [chosen, setChosen] = useState(() => savedChoice(MISSION_KEY));
  const operator = useOperator();
  const [refreshes, setRefreshes] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createdMission, setCreatedMission] = useState(null);
  const mission =
    missions.data.find((m) => m.id === chosen) ||
    (createdMission?.id === chosen ? createdMission : missions.data[0]);
  const measurements = usePolledData(
    mission
      ? `/api/v1/measurements?mission_id=${encodeURIComponent(mission.id)}`
      : null,
    toDisplayRecord,
  );
  // Keep the current mission when newer ones arrive at the top of the list.
  // A choice made before this effect runs wins over the automatic one.
  useEffect(() => {
    if (mission && mission.id !== chosen)
      setChosen((current) => (current === chosen ? mission.id : current));
  }, [mission?.id, chosen]);
  useEffect(() => {
    saveChoice(PAGE_KEY, page);
    window.scrollTo(0, 0);
    // A shortcut button disappears together with its page; keep keyboard users on the new one.
    if (document.activeElement === document.body)
      document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [page]);
  function chooseMission(id) {
    setChosen(id);
    saveChoice(MISSION_KEY, id);
  }
  const records = measurements.data;
  const offline = missions.error || measurements.error;
  const tabs = pages();
  return (
    <>
      <Shell
        site={
          <>
            <span>{trEn("KAYITLI VERİLER", "SAVED DATA")}</span>
            <h2>{trEn("API çalışma alanı", "API workspace")}</h2>
            <small>{trEn("Görev ve ölçümler sunucudan okunur", "Missions and measurements come from the server")}</small>
          </>
        }
        groups={[{ caption: trEn("SAYFALAR", "PAGES"), tabs }]}
        page={page}
        onNavigate={setPage}
        sidebarBottom={() => (
          <div className="simulation-note">
            <ShieldCheck size={18} />
            <div>
              <strong>{trEn("Yalnız izleme", "Monitoring only")}</strong>
              <small>{trEn("Bota veya vince komut göndermez.", "Sends no commands to the boat or winch.")}</small>
            </div>
          </div>
        )}
        place={trEn("API çalışma alanı", "API workspace")}
        title={tabs.find(([key]) => key === page)[2]}
        actions={
          <button className="btn" onClick={onOpenDemo}>
            {trEn("Sentetik demoya dön", "Back to synthetic demo")}
          </button>
        }
        theme={theme}
        onTheme={setTheme}
        onLanguage={onLanguage}
      >
        <section
          className={`mission-bar ${offline ? "status-error" : ""}`}
          aria-label={trEn("Görev seçimi ve veri durumu", "Mission selection and data status")}
        >
          <label>
            {trEn("Görev", "Mission")}
            <select
              value={mission?.id || ""}
              disabled={!mission}
              onChange={(e) => chooseMission(e.target.value)}
            >
              {!mission && (
                <option value="">
                  {missions.loading
                    ? trEn("Görevler yükleniyor…", "Loading missions…")
                    : missions.error
                      ? trEn("Görevler okunamadı", "Missions could not be read")
                      : trEn("Görev bulunamadı", "No missions found")}
                </option>
              )}
              {createdMission &&
                !missions.data.some((m) => m.id === createdMission.id) && (
                  <option value={createdMission.id}>
                    {displayMissionName(createdMission.name)}
                  </option>
                )}
              {missions.data.map((m) => (
                <option key={m.id} value={m.id}>
                  {displayMissionName(m.name)}
                </option>
              ))}
            </select>
          </label>
          {mission && (
            <div className="mission-facts">
              <span className="chip">
                {mission.source === "device"
                  ? trEn("Cihaz ölçümleri", "Device measurements")
                  : trEn("SENTETİK KAYNAK · fiziksel ölçüm değil", "SYNTHETIC SOURCE · not physical data")}
              </span>
              <span role="status">
                {measurements.loading
                  ? trEn("Ölçümler yükleniyor…", "Loading measurements…")
                  : isEnglish()
                    ? `${records.length} measurements · ${records.filter((r) => r.quality === "ok").length} valid`
                    : `${records.length} ölçüm · ${records.filter((r) => r.quality === "ok").length} geçerli`}
              </span>
            </div>
          )}
          <div className="mission-sync">
            <span
              title={trEn("Sunucu 5 saniyede bir okunur. Bu saat cihazın son bağlantı zamanı değildir.", "The server is read every 5 seconds. This is not the time of the last device connection.")}
            >
              {offline ? <WifiOff size={16} /> : <Wifi size={16} />}
              {offline
                ? trEn("Sunucuya ulaşılamıyor", "Server unreachable")
                : measurements.syncedAt || missions.syncedAt
                  ? `${trEn("Sunucudan okundu:", "Read from server:")} ${new Date(measurements.syncedAt || missions.syncedAt).toLocaleTimeString(trEn("tr-TR", "en-GB"))}`
                  : trEn("Bağlanıyor…", "Connecting…")}
            </span>
            <button
              className="btn small"
              onClick={() => {
                missions.retry();
                measurements.retry();
                setRefreshes((n) => n + 1);
              }}
            >
              <RefreshCw size={16} />
              {trEn("Yenile", "Refresh")}
            </button>
          </div>
        </section>
        <main id="main-content" tabIndex="-1" className="api-pages">
          {offline && (
            <div className="notice warning" role="alert">
              <WifiOff size={20} />
              <div>
                <strong>{trEn("Güncel veriler okunamadı", "Current data could not be read")}</strong>
                <p>
                  {offline}{" "}
                  {trEn("Sunucu çalışmıyor olabilir; açıldığında bu sayfa kendiliğinden güncellenir. Ekranda varsa son okunan veriler kalır; demo verisi eklenmez.", "The server may not be running; this page updates by itself once it is back. The last data read stays on screen when available; demo data is never added.")}
                </p>
              </div>
            </div>
          )}
          {page === "plan" && (
            <PageIntro
              title={trEn("Görev planı", "Mission plan")}
              text={trEn("Hangi istasyonda hangi derinliklerin ölçüleceğini planlayın ve alınan ölçümlerle karşılaştırın.", "Plan which depths to measure at each station and compare them with the recorded measurements.")}
            >
              {operator.session.authenticated && (
                <button className="btn primary" onClick={() => setCreating(true)}>
                  {trEn("Yeni görev oluştur", "New mission")}
                </button>
              )}
            </PageIntro>
          )}
          {page === "plan" && <OperatorAccess operator={operator} />}
          {!missions.loading && !missions.error && !mission && (
            <div className="panel empty-state">
              <h2>{trEn("Henüz görev yok", "No missions yet")}</h2>
              <p>
                {trEn("Görev planı sayfasında operatör girişi yapıp yeni görev oluşturun. Örnek veri göndermek için backend/README.md içindeki adımları izleyin.", "Sign in on the Mission plan page to create one. To send sample data, follow the steps in backend/README.md.")}
              </p>
              {page !== "plan" && (
                <button className="btn primary" onClick={() => setPage("plan")}>
                  {trEn("Görev planına git", "Go to the mission plan")}
                </button>
              )}
            </div>
          )}
          {mission && (
            <MissionPages
              key={mission.id}
              page={page}
              onNavigate={setPage}
              mission={mission}
              missions={missions.data}
              measurements={measurements}
              operator={operator}
              refreshes={refreshes}
              param={param}
              onParam={setParam}
              theme={theme}
            />
          )}
        </main>
      </Shell>
      {creating && (
        <PlanEditor
          operator={operator}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false);
            setCreatedMission(created);
            chooseMission(created.id);
            missions.retry();
          }}
        />
      )}
    </>
  );
}

// These read the server on their own, so they run only while they are open.
const LIVE_PAGES = ["device", "plan"];
// Other pages stay mounted once opened, so forms and calculations survive navigation.
function MissionPages({
  page,
  onNavigate,
  mission,
  missions,
  measurements,
  operator,
  refreshes,
  param,
  onParam,
  theme,
}) {
  const [visited, setVisited] = useState([page]);
  if (!visited.includes(page)) setVisited([...visited, page]);
  const [filters, setFilters] = useState({});
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef(0);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const records = measurements.data;
  function choose(record) {
    setSelected(record);
    setDetail(record);
  }
  function notify(text) {
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 5000);
  }
  const content = {
    overview: () => (
      <MissionOverview
        records={records}
        loading={measurements.loading}
        active={page === "overview"}
        param={param}
        onParam={onParam}
        selected={selected}
        onSelect={choose}
        onNavigate={onNavigate}
        theme={theme}
      />
    ),
    "4d": () => (
      <ResearchPanel
        mission={mission}
        missions={missions}
        records={records}
        ready={!measurements.loading}
        active={page === "4d"}
        parameter={param}
        onParameter={onParam}
        theme={theme}
      />
    ),
    records: () => (
      <>
        <PageIntro
          title={trEn("Ölçüm kayıtları", "Measurement records")}
          text={trEn("Seçili görevin bütün ölçümleri. Süzün, sütun başlığına basarak sıralayın veya CSV olarak indirin.", "Every measurement of the selected mission. Filter, sort by pressing a column heading, or download as CSV.")}
        />
        <RecordsTable
          records={records}
          filters={filters}
          setFilters={setFilters}
          onSelect={choose}
          selectedId={selected?.id}
          notify={notify}
          missionName={displayMissionName(mission.name)}
          stationOptions={[...new Set(records.map((r) => r.station))].map((id) => ({ id }))}
          depthOptions={[...new Set(records.map((r) => r.depth))].sort((a, b) => a - b)}
        />
        <p className="caption">
          {trEn("Tablodaki kalite, kayıt gelirken bildirilen ilk beyandır. Sonradan yapılan değerlendirme ölçüm ayrıntısında görünür; analizler son değerlendirmeyi kullanır.", "Quality in the table is the declaration received with the record. Later reviews appear in the measurement details; analyses use the latest review.")}
        </p>
      </>
    ),
    analysis: () => (
      <AnalysisPanel
        mission={mission}
        missions={missions}
        records={records}
        ready={!measurements.loading}
        active={page === "analysis"}
        parameter={param}
        onParameter={onParam}
      />
    ),
    device: () => <TelemetryPanel mission={mission} refreshes={refreshes} />,
    plan: () => (
      <MissionPlan
        mission={mission}
        records={records}
        measurementsReady={!measurements.loading && !measurements.error}
        operator={operator}
        refreshes={refreshes}
      />
    ),
  };
  return (
    <>
      {pages()
        .filter(([id]) => (LIVE_PAGES.includes(id) ? page === id : visited.includes(id)))
        .map(([id]) => (
          <div key={id} className="api-page" hidden={page !== id}>
            {content[id]()}
          </div>
        ))}
      <div className="sr-only" role="status">
        {notice}
      </div>
      {notice && (
        <div className="toast" aria-hidden="true">
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}
      {detail && (
        <MeasurementDetail
          record={detail}
          operator={operator}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}
