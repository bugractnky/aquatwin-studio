import Shell from "./Shell.jsx";
import { useTheme } from "./theme.js";
import { trEn, isEnglish, decimal, percent } from "./language.js";
import React, {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Navigation,
  ChartNoAxesCombined,
  Database,
  History,
  Settings2,
  Play,
  Pause,
  RotateCcw,
  Download,
  Check,
  AlertTriangle,
  Wifi,
  WifiOff,
  Anchor,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Plus,
  Minus,
  Focus,
  CircleHelp,
  ShieldCheck,
  MoveDown,
  CheckCircle2,
  Rotate3d,
  X,
} from "lucide-react";
import { SPEEDS, useMission } from "./useMission";
import {
  PARAMS,
  STATIONS,
  HISTORY,
  TOTAL,
  INITIAL_RECORDS,
  initialMission,
  PHASES,
  SETTLE,
  WINDOW,
  targets,
  accepted,
  completedStations,
  remainingSeconds,
  crossValidate,
  recommendations,
  legendStops,
} from "./model.js";
import {
  Badge,
  Dialog,
  Metric,
  Profile,
  RecordDetail,
  RecordsTable,
  downloadRecords,
} from "./components.jsx";
const Twin = lazy(() => import("./Twin.jsx"));
function savedSetting(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function saveSetting(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The choice still applies until the page is reloaded.
  }
}
const inRange = (value) => Math.max(0, Math.min(12, value));
function savedThreshold() {
  const value = savedSetting("aquatwin-do-threshold", 5);
  return Number.isFinite(value) ? inRange(value) : 5;
}
// A half-typed number such as "4." stays on screen; the last complete one is used.
function ThresholdField({ value, onChange }) {
  const [text, setText] = useState(String(value));
  return (
    <label>
      {trEn("DO dikkat eşiği (mg/L)", "DO attention threshold (mg/L)")}
      <input
        type="number"
        min="0"
        max="12"
        step=".5"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (Number.isFinite(e.target.valueAsNumber))
            onChange(inRange(e.target.valueAsNumber));
        }}
        onBlur={() => setText(String(value))}
      />
    </label>
  );
}
function SpeedField({ live, children, className }) {
  const names = [trEn("normal", "normal"), trEn("hızlı", "fast"), trEn("çok hızlı", "very fast")];
  return (
    <label className={className}>
      {children}
      <select
        value={live.speed}
        onChange={(e) => live.setSpeed(+e.target.value)}
      >
        {SPEEDS.map((speed, i) => (
          <option key={speed} value={speed}>
            {speed}× · {names[i]}
          </option>
        ))}
      </select>
    </label>
  );
}
function useReducedMotion() {
  const [system, setSystem] = useState(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    [manual, setManual] = useState(() =>
      savedSetting("aquatwin-motion", false),
    );
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)"),
      f = () => setSystem(q.matches);
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, []);
  return [
    system || manual,
    manual,
    (value) => {
      setManual(value);
      saveSetting("aquatwin-motion", value);
    },
    system,
  ];
}
export default function App({ onLanguage, onOpenApi }) {
  const live = useMission();
  const [theme, setTheme] = useTheme();
  const [page, setPage] = useState("live"),
    [reducedMotion, manualMotion, setManualMotion, systemMotion] =
      useReducedMotion(),
    [param, setParam] = useState("do"),
    [depth, setDepth] = useState(2),
    [view, setView] = useState("3d"),
    [layer, setLayer] = useState("points"),
    [mode, setMode] = useState("value"),
    [station, setStation] = useState("S03"),
    [follow, setFollow] = useState(true),
    [selectedRecord, setSelectedRecord] = useState(null),
    [detail, setDetail] = useState(null),
    [confirmation, setConfirmation] = useState(null),
    [filters, setFilters] = useState({}),
    [toast, setToast] = useState(""),
    [cameraCommand, setCameraCommand] = useState(null),
    [archive, setArchive] = useState("M011"),
    [replay, setReplay] = useState(Infinity),
    [replaying, setReplaying] = useState(false),
    [threshold, setThreshold] = useState(savedThreshold);
  useEffect(() => {
    if (follow) setStation(STATIONS[live.mission.stationIndex].id);
  }, [follow, live.mission.stationIndex]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    if (page !== "history") setReplaying(false);
  }, [page]);
  const historic = HISTORY.find((m) => m.id === archive),
    isHistory = page === "history",
    shown = Math.min(replay, historic.records.length),
    allShown = shown === historic.records.length;
  useEffect(() => {
    if (!replaying) return;
    if (allShown) {
      setReplaying(false);
      return;
    }
    const id = setTimeout(() => setReplay(shown + 1), 900);
    return () => clearTimeout(id);
  }, [replaying, shown, allShown]);
  const records = isHistory ? historic.records.slice(0, shown) : live.records;
  const ok = useMemo(() => accepted(records), [records]),
    active = STATIONS[live.mission.stationIndex],
    selected = STATIONS.find((s) => s.id === station),
    p = PARAMS[param];
  const low = ok.filter((r) => r.do < threshold),
    bad = records.filter((r) => r.quality !== "ok"),
    rmse = useMemo(() => crossValidate(records, param), [records, param]),
    recs = useMemo(() => recommendations(records), [records]);
  const blocked = live.scenario === "link" || live.scenario === "winch",
    wait = remainingSeconds(live.mission),
    phase = live.mission.completed
      ? live.mission.aborted
        ? trEn("Erken bitirildi · sensör toplandı", "Ended early · sensor retracted")
        : trEn("Görev tamamlandı", "Mission complete")
      : blocked
        ? live.scenario === "link"
          ? trEn("Bağlantı kesildi", "Connection lost")
          : trEn("Vinç hatası", "Winch fault")
        : live.mission.phase === "review"
          ? trEn("Kararsız ölçüm · tekrar gerekli", "Unstable measurement · retry required")
          : live.running
            ? PHASES[live.mission.phase]
            : live.mission.phase === "ready"
              ? trEn("Başlatılmaya hazır", "Ready to start")
              : trEn("Duraklatıldı", "Paused");
  function navigate(value) {
    if (value === "4d") return onOpenApi("4d");
    setPage(value);
    setDetail(null);
    setFilters({});
    if (value === "analysis") {
      setLayer("slice");
      setMode("value");
    }
    if (value === "live") setLayer("points");
  }
  function selectStation(id) {
    setStation(id);
    setFollow(false);
    setSelectedRecord(null);
  }
  function selectRecord(row) {
    selectStation(row.station);
    setDepth(row.depth);
    setSelectedRecord(row);
    setDetail(row);
  }
  function command(action) {
    setCameraCommand({ action, id: Date.now() });
  }
  function reset() {
    live.reset();
    setFollow(true);
    setSelectedRecord(null);
    setDetail(null);
    setStation("S03");
    setConfirmation(null);
    setToast(trEn("Yeni demo hazır. S01–S02 başlangıç ölçümleri yüklendi.", "New demo ready. Initial S01–S02 measurements loaded."));
  }
  const mainAction = live.mission.completed
    ? trEn("Yeni demo", "New demo")
    : live.running
      ? trEn("Duraklat", "Pause")
      : live.mission.phase === "ready"
        ? trEn("Demoyu başlat", "Start demo")
        : trEn("Devam et", "Resume");
  const tabs = [
    ["live", Navigation, trEn("Canlı görev", "Live mission")],
    ["analysis", ChartNoAxesCombined, trEn("Analiz", "Analysis")],
    ["data", Database, trEn("Ölçüm kayıtları", "Measurement records")],
    ["history", History, trEn("Görev geçmişi", "Mission history")],
  ];
  const sceneMission = isHistory
    ? {
        ...initialMission(),
        stationIndex: Math.max(0, STATIONS.findIndex((s) => s.id === records.at(-1)?.station)),
        depth: 0,
        phase: "ready",
      }
    : live.mission;
  const selectedInfo = ok.filter((r) => r.station === station);
  return (
    <>
      <Shell
        site={
          <>
            <span>METU NCC</span>
            <strong>{trEn("Gölet Araştırma Alanı", "Pond research site")}</strong>
            <small>{trEn("Bot + vinç · ESC 491 / 492", "Boat + winch · ESC 491 / 492")}</small>
          </>
        }
        groups={[
          { caption: trEn("DEMO", "DEMO"), tabs },
          {
            caption: trEn("KAYITLI VERİLER", "SAVED DATA"),
            tabs: [["4d", Rotate3d, trEn("4D görünüm", "4D view")]],
          },
        ]}
        page={page}
        onNavigate={navigate}
        sidebarBottom={(go) => (
          <>
            <div className="simulation-note">
              <ShieldCheck size={18} />
              <div>
                <strong>{trEn("Simülasyon ortamı", "Simulation environment")}</strong>
                <small>{trEn("Fiziksel cihaza komut göndermez.", "Does not send commands to physical devices.")}</small>
              </div>
            </div>
            <button
              className={
                page === "settings" ? "nav-setting active" : "nav-setting"
              }
              onClick={() => go("settings")}
              aria-current={page === "settings" ? "page" : undefined}
            >
              <Settings2 size={19} />
              {trEn("Ayarlar ve senaryolar", "Settings and scenarios")}
            </button>
            <a
              className="research-link"
              href="https://doi.org/10.1371/journal.pone.0199239"
              target="_blank"
              rel="noreferrer"
            >
              <CircleHelp size={17} />
              {trEn("Bilimsel renk skalası ↗", "Scientific colour scale ↗")}
            </a>
          </>
        )}
        place="METU NCC"
        title={
          page === "settings"
            ? trEn("Ayarlar", "Settings")
            : tabs.find((t) => t[0] === page)?.[2]
        }
        actions={
          <>
            <button className="btn" onClick={() => onOpenApi()}>
              {trEn("Kayıtlı veriler", "Saved data")}
            </button>
            <span className="demo-badge">{trEn("SENTETİK VERİ", "SYNTHETIC DATA")}</span>
          </>
        }
        theme={theme}
        onTheme={setTheme}
        onLanguage={onLanguage}
      >
        <div
          className={`mission-status ${blocked ? "status-error" : ""}`}
          role="region"
          aria-label={trEn("Sürekli görünür görev durumu", "Persistent mission status")}
        >
          <div className="status-id">
            <span className={`status-dot ${live.running ? "running" : ""}`} />
            <strong>M012</strong>
            <span className="status-text">{phase}</span>
          </div>
          <div className="status-facts">
            <span>
              <Navigation size={15} />
              <b>{active.id}</b> {trEn("aktif", "active")}
            </span>
            <span>
              <Anchor size={15} />
              <b>{decimal(live.mission.depth, 1)} m</b> / {live.mission.target} m
            </span>
            <span className={live.age > 5 ? "warning-text" : ""}>
              {live.scenario === "link" ? (
                <WifiOff size={15} />
              ) : (
                <Wifi size={15} />
              )}
              {trEn("Son telemetri:", "Last telemetry:")} {live.age} {trEn("sn", "s")}
            </span>
          </div>
        </div>
        <main id="main-content" tabIndex="-1" className={page === "live" ? "live-page" : undefined}>
          <div className="page-intro">
            <div>
              <div className="eyebrow">
                {isHistory
                  ? trEn("ZAMAN BOYUTUNDA İNCELEME", "EXPLORE OVER TIME")
                  : page === "analysis"
                    ? trEn("ÖLÇÜMDEN MEKÂNSAL TAHMİNE", "FROM MEASUREMENT TO SPATIAL PREDICTION")
                    : trEn("SU KALİTESİ İZLEME", "WATER QUALITY MONITORING")}
              </div>
              <h1>
                {
                  {
                    live: trEn("Görev kontrolü", "Mission control"),
                    analysis: trEn("Gölet analizi", "Pond analysis"),
                    data: trEn("Ölçüm kayıtları", "Measurement records"),
                    history: trEn("Görev geçmişi", "Mission history"),
                    settings: trEn("Ayarlar ve test senaryoları", "Settings and test scenarios"),
                  }[page]
                }
              </h1>
              <p>
                {
                  {
                    live: trEn("Botu, vinci ve ölçüm kalitesini tek yerde izleyin.", "Monitor the boat, winch and measurement quality in one place."),
                    analysis:
                      trEn("Derinlikleri karşılaştırın; ölçülen ve tahmin edilen alanları ayırın.", "Compare depths and distinguish measured from estimated regions."),
                    data: trEn("Bütün demo ölçümleri. Süzün, sütun başlığına basarak sıralayın veya CSV olarak indirin.", "Every demo measurement. Filter, sort by pressing a column heading, or download as CSV."),
                    history:
                      trEn("Tamamlanmış sentetik görevleri zaman sırasıyla inceleyin.", "Explore completed synthetic missions in chronological order."),
                    settings:
                      trEn("Görünümü ayarlayın; bir arıza olduğunda ekranda ne göründüğünü deneyin.", "Adjust the display and see what the screen shows when something goes wrong."),
                  }[page]
                }
              </p>
            </div>
            {page === "live" && (
              <div className="primary-actions">
                {!live.mission.completed && (
                  <SpeedField live={live} className="speed-field">
                    {trEn("Hız", "Speed")}
                  </SpeedField>
                )}
                <button
                  className="btn primary"
                  disabled={blocked || live.mission.phase === "review"}
                  onClick={() =>
                    live.mission.completed
                      ? setConfirmation("reset")
                      : live.toggle()
                  }
                >
                  {live.mission.completed ? (
                    <RotateCcw size={18} />
                  ) : live.running ? (
                    <Pause size={18} />
                  ) : (
                    <Play size={18} />
                  )}{" "}
                  {mainAction}
                </button>
                {!live.mission.completed &&
                  !live.mission.aborted &&
                  live.mission.phase !== "ready" && (
                    <button
                      className="btn"
                      onClick={() => setConfirmation("abort")}
                    >
                      {trEn("Demoyu bitir", "End demo")}
                    </button>
                  )}
              </div>
            )}
          </div>
          {(blocked ||
            live.mission.phase === "review" ||
            live.storageError) && (
            <section className="notice error" role="alert">
              <AlertTriangle size={22} />
              <div>
                <strong>{live.storageError || phase}</strong>
                <p>
                  {live.storageError
                    ? trEn("Görünüm açık olduğu sürece kayıtlar korunur; yenilemeden önce dışa aktarın.", "Records remain available while this view is open; export them before refreshing.")
                    : live.scenario === "link"
                      ? trEn("Son bilinen değerler donduruldu. Görüntülenen derinlik güncel olmayabilir. Bu demo senaryosunda akış durduruldu.", "Last known values are frozen. The displayed depth may be outdated. This demo scenario has stopped the data flow.")
                      : live.scenario === "winch"
                        ? trEn("Vinç hareketi durduruldu. Hata giderilmeden devam edilemez.", "Winch movement stopped. Clear the fault before continuing.")
                        : trEn("Bu kayıt saklandı ama tahmin hesabına katılmayacak. Aynı derinlikte yeniden ölçüm alın.", "This record is kept but left out of the estimates. Repeat the measurement at the same depth.")}
                </p>
              </div>
              {blocked ? (
                <button className="btn" onClick={live.recover}>
                  {trEn("Demoda hatayı gider", "Clear demo fault")}
                </button>
              ) : live.mission.phase === "review" ? (
                <button className="btn" onClick={live.retry}>
                  {trEn("Aynı derinlikte tekrar ölç", "Retry at same depth")}
                </button>
              ) : null}
            </section>
          )}
          {page === "settings" ? (
            <div className="settings-grid">
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>{trEn("Görünüm ve erişilebilirlik", "Display and accessibility")}</h2>
                    <p>{trEn("Tercihler bu tarayıcıda saklanır.", "Preferences are saved in this browser.")}</p>
                  </div>
                </div>
                <div className="settings-body">
                  <label>
                    {trEn("Tema", "Theme")}
                    <select
                      value={theme}
                      onChange={(e) => setTheme(e.target.value)}
                    >
                      <option value="light">{trEn("Açık · saha ve gündüz", "Light · field and daylight")}</option>
                      <option value="dark">{trEn("Koyu · düşük ışık", "Dark · low light")}</option>
                    </select>
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={manualMotion}
                      onChange={(e) => setManualMotion(e.target.checked)}
                    />
                    {trEn("Dekoratif hareketleri azalt", "Reduce decorative motion")}
                  </label>
                  <p className="caption">
                    {trEn("Sistem tercihi:", "System preference:")}{" "}
                    {systemMotion ? trEn("hareket azaltma açık", "reduced motion enabled") : trEn("standart", "standard")}{trEn(". Ölçüm konumu her iki durumda da güncellenir; yalnızca dekoratif salınım ve geçişler azaltılır.", ". Measurement positions update in both modes; only decorative sway and transitions are reduced.")}
                  </p>
                  <SpeedField live={live}>
                    {trEn("Demo hızı", "Demo speed")}
                  </SpeedField>
                  <p className="caption">
                    {SETTLE} {trEn("sn stabilizasyon +", "s stabilization +")} {WINDOW} {trEn("sn ölçüm, hızlandırılmış gösterim içindir. Gerçek prob süreleri değildir.", "s measurement are for the accelerated demo. They do not represent actual probe response times.")}
                  </p>
                </div>
              </section>
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>{trEn("Hata senaryoları", "Fault scenarios")}</h2>
                    <p>{trEn("Yalnızca simülasyon davranışını değiştirir.", "Changes simulation behaviour only.")}</p>
                  </div>
                </div>
                <div className="settings-body">
                  <label>
                    {trEn("Test senaryosu", "Test scenario")}
                    <select
                      value={live.scenario}
                      onChange={(e) => live.changeScenario(e.target.value)}
                    >
                      <option value="normal">{trEn("Normal çalışma", "Normal operation")}</option>
                      <option value="link">{trEn("Bağlantı kesilmesi", "Connection loss")}</option>
                      <option value="winch">{trEn("Vinç hatası", "Winch fault")}</option>
                      <option value="unstable">
                        {trEn("Bir sonraki ölçüm kararsız", "Next measurement unstable")}
                      </option>
                    </select>
                  </label>
                  <ThresholdField
                    value={threshold}
                    onChange={(value) => {
                      setThreshold(value);
                      saveSetting("aquatwin-do-threshold", value);
                    }}
                  />
                  <p className="caption">
                    {trEn("Bu eşik demo amaçlıdır; gölete, türe veya mevzuata göre doğrulanmış bir limit değildir.", "This demo threshold has not been validated for the pond, species or regulatory requirements.")}
                  </p>
                  <button
                    className="btn danger"
                    onClick={() => setConfirmation("reset")}
                  >
                    <RotateCcw size={17} />
                    {trEn("Demo kayıtlarını sıfırla", "Reset demo records")}
                  </button>
                </div>
              </section>
              <section className="panel settings-wide">
                <div className="panel-head">
                  <h2>{trEn("Veri ve model sınırları", "Data and model limitations")}</h2>
                </div>
                <div className="settings-body">
                  <p>
                    {trEn("Gölet geometrisi, batimetri, koordinatlar, telemetri, ham pencereler ve tarihsel görevler sentetiktir. Gerçek gölet araştırması veya donanım bağlantısı bulunmaz.", "Pond geometry, bathymetry, coordinates, telemetry, raw windows and historical missions are synthetic. No actual pond survey or hardware connection is available.")}
                  </p>
                  <p>
                    {trEn("Analiz katmanında IDW (ters mesafe ağırlıklandırma) kullanılır. Derinlik farkı mesafede 8× ağırlıklandırılır. Bu katsayı demo tercihidir; saha verisiyle ayarlanmalıdır. En yakın ölçüme uzaklık, güven aralığı veya hata olasılığı değildir. GP/kriging uygulanmamıştır.", "The analysis layer uses IDW (inverse distance weighting). Depth differences are weighted 8× in the distance calculation. This demo setting needs field data for tuning. The distance to the nearest measurement is neither a confidence interval nor an error probability. GP/kriging is not implemented in this demo.")}
                  </p>
                  <p>
                    {trEn("Veriler bu tarayıcıda yerel olarak saklanır. Yenilemeden sonra görev duraklatılarak geri yüklenir. Dışa aktarma, filtrelenmiş kayıtların kapsamını açıkça gösterir.", "Data is saved locally in this browser. After a refresh, the mission is restored in a paused state. Exports clearly identify the filtered record scope.")}
                  </p>
                </div>
              </section>
            </div>
          ) : (
            <>
              {isHistory && (
                <section className="panel history-controls">
                  <label>
                    {trEn("Görev", "Mission")}
                    <select
                      value={archive}
                      onChange={(e) => {
                        setArchive(e.target.value);
                        setReplay(Infinity);
                        setReplaying(false);
                      }}
                    >
                      {HISTORY.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id} · {m.date} · {m.kind}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="btn"
                    onClick={() => {
                      if (allShown) setReplay(0);
                      setReplaying((v) => !v);
                    }}
                  >
                    {replaying ? <Pause size={17} /> : <Play size={17} />}{" "}
                    {replaying ? trEn("Duraklat", "Pause") : trEn("Ölçümleri oynat", "Play measurements")}
                  </button>
                  <label className="replay-range">
                    {trEn("Gösterilen ölçüm:", "Measurements shown:")} {shown} / {historic.records.length}
                    <input
                      type="range"
                      min="0"
                      max={historic.records.length}
                      value={shown}
                      onChange={(e) => {
                        setReplay(+e.target.value);
                        setReplaying(false);
                      }}
                    />
                  </label>
                  <div className="step-buttons">
                    {[
                      [-1, trEn("Önceki", "Previous"), shown === 0],
                      [1, trEn("Sonraki", "Next"), allShown],
                    ].map(([step, label, end]) => (
                      <button
                        key={step}
                        className="btn"
                        disabled={end}
                        onClick={() => {
                          setReplay(shown + step);
                          setReplaying(false);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p>
                    {trEn("Ölçümler alındıkları sırayla gösterilir; botun gerçekte izlediği yol değildir. Üstteki durum şeridi güncel M012 demosuna aittir.", "Measurements appear in the order they were taken; this is not the route the boat actually followed. The status bar at the top belongs to the current M012 demo.")}
                  </p>
                </section>
              )}
              {page === "data" ? (
                <RecordsTable
                  records={records}
                  filters={filters}
                  setFilters={setFilters}
                  onSelect={selectRecord}
                  selectedId={selectedRecord?.id}
                  notify={setToast}
                  missionName="M012"
                />
              ) : (
                <>
                  <div className="metrics-row">
                    <Metric
                      label={trEn("Geçerli ölçüm", "Valid measurements")}
                      value={`${ok.length}`}
                      unit={`/ ${TOTAL}`}
                      text={
                        !bad.length
                          ? trEn("Kararsız ölçüm yok", "No unstable measurements")
                          : isEnglish()
                            ? `${bad.length} unstable, left out of the estimates`
                            : `${bad.length} kararsız ölçüm tahmine katılmadı`
                      }
                    />
                    <Metric
                      label={trEn("Tamamlanan istasyon", "Completed stations")}
                      value={`${completedStations(records)}`}
                      unit="/ 5"
                      text={trEn("Bütün hedef derinlikleri ölçülenler", "Stations with every target depth measured")}
                    />
                    <Metric
                      label={trEn("En düşük oksijen", "Lowest oxygen")}
                      value={
                        ok.length
                          ? decimal(Math.min(...ok.map((r) => r.do)), 2)
                          : "—"
                      }
                      unit="mg/L"
                      text={
                        ok.length
                          ? isEnglish()
                            ? `${low.length || "No"} measurement${low.length > 1 ? "s" : ""} below ${decimal(threshold)} mg/L`
                            : `${decimal(threshold)} mg/L altında ${low.length ? `${low.length} ölçüm var` : "ölçüm yok"}`
                          : trEn("Henüz ölçüm yok", "No measurements yet")
                      }
                      warning={!!low.length}
                    />
                  </div>
                  <div className={`workspace-grid ${page === "live" ? "live-grid" : ""}`}>
                    <section className="panel twin-panel">
                      <div className="panel-head">
                        <div>
                          <h2>
                            {page === "live"
                              ? trEn("Bot ve ölçüm konumları", "Boat and measurement positions")
                              : trEn("Mekânsal görünüm", "Spatial view")}
                          </h2>
                          <p>
                            {trEn("İncelenen:", "Reviewing:")} <strong>{station}</strong> ·{" "}
                            {selectedInfo.length}/{targets(selected).length}{" "}
                            {trEn("derinlik ölçüldü", "depths measured")}
                          </p>
                        </div>
                        <div
                          className="segmented"
                          role="group"
                          aria-label={trEn("Görünüm boyutu", "View dimensions")}
                        >
                          {["2d", "3d"].map((v) => (
                            <button
                              key={v}
                              aria-pressed={view === v}
                              onClick={() => setView(v)}
                            >
                              {v.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="scene-toolbar">
                        <label>
                          {trEn("Parametre", "Parameter")}
                          <select
                            value={param}
                            onChange={(e) => setParam(e.target.value)}
                          >
                            {Object.entries(PARAMS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                                {v.unit ? ` (${v.unit})` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {trEn("İncelenen istasyon", "Station under review")}
                          <select
                            value={station}
                            onChange={(e) => selectStation(e.target.value)}
                          >
                            {STATIONS.map((s) => (
                              <option key={s.id}>{s.id}</option>
                            ))}
                          </select>
                        </label>
                        {!isHistory && (
                          <button
                            className={`btn follow-btn ${follow ? "pressed" : ""}`}
                            aria-pressed={follow}
                            onClick={() => {
                              setFollow(!follow);
                              if (!follow) setStation(active.id);
                            }}
                          >
                            <Focus size={17} />
                            {follow ? trEn("Bot takibi açık", "Following boat") : trEn("Botu takip et", "Follow boat")}
                          </button>
                        )}
                      </div>
                      {page !== "live" && (
                        <div className="analysis-toolbar">
                          <label>
                            {trEn("Gösterim", "Display")}
                            <select
                              value={layer}
                              onChange={(e) => {
                                setLayer(e.target.value);
                                if (e.target.value === "section") setView("3d");
                              }}
                            >
                              <option value="points">{trEn("Yalnızca ölçümler", "Measurements only")}</option>
                              <option value="slice">{trEn("Tahmin · seçili derinlik", "Estimate · selected depth")}</option>
                              <option value="section">{trEn("Tahmin · dikey kesit", "Estimate · vertical section")}</option>
                            </select>
                          </label>
                          <label>
                            {trEn("Renkler neyi göstersin?", "What the colours show")}
                            <select
                              value={mode}
                              onChange={(e) => setMode(e.target.value)}
                              disabled={layer === "points"}
                            >
                              <option value="value">
                                {trEn("Tahmini değer", "Estimated value")}
                              </option>
                              <option value="support">
                                {trEn("En yakın ölçüme uzaklık", "Distance to the nearest measurement")}
                              </option>
                              <option value="delta">
                                {trEn("M011 görevine göre fark", "Difference from mission M011")}
                              </option>
                            </select>
                          </label>
                        </div>
                      )}
                      <div className="scene-area">
                        <Suspense
                          fallback={
                            <div className="scene-loading" role="status">
                              {trEn("3D görünüm hazırlanıyor…", "Preparing 3D view…")}
                            </div>
                          }
                        >
                          <Twin
                            mission={sceneMission}
                            records={records}
                            baseline={HISTORY[0].records}
                            param={param}
                            depth={depth}
                            selectedStation={station}
                            selectedRecord={selectedRecord}
                            onSelectStation={selectStation}
                            onSelectRecord={selectRecord}
                            view={view}
                            mode={mode}
                            layer={layer}
                            theme={theme}
                            reducedMotion={reducedMotion}
                            cameraCommand={cameraCommand}
                          />
                        </Suspense>
                        <div className="scene-state">
                          <span className="chip">
                            {layer === "points"
                              ? trEn("● Ölçüm noktaları", "● Measurement points")
                              : layer === "slice"
                                ? (isEnglish() ? `Estimate · ${decimal(depth, 1)} m deep` : `Tahmin · ${decimal(depth, 1)} m derinlik`)
                                : (isEnglish() ? `Estimate · section through ${station}` : `Tahmin · ${station} üzerinden kesit`)}
                          </span>
                        </div>
                      </div>
                      <div
                        className="camera-controls"
                        role="group"
                        aria-label={trEn("Kamera kontrolleri", "Camera controls")}
                      >
                        <span>{trEn("Kamera", "Camera")} · <small>{trEn("Ctrl + tekerlek yakınlaştırır", "Ctrl + wheel zooms")}</small></span>
                        {[
                          ["left", ArrowLeft, trEn("Sola döndür", "Rotate left")],
                          ["right", ArrowRight, trEn("Sağa döndür", "Rotate right")],
                          ["up", ArrowUp, trEn("Yukarı döndür", "Rotate up")],
                          ["down", ArrowDown, trEn("Aşağı döndür", "Rotate down")],
                          ["in", Plus, trEn("Yakınlaştır", "Zoom in")],
                          ["out", Minus, trEn("Uzaklaştır", "Zoom out")],
                          ["reset", RotateCcw, trEn("Kamerayı sıfırla", "Reset camera")],
                        ].map(([action, Icon, label]) => (
                          <button
                            className="icon-btn"
                            key={action}
                            aria-label={label}
                            title={label}
                            disabled={
                              view === "2d" &&
                              ["left", "right", "up", "down"].includes(action)
                            }
                            onClick={() => command(action)}
                          >
                            <Icon size={18} />
                          </button>
                        ))}
                      </div>
                      <div className="slice-controls">
                        <label>
                          {layer === "points"
                            ? trEn("Vurgulanan ölçüm derinliği", "Highlighted measurement depth")
                            : trEn("Gösterilen derinlik", "Depth shown")}
                          <select
                            value={depth}
                            onChange={(e) => setDepth(+e.target.value)}
                          >
                            {[1, 2, 3].map((d) => (
                              <option key={d} value={d}>
                                {decimal(d, 1)} m
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="color-scale">
                          <div className="scale-title">
                            {mode === "support" && layer !== "points"
                              ? trEn("Uzaklık göstergesi (güven aralığı değil)", "Distance indicator (not a confidence interval)")
                              : mode === "delta" && layer !== "points"
                                ? (isEnglish() ? `${p.label}: difference from M011` : `${p.label}: M011'e göre fark`)
                                : (isEnglish() ? `${p.label} · ${p.unit || "dimensionless"}` : `${p.label} · ${p.unit || "birimsiz"}`)}
                          </div>
                          <div
                            className="ramp"
                            style={{
                              background: `linear-gradient(90deg,${legendStops(param, layer === "points" ? "value" : mode).join(",")})`,
                            }}
                          />
                          <div className="scale-ticks">
                            {(mode === "support" && layer !== "points"
                              ? [0, 0.5, 1]
                              : mode === "delta" && layer !== "points"
                                ? [-p.delta, 0, p.delta]
                                : [p.min, (p.min + p.max) / 2, p.max]
                            ).map((n) => (
                              <span key={n}>
                                {decimal(n, param === "ec" ? 0 : 1)}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="panel-foot">
                        <strong>
                          {trEn("● Küre: geçerli ölçüm · ◆ Elmas: kararsız kayıt.", "● Sphere: valid measurement · ◆ Diamond: unstable record.")}
                        </strong>
                        {layer === "points"
                          ? trEn(" Su hacmi bir veri tahmini değildir.", " The water volume is schematic.")
                          : trEn(" Renkli yüzey IDW tahminidir; ölçülmüş alan anlamına gelmez. Dört geçerli örnekten önce gösterilmez.", " The coloured surface shows an IDW estimate after at least four valid samples. It does not show measured coverage.")}{" "}
                        {layer === "section" &&
                          trEn("Kesit, seçili istasyonun kuzey koordinatından geçer.", "The section passes through the selected station's north coordinate.")}
                      </div>
                    </section>
                    <aside className="side-panels">
                      {page === "live" ? (
                        <>
                          <section className="panel winch-panel">
                            <div className="panel-head">
                              <div>
                                <h2>{trEn("Vinç ve sensör", "Winch and sensor")}</h2>
                                <p>{trEn("Aktif istasyon ·", "Active station ·")} {active.id}</p>
                              </div>
                              <span className="chip">POD-01</span>
                            </div>
                            <div className="winch-layout">
                              <div className="winch-visual" aria-hidden="true">
                                <div className="drum" />
                                <div className="waterline" />
                                <div
                                  className="tether"
                                  style={{
                                    height: 30 + live.mission.depth * 25,
                                  }}
                                />
                                <div
                                  className="pod-icon"
                                  style={{ top: 53 + live.mission.depth * 25 }}
                                />
                                <span>{trEn("Yüzey", "Surface")}</span>
                                <small>{decimal(active.bottom, 1)} {trEn("m dip", "m bottom depth")}</small>
                              </div>
                              <div className="depth-readout">
                                <span>
                                  {blocked
                                    ? trEn("SON BİLİNEN DERİNLİK", "LAST KNOWN DEPTH")
                                    : trEn("SENSÖR DERİNLİĞİ · DEMO", "SENSOR DEPTH · DEMO")}
                                </span>
                                <strong>
                                  {decimal(live.mission.depth, 1)}{" "}
                                  <small>m</small>
                                </strong>
                                <p>{trEn("Hedef", "Target")} {decimal(live.mission.target, 1)} m</p>
                              </div>
                            </div>
                            <div
                              className={`phase-readout ${blocked ? "error-text" : ""}`}
                            >
                              <strong aria-live="polite" aria-atomic="true">
                                {phase}
                              </strong>
                              {wait !== null && live.running && (
                                <span>
                                  {trEn("Bu aşama yaklaşık", "About")} {Math.ceil(wait / live.speed)} {trEn("sn sürecek", "s left in this phase")}
                                </span>
                              )}
                            </div>
                            <ol className="depth-checklist">
                              {[1, 2, 3].map((d) => {
                                const allowed = targets(active).includes(d),
                                  done = accepted(live.records).some(
                                    (r) =>
                                      r.station === active.id && r.depth === d,
                                  );
                                return (
                                  <li
                                    key={d}
                                    className={
                                      done
                                        ? "complete"
                                        : allowed
                                          ? ""
                                          : "skipped"
                                    }
                                  >
                                    <span>
                                      {done ? (
                                        <Check size={15} />
                                      ) : allowed ? (
                                        d
                                      ) : (
                                        "—"
                                      )}
                                    </span>
                                    <strong>{d} {trEn("metre", d === 1 ? "metre" : "metres")}</strong>
                                    <small>
                                      {done
                                        ? trEn("Ölçüldü", "Measured")
                                        : allowed
                                          ? trEn("Bekliyor", "Pending")
                                          : trEn("Dibe çok yakın, atlandı", "Too close to the bottom")}
                                    </small>
                                  </li>
                                );
                              })}
                            </ol>
                            <div className="panel-foot">
                              <Anchor size={16} />
                              {live.mission.depth > 0
                                ? trEn("Sensör suda; istasyonlar arası hareket kilitli.", "Sensor in water; movement between stations is locked.")
                                : trEn("Sensör toplandı; istasyonlar arası hareket mümkün.", "Sensor retracted; movement between stations is available.")}
                              <p>
                                {trEn("Kablo uzunluğu bu prototipte ölçülmüyor; sensör derinliğiyle eşit varsayılmıyor. Dip güvenlik mesafesi: 0,4 m.", "Tether length is not measured in this prototype and is not assumed to equal sensor depth. Bottom clearance: 0.4 m.")}
                              </p>
                            </div>
                          </section>
                          <section className="panel">
                            <div className="panel-head">
                              <h2>{trEn("Bot ve görev", "Boat and mission")}</h2>
                              <span className="chip">AQUA-01</span>
                            </div>
                            <dl className="telemetry-list">
                              <div>
                                <dt>{trEn("Batarya · simüle", "Battery · simulated")}</dt>
                                <dd>{percent(94 - (live.records.length - 6))}</dd>
                              </div>
                              <div>
                                <dt>{trEn("Hız · simüle", "Speed · simulated")}</dt>
                                <dd>
                                  {live.running &&
                                  live.mission.phase === "transit"
                                    ? trEn("0,8", "0.8")
                                    : trEn("0,0", "0.0")}{" "}
                                  m/s
                                </dd>
                              </div>
                              <div>
                                <dt>{trEn("Bağlantı", "Connection")}</dt>
                                <dd>
                                  {live.scenario === "link"
                                    ? trEn("Kesildi", "Lost")
                                    : trEn("Demo bağlantısı", "Demo connection")}
                                </dd>
                              </div>
                              <div>
                                <dt>{trEn("Kabul edilen ölçüm", "Accepted measurements")}</dt>
                                <dd>
                                  {accepted(live.records).length}/{TOTAL}
                                </dd>
                              </div>
                            </dl>
                            <div className="progress-block">
                              <label htmlFor="coverage">
                                {trEn("Ölçüm kapsamı", "Measurement coverage")}{" "}
                                <strong>
                                  {percent(
                                    Math.round(
                                      (accepted(live.records).length / TOTAL) *
                                        100,
                                    ),
                                  )}
                                </strong>
                              </label>
                              <progress
                                id="coverage"
                                max={TOTAL}
                                value={accepted(live.records).length}
                              />
                              <p>
                                {live.mission.completed
                                  ? live.mission.aborted
                                    ? trEn("Görev erken bitirildi.", "Mission ended early.")
                                    : trEn("Sensör toplandı; görev tamamlandı.", "Sensor retracted; mission complete.")
                                  : trEn("Ölçümler bitse bile sensör toplanana kadar görev sürer.", "The mission continues until the sensor is retracted, even after measurements are complete.")}
                              </p>
                            </div>
                          </section>
                          <section className="panel">
                            <div className="panel-head">
                              <h2>{trEn("Görev olayları", "Mission events")}</h2>
                              {live.running && (
                                <span className="chip">{trEn("Akış açık", "Data flow active")}</span>
                              )}
                            </div>
                            <ol
                              className="event-log"
                              aria-label={trEn("Son görev olayları", "Recent mission events")}
                            >
                              {live.logs.slice(0, 6).map((l) => (
                                <li key={l.id}>
                                  <time>{l.time}</time>
                                  <span>{l.text()}</span>
                                </li>
                              ))}
                            </ol>
                          </section>
                        </>
                      ) : (
                        <>
                          <Profile
                            records={records}
                            param={param}
                            station={station}
                          />
                          <section className="panel model-panel">
                            <div className="panel-head">
                              <h2>{trEn("Modeli nasıl okumalı?", "How to read the model")}</h2>
                            </div>
                            <div className="model-body">
                              <span className="chip">IDW · p = 2</span>
                              <p>
                                {trEn("Geçerli ölçümler arasında ters mesafe ağırlıklı tahmin. Kıyı ve dip dışında alan üretilmez.", "Inverse-distance-weighted estimates between valid measurements. No field is generated beyond the shoreline or bottom.")}
                              </p>
                              <div className="validation-number">
                                <span>{trEn("Tipik tahmin hatası · RMSE", "Typical estimate error · RMSE")}</span>
                                <strong>
                                  {rmse === null
                                    ? "—"
                                    : decimal(rmse, p.digits + 1)}{" "}
                                  <small>{p.unit}</small>
                                </strong>
                              </div>
                              <p className="caption">
                                {trEn("Her örnek sırayla gizlenip diğerlerinden tahmin edilir. Bu görev içi sentetik doğrulamadır; saha başarımı kanıtı değildir.", "Each sample is withheld in turn and predicted from the others. This is within-mission synthetic validation, not evidence of field performance.")}
                              </p>
                              {mode === "support" && (
                                <div className="notice warning">
                                  <p>
                                    {trEn("Gri katman, en yakın örneğe ölçekli uzaklıktır. GP belirsizliği, standart sapma veya hata olasılığı değildir.", "The grey layer shows scaled distance to the nearest sample, not GP uncertainty, standard deviation or error probability.")}
                                  </p>
                                </div>
                              )}
                              {mode === "delta" && (
                                <p className="caption">
                                  {trEn("Sıfır merkezli mavi/kırmızı skala, aynı konum ve derinlikteki iki IDW tahmininin farkıdır.", "The zero-centred blue/red scale shows the difference between two IDW estimates at the same position and depth.")}
                                </p>
                              )}
                            </div>
                          </section>
                        </>
                      )}
                    </aside>
                    {page === "live" && (
                      <Profile
                        records={records}
                        param={param}
                        station={station}
                      />
                    )}
                  </div>
                  {page !== "live" && (
                    <div className="secondary-grid">
                      <section className="panel">
                        <div className="panel-head">
                          <h2>{trEn("Sonraki örnekleme için adaylar", "Candidates for the next sampling mission")}</h2>
                        </div>
                        <div className="recommendation-list">
                          {recs.length ? (
                            recs.map((r, i) => (
                              <div key={i}>
                                <span>{i + 1}</span>
                                <div>
                                  <strong>
                                    {trEn("doğu", "east")} {r.x} m · {trEn("kuzey", "north")} {r.z} m · {trEn("derinlik", "depth")} {r.depth} m
                                  </strong>
                                  <small>
                                    {trEn("En yakın örneğe ölçekli mesafe:", "Scaled distance to nearest sample:")}{" "}
                                    {decimal(r.distance, 1)} m
                                  </small>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p>{trEn("Öneri için en az üç geçerli ölçüm gerekli.", "At least three valid measurements are needed for recommendations.")}</p>
                          )}
                        </div>
                        <div className="panel-foot">
                          {trEn("Öneriler, seyrek örneklenen alanları işaretler. Rota, enerji veya engel optimizasyonu değildir; otomatik görev komutu oluşturmaz.", "Recommendations identify sparsely sampled regions. They do not optimise routes, energy or obstacles and do not issue automatic mission commands.")}
                        </div>
                      </section>
                      <section className="panel">
                        <div className="panel-head">
                          <h2>{trEn("Kalite ve kapsam", "Quality and coverage")}</h2>
                        </div>
                        <div className="model-body">
                          <div className="notice info">
                            <CheckCircle2 size={20} />
                            <div>
                              <strong>
                                {ok.length} {trEn("geçerli /", "valid /")} {bad.length} {trEn("kararsız", "unstable")}
                              </strong>
                              <p>
                                {trEn("Tahmin hesabı geçerli ölçümleri kullanır; bütün kayıtlar tabloda durur.", "Estimates use the valid measurements; every record stays in the table.")}
                              </p>
                            </div>
                          </div>
                          {low.length ? (
                            <div className="notice warning">
                              <AlertTriangle size={20} />
                              <div>
                                <strong>
                                  {low.length} {trEn("ölçüm DO dikkat eşiğinin altında", `measurement${low.length > 1 ? "s" : ""} below the DO attention threshold`)}
                                </strong>
                                <p>
                                  {trEn("Demo eşiği", "Demo threshold")} {decimal(threshold)} {trEn("mg/L. Ham kaydı inceleyin; otomatik çevresel tanı yapılmaz.", "mg/L. Inspect the raw record; no automatic environmental diagnosis is made.")}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <p>
                              {ok.length
                                ? trEn("Demo oksijen eşiğinin altında ölçüm yok.", "No measurement is below the demo oxygen threshold.")
                                : trEn("Henüz değerlendirme için geçerli veri yok.", "No valid data is available for assessment yet.")}
                            </p>
                          )}
                          <p className="caption">
                            {trEn("Kalibrasyonu ve ham ölçümleri görmek için aşağıdaki tablodan bir kayıt açın.", "To see calibration and raw samples, open a record from the table below.")}
                          </p>
                        </div>
                      </section>
                    </div>
                  )}
                  {page === "live" ? (
                    <div className="records-link-row">
                      <p>
                        <strong>{live.records.length} {trEn("kayıt", "records")}</strong> {trEn("yerel tarayıcıda korunuyor. Ölçüm ayrıntılarını ve kalite bilgilerini açabilirsiniz.", "are preserved in this browser. Open measurement details and quality information from the records table.")}
                      </p>
                      <button className="btn" onClick={() => navigate("data")}>
                        {trEn("Ölçüm kayıtlarını aç", "Open measurement records")} <ArrowRight size={17} />
                      </button>
                    </div>
                  ) : (
                    <RecordsTable
                      records={records}
                      filters={filters}
                      setFilters={setFilters}
                      onSelect={selectRecord}
                      selectedId={selectedRecord?.id}
                      notify={setToast}
                      missionName={isHistory ? archive : "M012"}
                    />
                  )}
                </>
              )}
            </>
          )}
          <footer>
            <span>{trEn("AquaTwin · METU NCC · bot ve vinç prototipi", "AquaTwin · METU NCC · boat and winch prototype")}</span>
            <span>{trEn("Sentetik veri · yerel kayıt · donanım bağlantısı yok", "Synthetic data · local storage · no hardware connection")}</span>
          </footer>
        </main>
      </Shell>
      <div className="sr-only" role="status" aria-live="polite">
        {toast}
      </div>
      {toast && (
        <div className="toast">
          <CheckCircle2 size={18} />
          {toast}
          <button
            className="icon-btn"
            aria-label={trEn("Bildirimi kapat", "Dismiss notification")}
            onClick={() => setToast("")}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {detail && (
        <RecordDetail record={detail} onClose={() => setDetail(null)} />
      )}
      {confirmation && (
        <Dialog
          title={
            confirmation === "reset"
              ? trEn("Demo kayıtları sıfırlansın mı?", "Reset demo records?")
              : trEn("Demo erken bitirilsin mi?", "End the demo early?")
          }
          onClose={() => setConfirmation(null)}
        >
          <div className="confirm-body">
            <p>
              {confirmation === "reset"
                ? (isEnglish() ? `The ${live.records.length} records in this browser will be deleted and the demo will start again from its six initial records. Download them first if you want to keep them.` : `Bu tarayıcıdaki ${live.records.length} kayıt silinecek ve demo 6 başlangıç kaydıyla yeniden hazırlanacak. Saklamak istiyorsanız önce kayıtları indirin.`)
                : trEn("Yeni ölçüm alınmaz; sensör toplanır ve demo biter. Alınan kayıtlar korunur.", "No more measurements are taken; the sensor is retracted and the demo ends. Existing records are kept.")}
            </p>
            <p className="caption">
              {trEn("Bu işlem fiziksel botu veya vinci kontrol etmez.", "This action does not control a physical boat or winch.")}
            </p>
          </div>
          <div className="dialog-actions">
            {confirmation === "reset" && (
              <button
                className="btn"
                onClick={() => {
                  downloadRecords(live.records, trEn("M012-sifirlama-oncesi", "M012-before-reset"));
                  setToast(trEn("Mevcut kayıtların CSV kopyası indirildi.", "A CSV copy of the current records was downloaded."));
                }}
              >
                <Download size={17} />
                {trEn("Önce kayıtları indir", "Download records first")}
              </button>
            )}
            <button className="btn" onClick={() => setConfirmation(null)}>
              {confirmation === "reset"
                ? trEn("Vazgeç", "Cancel")
                : trEn("Demoya dön", "Back to the demo")}
            </button>
            <button
              className="btn danger"
              onClick={() => {
                if (confirmation === "reset") reset();
                else {
                  live.abort();
                  setConfirmation(null);
                }
              }}
            >
              {confirmation === "reset" ? trEn("Sıfırla", "Reset") : trEn("Demoyu bitir", "End demo")}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
