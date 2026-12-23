import { trEn, isEnglish, decimal } from "./language.js";
import React, { useEffect, useRef, useState } from "react";
import { MousePointerClick } from "lucide-react";
import { planningRequest } from "./planning.js";
import { PARAMS, dataColor, legendStops } from "./model.js";
import { analysisDefaults, displayMissionName, formatReading, localTime } from "./api.js";
import { ColorScale, Fold, PageIntro, revealInvalid } from "./components.jsx";

const SETTINGS = {
  start: "",
  end: "",
  depthScale: "1",
  radius: "20",
  power: "2",
  comparison: "",
};
const KINDS = {
  get measured() { return trEn("Bu noktada ölçüm var; gösterilen değer ölçümün kendisidir.", "There is a measurement at this point; the value shown is the measurement itself."); },
  get interpolated() { return trEn("Çevredeki ölçümlerden hesaplanan tahmin.", "Estimated from the surrounding measurements."); },
  get insufficient_support() { return trEn("Yakında yalnız bir ölçüm noktası var; tahmin için en az iki nokta gerekir.", "Only one measured point is nearby; an estimate needs at least two."); },
  get no_support() { return trEn("Bu noktanın yakınında ölçüm yok. Haritada renkli bir yere tıklayın.", "No measurement is near this point. Click a coloured area on the map."); },
};
const number = (value, digits = 3) =>
  Number.isFinite(value)
    ? value.toLocaleString(trEn("tr-TR", "en-GB"), { maximumFractionDigits: digits })
    : "—";

export default function AnalysisPanel({
  mission,
  missions,
  records = [],
  ready = true,
  active = true,
  parameter,
  onParameter,
}) {
  const [draft, setDraft] = useState({});
  const form = { ...SETTINGS, ...analysisDefaults(records), ...draft, parameter };
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState(0); // Measurements of this mission when the result was calculated.
  const requestRef = useRef(null),
    automatic = useRef("");
  useEffect(() => () => requestRef.current?.abort(), []);
  const update = (key, value) => setDraft((old) => ({ ...old, [key]: value }));
  const positioned = records.some((r) => r.reference_id && Number.isFinite(r.x));
  async function calculate(changes = {}) {
    const next = { ...form, ...changes },
      measured = records.length;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError("");
    try {
      const xmin = Number(next.xmin),
        xmax = Number(next.xmax),
        ymin = Number(next.ymin),
        ymax = Number(next.ymax);
      if (!(xmin < xmax && ymin < ymax))
        throw new Error(trEn("Izgara alt sınırları üst sınırlardan küçük olmalı.", "Grid lower bounds must be smaller than upper bounds."));
      const points = [
        {
          x_m: Number(next.x),
          north_m: Number(next.north),
          depth_m: Number(next.depth),
        },
      ];
      for (let y = 0; y < 11; y++)
        for (let x = 0; x < 11; x++)
          points.push({
            x_m: xmin + ((xmax - xmin) * x) / 10,
            north_m: ymin + ((ymax - ymin) * y) / 10,
            depth_m: Number(next.depth),
          });
      const body = {
        mission_id: mission.id,
        parameter: next.parameter,
        reference_id: next.reference,
        start: next.start ? new Date(next.start).toISOString() : null,
        end: next.end ? new Date(next.end).toISOString() : null,
        depth_scale: Number(next.depthScale),
        power: Number(next.power),
        radius_m: Number(next.radius),
        points,
      };
      const [current, comparison] = await Promise.all([
        planningRequest("/analysis", {
          method: "POST",
          body,
          signal: controller.signal,
        }),
        next.comparison
          ? planningRequest("/analysis", {
              method: "POST",
              body: { ...body, mission_id: next.comparison },
              signal: controller.signal,
            })
          : Promise.resolve(null),
      ]);
      if (!controller.signal.aborted) {
        setResult({
          current,
          comparison,
          bounds: { xmin, xmax, ymin, ymax },
          comparisonName: missions.find((m) => m.id === next.comparison)?.name,
        });
        setKnown(measured);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setResult(null);
        setError(e.message);
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  // The first map is ready when the page opens; a new parameter updates it.
  useEffect(() => {
    if (!ready || !active || !positioned || automatic.current === parameter) return;
    automatic.current = parameter;
    calculate();
  }, [ready, active, positioned, parameter]);
  function pick(x, north) {
    const point = { x: String(x), north: String(north) };
    setDraft((old) => ({ ...old, ...point }));
    calculate(point);
  }
  const field = ([key, label, min]) => (
    <label key={key}>
      {label}
      <input
        required
        type="number"
        step="any"
        min={min}
        value={form[key]}
        onChange={(e) => update(key, e.target.value)}
      />
    </label>
  );
  const current = result?.current;
  const point = current?.predictions[0];
  const baseline = result?.comparison?.predictions[0];
  const palette = current && PARAMS[current.settings.parameter];
  return (
    <section className="analysis-panel" aria-label={trEn("API ölçüm analizi", "API measurement analysis")}>
      <PageIntro
        title={trEn("Analiz", "Analysis")}
        text={trEn("Ölçüm alınmamış bir noktanın değerini, seçili görevin ölçümlerinden tahmin edin.", "Estimate the value at a point without a measurement, using the selected mission.")}
      />
      {ready && !positioned && (
        <p className="notice info">
          {trEn("Bu görevde yerel metre koordinatlı ölçüm yok; bu sayfa tahmin yapamaz. GPS konumlu ölçümler için 4D görünümü kullanın.", "This mission has no measurements in local metre coordinates, so this page cannot estimate values. Use the 4D view for GPS positions.")}
        </p>
      )}
      <div className="analysis-layout">
        <form
          className="panel analysis-form"
          onInvalidCapture={revealInvalid}
          onSubmit={(event) => {
            event.preventDefault();
            calculate();
          }}
        >
          <h2>{trEn("Neyi, nerede?", "What and where?")}</h2>
          <div className="analysis-fields">
            <label className="wide">
              {trEn("Analiz parametresi", "Analysis parameter")}
              <select value={parameter} onChange={(e) => onParameter(e.target.value)}>
                {Object.entries(PARAMS).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {field(["x", trEn("Doğu · X (m)", "East · X (m)")])}
            {field(["north", trEn("Kuzey (m)", "North (m)")])}
            {field(["depth", trEn("Derinlik (m)", "Depth (m)"), 0])}
            <label className="wide">
              {trEn("Karşılaştırılacak görev", "Comparison mission")}
              <select
                value={form.comparison}
                onChange={(e) => update("comparison", e.target.value)}
              >
                <option value="">{trEn("Karşılaştırma yok", "No comparison")}</option>
                {missions
                  .filter(
                    (m) => m.id !== mission.id && m.source === mission.source,
                  )
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {displayMissionName(m.name)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <details>
            <summary>{trEn("Gelişmiş ayarlar", "Advanced settings")}</summary>
            <div className="analysis-fields">
              <label className="wide">
                {trEn("Analiz koordinat referansı", "Analysis coordinate reference")}
                <input
                  required
                  maxLength={120}
                  value={form.reference}
                  onChange={(e) => update("reference", e.target.value)}
                />
              </label>
              <label className="wide">
                {trEn("Başlangıç zamanı (yerel, boş=tüm görev)", "Start time (local; blank = entire mission)")}
                <input
                  type="datetime-local"
                  value={form.start}
                  onChange={(e) => update("start", e.target.value)}
                />
              </label>
              <label className="wide">
                {trEn("Bitiş zamanı (yerel, boş=tüm görev)", "End time (local; blank = entire mission)")}
                <input
                  type="datetime-local"
                  value={form.end}
                  onChange={(e) => update("end", e.target.value)}
                />
              </label>
              {[
                ["radius", trEn("Destek yarıçapı (m)", "Support radius (m)"), 0.001],
                ["depthScale", trEn("Derinlik mesafe çarpanı", "Depth distance scale"), 0.001],
                ["power", trEn("IDW kuvveti", "IDW power"), 1],
                ["xmin", trEn("Harita doğu alt sınırı (m)", "Map east lower bound (m)")],
                ["xmax", trEn("Harita doğu üst sınırı (m)", "Map east upper bound (m)")],
                ["ymin", trEn("Harita kuzey alt sınırı (m)", "Map north lower bound (m)")],
                ["ymax", trEn("Harita kuzey üst sınırı (m)", "Map north upper bound (m)")],
              ].map(field)}
            </div>
          </details>
          <button className="btn primary" type="submit" disabled={busy || !ready}>
            {busy ? trEn("Hesaplanıyor…", "Calculating…") : trEn("Hesapla", "Calculate")}
          </button>
        </form>
        <div className="panel analysis-result" aria-busy={busy}>
          {error && (
            <p role="alert" className="notice warning">
              {error}
            </p>
          )}
          {!current && !error && (
            <p className="empty-state" role="status">
              {busy || !ready
                ? trEn("Harita hazırlanıyor…", "Preparing the map…")
                : trEn("Bir nokta girip Hesapla’ya basın.", "Enter a point and press Calculate.")}
            </p>
          )}
          {current && (
            <>
              <div className="analysis-answer" role="status">
                <span className="chip">
                  {current.source === "simulated"
                    ? trEn("SENTETİK VERİ ANALİZİ", "SYNTHETIC DATA ANALYSIS")
                    : trEn("Cihaz kayıtlarının analizi", "Device record analysis")}
                </span>
                <p>
                  {palette.label} ·{" "}
                  {isEnglish()
                    ? `east ${number(point.x_m)} m, north ${number(point.north_m)} m, depth ${number(point.depth_m)} m`
                    : `doğu ${number(point.x_m)} m, kuzey ${number(point.north_m)} m, derinlik ${number(point.depth_m)} m`}
                </p>
                <strong>
                  {point.value === null
                    ? trEn("Tahmin yapılamıyor", "No estimate possible")
                    : formatReading(point.value, palette.digits, palette.unit)}
                </strong>
                <p>
                  {current.observations.length
                    ? KINDS[point.kind] || point.kind
                    : trEn("Bu görevde seçilen parametre için kullanılabilir ölçüm yok.", "This mission has no usable measurement of the selected parameter.")}
                </p>
                {baseline && (
                  <p>
                    {displayMissionName(result.comparisonName)}:{" "}
                    <b>
                      {baseline.value === null
                        ? trEn("tahmin yok", "no estimate")
                        : formatReading(baseline.value, palette.digits, palette.unit)}
                    </b>{" "}
                    · {trEn("fark (seçili − karşılaştırma):", "difference (selected − comparison):")}{" "}
                    <b>
                      {point.value !== null && baseline.value !== null
                        ? `${number(point.value - baseline.value)} ${palette.unit}`
                        : trEn("hesaplanamadı", "not calculated")}
                    </b>
                  </p>
                )}
              </div>
              {!busy && records.length > known && (
                <p className="warning-text" role="status">
                  {trEn("Bu hesaptan sonra yeni ölçüm geldi. Görmek için Hesapla’ya basın.", "New measurements arrived after this calculation. Press Calculate to include them.")}
                </p>
              )}
              <FieldPlot data={current} bounds={result.bounds} onPick={pick} />
            </>
          )}
        </div>
      </div>
      <div className="fold-list">
        {current && (
          <>
            <Fold
              title={trEn("Derinliğe göre ölçümler", "Measurements by depth")}
              hint={trEn("istasyon bazında", "station by station")}
            >
              <MeasuredProfile data={current} />
            </Fold>
            <Fold
              title={trEn("Hesapta kullanılan ölçümler", "Measurements used")}
              hint={isEnglish() ? `${current.observations.length} records` : `${current.observations.length} kayıt`}
            >
              <div className="analysis-table">
                <table>
                  <thead>
                    <tr>
                      <th>{trEn("İstasyon", "Station")}</th>
                      <th>{trEn("Hedef / gerçek m", "Target / actual m")}</th>
                      <th>{trEn("Ölçülen değer", "Measured value")}</th>
                      <th>{trEn("Zaman · TRT", "Time · TRT")}</th>
                      <th>{trEn("Kalite kaynağı / kalibrasyon", "Quality source / calibration")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.observations.map((o) => (
                      <tr key={o.id}>
                        <td>{o.station_id}</td>
                        <td>
                          {decimal(o.target_depth_m)} / {decimal(o.depth_m)}
                        </td>
                        <td>
                          {decimal(o.value)} {palette.unit}
                        </td>
                        <td>{localTime(o.measured_at)}</td>
                        <td>
                          {o.quality_source === "review"
                            ? trEn("Sonraki değerlendirme", "Later review")
                            : trEn("İlk beyan", "Original declaration")}{" "}
                          / {o.calibration_id || trEn("Bağlanmadı", "Not linked")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Fold>
          </>
        )}
        <Fold
          title={trEn("Nasıl hesaplanır, sınırları neler?", "How is it calculated, and what are the limits?")}
          hint={
            current && current.validation.rmse !== null
              ? `${trEn("tipik hata", "typical error")} ${number(current.validation.rmse)} ${palette.unit}`
              : undefined
          }
        >
          {current && (
            <p>
              {current.observations.length} {trEn("gözlem ·", "observations ·")} {current.algorithm} · {point.kind} ·{" "}
              {point.neighbors} {trEn("destek noktası", "support points")}.{" "}
              {trEn("İstasyon bazında dışarıda bırakma:", "Leave-one-station-out:")}{" "}
              {current.validation.evaluated}/{current.validation.total}{" "}
              {trEn("gözlem değerlendirildi · RMSE", "observations evaluated · RMSE")}{" "}
              {current.validation.rmse === null
                ? trEn("hesaplanamadı", "not calculated")
                : `${number(current.validation.rmse)} ${palette.unit}`}
              {trEn(". Bu sonuç saha doğrulaması değildir.", ". This result is not field validation.")}
            </p>
          )}
          <ul>
            <li>{trEn("Yakın ölçümler uzaktakilerden daha çok etkiler (IDW). Destek yarıçapının içinde yeterli ölçüm yoksa hücre boş kalır.", "Nearby measurements count more than distant ones (IDW). A cell stays empty when there are too few measurements within the support radius.")}</li>
            <li>{trEn("Yalnız seçilen görevin kayıtları kullanılır; karşılaştırılan görevin verisi karıştırılmaz.", "Only the selected mission is used; data of the comparison mission is kept separate.")}</li>
            <li>{trEn("Son parametre değerlendirmesi, yoksa ilk kalite beyanı geçerli olmalıdır. Son deneme geçersizse eski geçerli kayda dönülmez.", "The latest parameter assessment, or the original quality declaration if absent, must be valid. An invalid latest attempt never falls back to an older valid record.")}</li>
            <li>{trEn("İstatistiksel belirsizlik hesaplanmaz. Yarıçap ve derinlik çarpanı kullanıcı tercihidir; saha doğrulanmış model değildir.", "Statistical uncertainty is not calculated here. The radius and depth scale are user choices, not a field-validated model.")}</li>
            <li>{trEn("GPS dönüşümü yoktur; referanslı yerel metre koordinatları gerekir. Harita gerçek kıyı veya dip haritası değildir.", "There is no GPS transform; referenced local metre coordinates are required. The map is not a surveyed shoreline or bottom map.")}</li>
          </ul>
          {current && (
            <details>
              <summary>
                {trEn("Son hesaplamanın ayarları, gözlemleri ve destek maskesi", "Latest calculation settings, observations and support mask")}
              </summary>
              <pre className="api-json">{JSON.stringify(result, null, 2)}</pre>
            </details>
          )}
        </Fold>
      </div>
    </section>
  );
}

function FieldPlot({ data, bounds, onPick }) {
  const p = data.settings.parameter,
    palette = PARAMS[p],
    query = data.predictions[0];
  const width = bounds.xmax - bounds.xmin,
    height = bounds.ymax - bounds.ymin;
  const x = (v) => 45 + ((v - bounds.xmin) / width) * 440;
  const y = (v) => 290 - ((v - bounds.ymin) / height) * 270;
  const within = (o) =>
    o.x_m >= bounds.xmin &&
    o.x_m <= bounds.xmax &&
    o.north_m >= bounds.ymin &&
    o.north_m <= bounds.ymax;
  const measured = data.observations.filter(
    (o) => Math.abs(o.depth_m - query.depth_m) < 1e-6 && within(o),
  );
  function pick(event) {
    const svg = event.currentTarget;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      svg.getScreenCTM().inverse(),
    );
    const point = {
      x_m: Number((bounds.xmin + ((at.x - 45) / 440) * width).toFixed(1)),
      north_m: Number((bounds.ymin + ((290 - at.y) / 270) * height).toFixed(1)),
    };
    if (within(point)) onPick(point.x_m, point.north_m);
  }
  return (
    <figure className="analysis-field">
      <p className="analysis-hint">
        <MousePointerClick size={17} />
        {trEn("Başka bir noktayı hesaplamak için haritaya tıklayın.", "Click the map to calculate another point.")}
      </p>
      <svg
        viewBox="0 0 500 330"
        preserveAspectRatio="xMinYMid"
        role="img"
        aria-label={trEn("IDW tahmin ızgarası ve seçilen derinlikteki ölçüm noktaları", "IDW prediction grid and measurement points at the selected depth")}
        onClick={pick}
      >
        <rect x="45" y="20" width="440" height="270" fill="var(--surface-alt)" stroke="var(--line)" />
        {data.predictions.slice(1).map((v, i) => {
          if (v.value === null) return null;
          const left = Math.max(45, x(v.x_m) - 22),
            top = Math.max(20, y(v.north_m) - 13.5);
          return (
            <rect
              key={i}
              x={left}
              y={top}
              width={Math.min(485, x(v.x_m) + 22) - left}
              height={Math.min(290, y(v.north_m) + 13.5) - top}
              fill={dataColor(v.value, p)}
              shapeRendering="crispEdges"
            >
              <title>
                {trEn("Tahmin", "Estimate")} {number(v.value, palette.digits)} {palette.unit} · {trEn("doğu", "east")} {number(v.x_m)} m · {trEn("kuzey", "north")} {number(v.north_m)} m
              </title>
            </rect>
          );
        })}
        {measured.map((o) => (
          <circle
            key={o.id}
            className="analysis-sample"
            cx={x(o.x_m)}
            cy={y(o.north_m)}
            r="6"
            fill={dataColor(o.value, p)}
          >
            <title>
              {trEn("Ölçüm", "Measurement")} {o.station_id}: {decimal(o.value)} {palette.unit}
            </title>
          </circle>
        ))}
        {within(query) && (
          <g className="analysis-target" transform={`translate(${x(query.x_m)} ${y(query.north_m)})`}>
            <circle r="11" />
            <path d="M-17 0H-7M7 0H17M0-17V-7M0 7V17" />
          </g>
        )}
        <g fill="var(--text)" fontSize="11">
          <text x="45" y="306">{number(bounds.xmin)}</text>
          <text x="485" y="306" textAnchor="end">{number(bounds.xmax)}</text>
          <text x="265" y="322" textAnchor="middle">{trEn("Doğu (m)", "East (m)")}</text>
          <text x="40" y="290" textAnchor="end">{number(bounds.ymin)}</text>
          <text x="40" y="29" textAnchor="end">{number(bounds.ymax)}</text>
          <text transform="translate(16 155) rotate(-90)" textAnchor="middle">{trEn("Kuzey (m)", "North (m)")}</text>
        </g>
      </svg>
      <ColorScale
        title={palette.label}
        unit={palette.unit}
        min={palette.min}
        max={palette.max}
        colors={legendStops(p)}
      />
      <figcaption>
        {trEn("⊕ seçilen nokta · ● ölçüm (tam bu derinlikte) · renkli alan: tahmin · boş alan: yakında ölçüm yok.", "⊕ selected point · ● measurement (exactly at this depth) · coloured area: estimate · empty area: no measurement nearby.")}
      </figcaption>
    </figure>
  );
}

function MeasuredProfile({ data }) {
  const stations = [...new Set(data.observations.map((o) => o.station_id))];
  const [chosen, setChosen] = useState("");
  const station = stations.includes(chosen) ? chosen : stations[0];
  const observations = data.observations
    .filter((o) => o.station_id === station)
    .sort((a, b) => a.depth_m - b.depth_m);
  if (!observations.length) return <p>{trEn("Profil için geçerli gözlem yok.", "No valid observations for a profile.")}</p>;
  const palette = PARAMS[data.settings.parameter];
  const lo = Math.min(...observations.map((o) => o.value)),
    hi = Math.max(...observations.map((o) => o.value));
  const deepest = Math.max(1, ...observations.map((o) => o.depth_m));
  const x = (v) => 60 + ((v - lo) / (hi - lo || 1)) * 290;
  const y = (d) => 30 + (d / deepest) * 220;
  return (
    <figure className="analysis-field">
      <label>
        {trEn("Profil istasyonu", "Profile station")}
        <select value={station} onChange={(e) => setChosen(e.target.value)}>
          {stations.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <svg
        viewBox="0 0 460 290"
        role="img"
        aria-label={(isEnglish() ? `${station} measured depth profile` : `${station} ölçülen derinlik profili`)}
      >
        <path d="M50 20V255H420" fill="none" stroke="var(--text)" />
        {observations.map((o) => (
          <g key={o.id}>
            <circle
              cx={x(o.value)}
              cy={y(o.depth_m)}
              r="5"
              fill={dataColor(o.value, data.settings.parameter)}
              stroke="var(--text)"
            />
            <text
              x={x(o.value) + 8}
              y={y(o.depth_m) - 6}
              fill="var(--text)"
              fontSize="11"
            >
              {number(o.depth_m)} m · {formatReading(o.value, palette.digits, palette.unit)}
            </text>
          </g>
        ))}
        <text x="60" y="280" fill="var(--text)" fontSize="12">
          {palette.label}: {decimal(lo, palette.digits)}–{decimal(hi, palette.digits)} {palette.unit} {trEn("· derinlik aşağı artar", "· depth increases downward")}
        </text>
      </svg>
      <figcaption>
        {trEn("Yalnız doğrudan ölçülen noktalar gösterilir; aralarında ölçülmüş veri varsayılmaz.", "Only directly measured points are shown; no measured values are assumed between them.")}
      </figcaption>
    </figure>
  );
}
