import { trEn, isEnglish, decimal } from "./language.js";
import React, { lazy, Suspense, useMemo, useState } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  ClipboardList,
  Database,
  Rotate3d,
} from "lucide-react";
import {
  PARAMS,
  dataColor,
  initialMission,
  legendStops,
} from "./model.js";
import { formatReading, parameterSummary, sceneRecords } from "./api.js";
import { ColorScale, Metric, PageIntro } from "./components.jsx";
const Twin = lazy(() => import("./Twin.jsx"));

const SHORTCUTS = () => [
  [
    "4d",
    Rotate3d,
    trEn("4D görünümü aç", "Open the 4D view"),
    trEn("Su kalitesini 3 boyutta ve aydan aya izleyin.", "Follow water quality in 3D, month by month."),
  ],
  [
    "records",
    Database,
    trEn("Ölçümlere bak", "Browse measurements"),
    trEn("Kayıtları arayın, süzün, ayrıntısını açın veya indirin.", "Search, filter, inspect or download the records."),
  ],
  [
    "analysis",
    ChartNoAxesCombined,
    trEn("Bir noktayı tahmin et", "Estimate a point"),
    trEn("Ölçüm alınmamış bir noktanın değerini hesaplayın.", "Calculate the value at a point without a measurement."),
  ],
  [
    "plan",
    ClipboardList,
    trEn("Görev planla", "Plan a mission"),
    trEn("İstasyonları ve hedef derinlikleri belirleyin.", "Set stations and target depths."),
  ],
];

const day = (value) =>
  new Date(value).toLocaleDateString(trEn("tr-TR", "en-GB"), {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function QualitySummary({ records, param, onParam }) {
  return (
    <section className="panel" aria-label={trEn("Su kalitesi özeti", "Water quality summary")}>
      <div className="panel-head">
        <div>
          <h2>{trEn("Su kalitesi özeti", "Water quality summary")}</h2>
          <p>{trEn("Geçerli ölçümlerin ortalaması ve aralığı", "Mean and range of the valid measurements")}</p>
        </div>
      </div>
      <ul className="quality-list">
        {Object.entries(PARAMS).map(([key, p]) => {
          const summary = parameterSummary(records, key);
          const place = (value) =>
            `${Math.max(0, Math.min(100, ((value - p.min) / (p.max - p.min)) * 100))}%`;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={param === key}
                disabled={!summary}
                onClick={() => onParam(key)}
              >
                <span>{p.label}</span>
                <strong>
                  {summary
                    ? formatReading(summary.mean, p.digits, p.unit)
                    : trEn("Ölçüm yok", "No data")}
                </strong>
                {summary && (
                  <>
                    <span
                      className="quality-track"
                      aria-hidden="true"
                      style={{
                        background: `linear-gradient(to right, ${legendStops(key).join(",")})`,
                      }}
                    >
                      <i
                        style={{
                          left: place(summary.mean),
                          background: dataColor(summary.mean, key),
                        }}
                      />
                    </span>
                    <small>
                      {trEn("en düşük", "lowest")} {formatReading(summary.min, p.digits)} ·{" "}
                      {trEn("en yüksek", "highest")} {formatReading(summary.max, p.digits)}
                    </small>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PondScene({ records, param, onParam, selected, onSelect, theme }) {
  const [view, setView] = useState("3d");
  const [cameraCommand, setCameraCommand] = useState(null);
  const positioned = useMemo(
    () => sceneRecords(records, param),
    [records, param],
  );
  const palette = PARAMS[param];
  return (
    <section className="panel api-scene" aria-label={trEn("Gölet üzerinde ölçümler", "Measurements on the pond")}>
      <div className="panel-head">
        <div>
          <h2>{trEn("Gölet üzerinde ölçümler", "Measurements on the pond")}</h2>
          <p>{trEn("Ayrıntısını açmak için bir ölçüm noktasına tıklayın.", "Click a measurement point to open its details.")}</p>
        </div>
        <div className="segmented" role="group" aria-label={trEn("Gölet görünümü", "Pond view")}>
          <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>
            3D
          </button>
          <button type="button" aria-pressed={view === "2d"} onClick={() => setView("2d")}>
            {trEn("Üstten", "Top")}
          </button>
        </div>
      </div>
      <div className="scene-toolbar">
        <label>
          {trEn("3D parametresi", "3D parameter")}
          <select value={param} onChange={(e) => onParam(e.target.value)}>
            {Object.entries(PARAMS).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {[
          ["in", trEn("Yakınlaştır", "Zoom in")],
          ["out", trEn("Uzaklaştır", "Zoom out")],
          ["reset", trEn("Kamerayı sıfırla", "Reset camera")],
        ].map(([action, label]) => (
          <button
            type="button"
            className="btn"
            key={action}
            onClick={() => setCameraCommand({ action, id: Date.now() })}
          >
            {label}
          </button>
        ))}
      </div>
      <Suspense
        fallback={
          <p className="scene-shell" role="status">
            {trEn("3D sahne yükleniyor…", "Loading 3D scene…")}
          </p>
        }
      >
        <Twin
          mission={initialMission()}
          records={positioned}
          baseline={[]}
          param={param}
          depth={selected?.depth ?? 1}
          selectedStation={
            positioned.some((r) => r.station === selected?.station)
              ? selected.station
              : positioned[0]?.station
          }
          selectedRecord={selected}
          onSelectStation={() => {}}
          onSelectRecord={onSelect}
          view={view}
          mode="value"
          layer="points"
          theme={theme}
          reducedMotion={true}
          cameraCommand={cameraCommand}
          monitoringOnly={true}
        />
      </Suspense>
      <div className="scene-legend">
        <ColorScale
          title={palette.label}
          unit={palette.unit}
          min={palette.min}
          max={palette.max}
          colors={legendStops(param)}
        />
        <p className="caption">
          {positioned.length} / {records.length} {trEn("kayıt bu parametreyle sahneye yerleştirilebilir. Geçerli olmayan kayıtlar kırmızıdır. Dip şekli temsilîdir; bot, vinç ve rota burada gösterilmez.", "records can be plotted for this parameter. Records that are not valid are red. The bed is illustrative; the boat, winch and route are not shown here.")}
        </p>
      </div>
    </section>
  );
}

export default function MissionOverview({
  records,
  loading,
  active,
  param,
  onParam,
  selected,
  onSelect,
  onNavigate,
  theme,
}) {
  const stations = new Set(records.map((r) => r.station));
  const depths = records.map((r) => r.depth);
  const latest = records.at(-1);
  const valid = records.filter((r) => r.quality === "ok").length;
  const schematic = records.some(
    (r) => r.packet.position?.reference_id === "demo-pond-v1",
  );
  return (
    <>
      <PageIntro
        title={trEn("Genel bakış", "Overview")}
        text={trEn("Seçili görevde neler ölçüldüğünü görün, sonra istediğiniz ayrıntıya geçin.", "See what the selected mission measured, then open the detail you need.")}
      />
      <section className="shortcuts" aria-label={trEn("Ne yapmak istiyorsunuz?", "What would you like to do?")}>
        {SHORTCUTS().map(([page, Icon, label, text]) => (
          <button
            type="button"
            key={page}
            className="panel"
            onClick={() => onNavigate(page)}
          >
            <Icon size={24} />
            <strong>
              {label} <ArrowRight size={16} />
            </strong>
            <span>{text}</span>
          </button>
        ))}
      </section>
      {!loading && !records.length && (
        <p className="notice info">
          {trEn("Bu göreve henüz ölçüm gönderilmedi. Üstten başka bir görev seçebilirsiniz.", "No measurements have been sent to this mission yet. You can choose another mission above.")}
        </p>
      )}
      {records.length > 0 && (
        <>
          <div className="metrics-row">
            <Metric
              label={trEn("Ölçüm", "Measurements")}
              value={records.length}
              text={isEnglish() ? `${valid} valid` : `${valid} geçerli`}
              warning={valid < records.length}
            />
            <Metric
              label={trEn("İstasyon", "Stations")}
              value={stations.size}
              text={[...stations].slice(0, 6).join(", ") + (stations.size > 6 ? "…" : "")}
            />
            <Metric
              label={trEn("Derinlik", "Depth")}
              value={[...new Set([Math.min(...depths), Math.max(...depths)])].map((depth) => decimal(depth)).join("–")}
              unit="m"
              text={trEn("Ölçülen en sığ ve en derin nokta", "Shallowest and deepest measured point")}
            />
            <Metric
              label={trEn("Son ölçüm", "Latest measurement")}
              value={day(latest.time)}
              text={`${latest.time.slice(11, 16)} UTC · ${latest.station}`}
            />
          </div>
          <div className="overview-grid">
            {schematic ? (
              active && (
                <PondScene
                  records={records}
                  param={param}
                  onParam={onParam}
                  selected={selected}
                  onSelect={onSelect}
                  theme={theme}
                />
              )
            ) : (
              <section className="panel scene-invite">
                <Rotate3d size={44} />
                <h2>{trEn("Bu görevi 4D görünümde inceleyin", "Explore this mission in the 4D view")}</h2>
                <p>
                  {trEn("Ölçümler kendi koordinat sistemini kullanıyor; şematik gölet çizimine yerleştirilemez. 4D görünüm aynı ölçümleri üç boyutta ve zamana göre gösterir.", "These measurements use their own coordinate system, so they cannot be placed on the schematic pond. The 4D view shows the same measurements in three dimensions and over time.")}
                </p>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => onNavigate("4d")}
                >
                  {trEn("4D görünüme geç", "Go to the 4D view")}
                </button>
              </section>
            )}
            <QualitySummary records={records} param={param} onParam={onParam} />
          </div>
        </>
      )}
    </>
  );
}
