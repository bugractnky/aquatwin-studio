import { researchExplanation, exclusionLabel } from "./researchLabels.js";
import { trEn, isEnglish } from "./language.js";
import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { PARAMS, dataColor, legendStops } from "./model.js";
import { CIVIDIS } from "./palettes.js";
import { displayMissionName } from "./api.js";
import { RESEARCH_DEFAULTS, researchBody, researchSelection, researchRequest, researchDownload, slicePredictions } from "./research.js";
import "./research.css";

const ResearchTwin = lazy(() => import("./ResearchTwin.jsx"));
const number = (value, digits = 3) => Number.isFinite(value) ? value.toLocaleString(trEn("tr-TR", "en-GB"), { maximumFractionDigits: digits }) : "—";
const stamp = (value) => new Date(value).toLocaleString(trEn("tr-TR", "en-GB"), { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const periods = { get day() { return trEn("Gün", "Day"); }, get week() { return trEn("Hafta", "Week"); }, get month() { return trEn("Ay", "Month"); }, get season() { return trEn("Çeyrek (3 ay)", "Quarter (3 months)"); }, get year() { return trEn("Yıl", "Year"); } };

function SliceMap({ result, depth, model, uncertainty }) {
  const analysis = result.analysis, form = result.form;
  const xmin = Number(form.xmin), xmax = Number(form.xmax), ymin = Number(form.ymin), ymax = Number(form.ymax);
  const left = 60, top = 20, width = 560, height = 300;
  const x = (n) => left + (n - xmin) / (xmax - xmin) * width;
  const y = (n) => top + height - (n - ymin) / (ymax - ymin) * height;
  const cells = slicePredictions(analysis.predictions || [], depth);
  const maxStd = Math.max(0, ...cells.map((p) => p.gp?.std).filter(Number.isFinite));
  const band = (Number(form.dmax) - Number(form.dmin)) / 4;
  const observations = (analysis.observations || []).filter((o) => Math.abs(o.depth_m - Number(depth)) <= band && o.x_m >= xmin && o.x_m <= xmax && o.north_m >= ymin && o.north_m <= ymax);
  const colors = uncertainty ? [CIVIDIS[0], CIVIDIS[128], CIVIDIS[255]] : legendStops(analysis.parameter);
  return (
    <figure className="research-map">
      <svg viewBox="0 0 650 365" role="img" aria-label={(isEnglish() ? `${uncertainty ? "GP standard deviation" : "Water quality"} 2D depth map` : `${uncertainty ? "GP standart sapma" : "Su kalitesi"} 2D derinlik haritası`)}>
        <rect x={left} y={top} width={width} height={height} fill="var(--surface-alt)" stroke="var(--line)" />
        {cells.map((p, index) => {
          const estimate = p[model];
          const value = uncertainty ? p.gp?.std : estimate?.value;
          if (!Number.isFinite(value)) return null;
          const fill = uncertainty ? CIVIDIS[Math.round((maxStd ? value / maxStd : 0) * 255)] : dataColor(value, analysis.parameter);
          const x1 = Math.max(left, x(p.x_m) - width / 12), x2 = Math.min(left + width, x(p.x_m) + width / 12);
          const y1 = Math.max(top, y(p.north_m) - height / 12), y2 = Math.min(top + height, y(p.north_m) + height / 12);
          return <rect key={index} x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill={fill} opacity="0.88"><title>{(isEnglish() ? `Estimate · east ${number(p.x_m)} m, north ${number(p.north_m)} m, depth ${number(p.depth_m)} m · ${uncertainty ? "GP σ" : model.toUpperCase()} ${number(value)} ${PARAMS[analysis.parameter].unit}` : `Tahmin · doğu ${number(p.x_m)} m, kuzey ${number(p.north_m)} m, derinlik ${number(p.depth_m)} m · ${uncertainty ? "GP σ" : model.toUpperCase()} ${number(value)} ${PARAMS[analysis.parameter].unit}`)}</title></rect>;
        })}
        {observations.map((o) => <g key={o.id}><circle cx={x(o.x_m)} cy={y(o.north_m)} r="5" fill="var(--surface)" stroke="var(--text)" strokeWidth="2"><title>{(isEnglish() ? `Observation ${o.station_id} · ${number(o.value)} ${PARAMS[analysis.parameter].unit} · actual depth ${number(o.depth_m)} m` : `Ölçüm ${o.station_id} · ${number(o.value)} ${PARAMS[analysis.parameter].unit} · gerçek derinlik ${number(o.depth_m)} m`)}</title></circle></g>)}
        {[0, 0.5, 1].map((t) => <g key={t} fill="var(--text)" fontSize="12"><text x={left + t * width} y="340" textAnchor="middle">{number(xmin + t * (xmax - xmin), 1)}</text><text x="52" y={top + height - t * height + 4} textAnchor="end">{number(ymin + t * (ymax - ymin), 1)}</text></g>)}
        <text x="340" y="362" fill="var(--text)" textAnchor="middle" fontSize="12">{trEn("Doğu / x (m)", "East / x (m)")}</text>
        <text transform="translate(13 174) rotate(-90)" fill="var(--text)" textAnchor="middle" fontSize="12">{trEn("Kuzey (m)", "North (m)")}</text>
      </svg>
      <div className="research-colorbar" style={{ background: `linear-gradient(to right, ${colors.join(",")})` }} aria-hidden="true" />
      <figcaption>{uncertainty ? (isEnglish() ? `GP model standard deviation: 0–${number(maxStd)} ${PARAMS[analysis.parameter].unit}. The scale applies to this slice.` : `GP model standart sapması: 0–${number(maxStd)} ${PARAMS[analysis.parameter].unit}. Ölçek bu dilime aittir.`) : (isEnglish() ? `${PARAMS[analysis.parameter].label}: ${PARAMS[analysis.parameter].min}–${PARAMS[analysis.parameter].max} ${PARAMS[analysis.parameter].unit}. Colour limits are fixed; out-of-range values use the endpoint colour.` : `${PARAMS[analysis.parameter].label}: ${PARAMS[analysis.parameter].min}–${PARAMS[analysis.parameter].max} ${PARAMS[analysis.parameter].unit}. Renk sınırları sabittir; aralık dışı değerler uç renge kırpılır.`)} {trEn("Daireler ölçüm, renkli hücreler model tahminidir. Boş hücre destek yok demektir. Ölçümler ±", "Circles are observations; coloured cells are model estimates. Empty cells have no support. Observations within ±")}{number(band)} {trEn("m derinlik bandında gösterilir.", "m of the selected depth are shown.")}</figcaption>
    </figure>
  );
}

function Trend({ frames, selected, onSelect, busy, unit }) {
  const valid = frames.filter((frame) => Number.isFinite(frame.mean));
  const min = Math.min(...valid.map((frame) => frame.mean)), max = Math.max(...valid.map((frame) => frame.mean));
  const firstTime = new Date(frames[0]?.start).getTime();
  const lastTime = new Date(frames.at(-1)?.start).getTime();
  const x = (i) => 50 + (new Date(frames[i].start).getTime() - firstTime) * 550 / (lastTime - firstTime || 1);
  const y = (value) => 150 - (value - min) / (max - min || 1) * 120;
  return (
    <div className="research-timeline">
      <h3>{trEn("4D zaman çizelgesi", "4D timeline")}</h3>
      <p>{trEn("Her dönem ayrı bir alan hesabıdır. Yalnız ölçüm bulunan UTC dönemleri gösterilir; aradaki boş tarihler için veri üretilmez. Çizgi dönem ortalamalarını bağlar.", "Each period is a separate field calculation. Only UTC periods containing observations are shown; no data is generated for gaps. The line connects period means.")}</p>
      {valid.length > 0 && <svg viewBox="0 0 640 185" role="img" aria-label={trEn("Dönemlere göre ölçüm ortalaması", "Mean observation by period")}>
        <line x1="50" y1="150" x2="600" y2="150" stroke="var(--line)" />
        <polyline points={frames.map((frame, i) => Number.isFinite(frame.mean) ? `${x(i)},${y(frame.mean)}` : "").join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {frames.map((frame, i) => Number.isFinite(frame.mean) && <circle key={frame.start} cx={x(i)} cy={y(frame.mean)} r={i === selected ? 6 : 4} fill="var(--accent)"><title>{(isEnglish() ? `${frame.start}–${frame.end} · mean ${number(frame.mean)} ${unit} · ${frame.count} observations` : `${frame.start}–${frame.end} · ortalama ${number(frame.mean)} ${unit} · ${frame.count} ölçüm`)}</title></circle>)}
        <text x="5" y="25" fill="var(--text)" fontSize="12">{number(max)}</text><text x="5" y="150" fill="var(--text)" fontSize="12">{number(min)}</text>
        <text x="50" y="178" fill="var(--text)" fontSize="12">{frames[0]?.start.slice(0, 10)}</text><text x="600" y="178" textAnchor="end" fill="var(--text)" fontSize="12">{frames.at(-1)?.start.slice(0, 10)}</text>
      </svg>}
      <label>{trEn("Tarihsel dönem", "Historical period")}
        <input type="range" min="0" max={Math.max(0, frames.length - 1)} step="1" value={selected} disabled={busy || frames.length < 2} onChange={(event) => onSelect(Number(event.target.value))} />
      </label>
      <div className="research-actions">
        <button type="button" className="btn" disabled={busy || selected <= 0} onClick={() => onSelect(selected - 1)}>{trEn("Önceki dönem", "Previous period")}</button>
        <button type="button" className="btn" disabled={busy || selected >= frames.length - 1} onClick={() => onSelect(selected + 1)}>{trEn("Sonraki dönem", "Next period")}</button>
        <span role="status">{frames.length ? `${selected + 1}/${frames.length} · ${stamp(frames[selected].start)} UTC` : trEn("Ölçüm bulunan dönem yok", "No periods contain observations")}</span>
      </div>
      <details><summary>{trEn("Dönem istatistikleri", "Period statistics")}</summary><div className="research-scroll"><table><caption>{trEn("Seçilen parametrenin UTC dönem özetleri (", "UTC period summaries for the selected parameter (")}{unit || trEn("birimsiz", "dimensionless")})</caption><thead><tr><th>{trEn("Dönem başlangıcı", "Period start")}</th><th>{trEn("Ölçüm", "Observations")}</th><th>{trEn("Ortalama", "Mean")}</th><th>{trEn("Min–maks", "Min–max")}</th><th>{trEn("Örnek SD", "Sample SD")}</th></tr></thead><tbody>{frames.map((frame, i) => <tr key={frame.start}><td><button className="research-text-button" disabled={busy} onClick={() => onSelect(i)}>{stamp(frame.start)} UTC</button></td><td>{frame.count}</td><td>{number(frame.mean)}</td><td>{number(frame.min)}–{number(frame.max)}</td><td>{number(frame.std)}</td></tr>)}</tbody></table></div></details>
    </div>
  );
}

export default function ResearchPanel({ mission, missions = [], records = [], theme = "light" }) {
  const [form, setForm] = useState(RESEARCH_DEFAULTS);
  const [missionIds, setMissionIds] = useState([mission.id]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState("2d");
  const [model, setModel] = useState("gp");
  const [uncertainty, setUncertainty] = useState(false);
  const [depth, setDepth] = useState("2");
  const controller = useRef(null), referenceTouched = useRef(false);
  const firstPosition = records[0]?.packet?.position;
  const automaticReference = firstPosition?.reference_id || (firstPosition?.latitude != null ? "wgs84-enu-v1" : "");
  useEffect(() => {
    if (automaticReference && !referenceTouched.current) setForm((old) => ({ ...old, reference_id: automaticReference }));
  }, [automaticReference]);
  useEffect(() => () => controller.current?.abort(), []);
  const eligible = [mission, ...missions.filter((item) => item.source === mission.source && item.id !== mission.id)];
  const update = (key, value) => setForm((old) => ({ ...old, [key]: value }));
  const begin = () => {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(""); return request;
  };
  async function calculate(event) {
    event.preventDefault();
    const request = begin();
    try {
      const selected = researchSelection(form, missionIds);
      researchBody(form, missionIds); // Validate numeric settings before making a request.
      const timeline = await researchRequest("/research/timeline", { ...selected, period: form.period }, request.signal);
      if (request.signal.aborted) return;
      const frameIndex = Math.max(0, timeline.frames.length - 1);
      const body = researchBody(form, missionIds, timeline.frames[frameIndex]);
      const analysis = await researchRequest("/research", body, request.signal);
      if (!request.signal.aborted) setResult({ analysis, timeline, form: { ...form }, missionIds: [...missionIds], frameIndex });
    } catch (failure) { if (!request.signal.aborted) setError(failure.message); }
    finally { if (!request.signal.aborted) setBusy(false); }
  }
  async function chooseFrame(index) {
    if (!result || !result.timeline.frames[index]) return;
    const snapshot = result, request = begin();
    try {
      const analysis = await researchRequest("/research", researchBody(snapshot.form, snapshot.missionIds, snapshot.timeline.frames[index]), request.signal);
      if (!request.signal.aborted) setResult({ ...snapshot, analysis, frameIndex: index });
    } catch (failure) { if (!request.signal.aborted) setError(failure.message); }
    finally { if (!request.signal.aborted) setBusy(false); }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([researchDownload(result)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `aquatwin-research-${mission.id}.json`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const analysis = result?.analysis;
  const timeScope = analysis?.settings?.start || analysis?.settings?.end
    ? (isEnglish() ? `${analysis.settings.start ? stamp(analysis.settings.start) : "Open start"}–${analysis.settings.end ? stamp(analysis.settings.end) : "open end"} UTC` : `${analysis.settings.start ? stamp(analysis.settings.start) : "Açık başlangıç"}–${analysis.settings.end ? stamp(analysis.settings.end) : "açık bitiş"} UTC`)
    : trEn("Bütün seçili zaman aralığı", "Entire selected time range");
  const depths = [...new Set((analysis?.predictions || []).map((p) => p.depth_m))].sort((a, b) => a - b);
  const selectedDepth = depths.includes(Number(depth)) ? Number(depth) : depths[Math.floor(depths.length / 2)];
  return (
    <section className="panel research-panel" aria-label={trEn("Araştırma ve 4D analiz", "Research and 4D analysis")}>
      <span className="eyebrow">{trEn("AquaTwin · mekânsal araştırma", "AquaTwin · spatial research")}</span>
      <h2>{trEn("Araştırma ve 4D analiz", "Research and 4D analysis")}</h2>
      <p>{trEn("IDW ve Gaussian Process (GP) aynı kayıtlarla karşılaştırılır. GP aralıkları seçilen model varsayımlarına bağlıdır; saha verisiyle kalibre edilmiş güven aralığı değildir.", "IDW and Gaussian Process (GP) are compared using the same records. GP intervals depend on the selected model assumptions and have not been calibrated against field data.")}</p>
      <p className="notice info"><strong>{mission.source === "device" ? trEn("CİHAZ KAYNAĞI", "DEVICE SOURCE") : trEn("SENTETİK KAYNAK · saha ölçümü değil", "SYNTHETIC SOURCE · no field measurements")}</strong> {trEn("· Ölçümler, model tahminleri ve model belirsizliği ayrı gösterilir.", "· Observations, model estimates and model uncertainty are displayed separately.")}</p>
      <form onSubmit={calculate}>
        <fieldset disabled={busy} className="research-fields">
          <legend>{trEn("Veri ve model seçimi", "Data and model selection")}</legend>
          <label>{trEn("Araştırma parametresi", "Research parameter")}<select value={form.parameter} onChange={(e) => update("parameter", e.target.value)}>{Object.entries(PARAMS).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}</select></label>
          <label>{trEn("Araştırma koordinat referansı", "Research coordinate reference")}<input maxLength="120" required value={form.reference_id} onChange={(e) => { referenceTouched.current = true; update("reference_id", e.target.value); }} /></label>
          <label>{trEn("Dönem", "Period")}<select value={form.period} onChange={(e) => update("period", e.target.value)}>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>{trEn("Araştırma başlangıcı (yerel)", "Research start (local time)")}<input type="datetime-local" value={form.start} onChange={(e) => update("start", e.target.value)} /></label>
          <label>{trEn("Araştırma bitişi (yerel)", "Research end (local time)")}<input type="datetime-local" value={form.end} onChange={(e) => update("end", e.target.value)} /></label>
          <label>{trEn("GP uzunluk ölçeği (m)", "GP length scale (m)")}<input type="number" step="any" min="0.001" required value={form.gp_length_m} onChange={(e) => update("gp_length_m", e.target.value)} /></label>
          <label>{trEn("GP normalize gürültü SD", "GP normalised noise SD")}<input type="number" step="any" min="0.000001" required value={form.gp_noise} onChange={(e) => update("gp_noise", e.target.value)} /></label>
          <label>{trEn("Destek yarıçapı (m)", "Support radius (m)")}<input type="number" step="any" min="0.001" max="100000" required value={form.radius_m} onChange={(e) => update("radius_m", e.target.value)} /></label>
          <label>{trEn("Derinlik mesafe çarpanı", "Depth distance multiplier")}<input type="number" step="any" min="0.001" max="100" required value={form.depth_scale} onChange={(e) => update("depth_scale", e.target.value)} /></label>
          <label>{trEn("IDW kuvveti", "IDW power")}<input type="number" step="any" min="1" max="4" required value={form.power} onChange={(e) => update("power", e.target.value)} /></label>
          {form.reference_id.trim() === "wgs84-enu-v1" && <><label>{trEn("Orijin enlemi (WGS84)", "Origin latitude (WGS84)")}<input type="number" step="any" min="-90" max="90" required value={form.latitude} onChange={(e) => update("latitude", e.target.value)} /></label><label>{trEn("Orijin boylamı (WGS84)", "Origin longitude (WGS84)")}<input type="number" step="any" min="-180" max="180" required value={form.longitude} onChange={(e) => update("longitude", e.target.value)} /></label></>}
        </fieldset>
        <details className="research-scope"><summary>{trEn("Araştırmaya dahil edilen görevler (", "Missions included in research (")}{missionIds.length}/24)</summary><p>{trEn("Aynı kaynak türündeki görevleri açıkça seçin. Farklı kaynaklar birleştirilmez. Her zaman dilimi kendi ölçümleriyle hesaplanır.", "Select missions of the same source type explicitly. Different sources remain separate. Each time period uses its own observations.")}</p><div className="research-actions"><button type="button" className="btn" disabled={busy || eligible.length > 24} onClick={() => setMissionIds(eligible.map((item) => item.id))}>{trEn("Listelenen", "Select all")} {eligible.length} {trEn("görevi seç", "listed missions")}</button><button type="button" className="btn" disabled={busy} onClick={() => setMissionIds([mission.id])}>{trEn("Yalnız bu görev", "This mission only")}</button></div>{eligible.length > 24 && <p>{trEn("En çok 24 görev seçilebilir; ilgili görevleri aşağıdan tek tek işaretleyin.", "Select up to 24 missions using the checkboxes below.")}</p>}<div className="research-missions">{eligible.map((item) => <label key={item.id}><input type="checkbox" checked={missionIds.includes(item.id)} disabled={busy || (!missionIds.includes(item.id) && missionIds.length >= 24)} onChange={(e) => setMissionIds((old) => e.target.checked ? [...old, item.id] : old.filter((id) => id !== item.id))} />{displayMissionName(item.name)}</label>)}</div></details>
        <details className="research-scope"><summary>{trEn("3D sorgu ızgarası · 7 × 7 × 3", "3D query grid · 7 × 7 × 3")}</summary><fieldset disabled={busy} className="research-fields"><legend>{trEn("Yerel metre sınırları", "Local coordinate bounds in metres")}</legend>{[["xmin", trEn("Doğu alt sınırı (m)", "East minimum (m)")], ["xmax", trEn("Doğu üst sınırı (m)", "East maximum (m)")], ["ymin", trEn("Kuzey alt sınırı (m)", "North minimum (m)")], ["ymax", trEn("Kuzey üst sınırı (m)", "North maximum (m)")], ["dmin", trEn("En sığ derinlik (m)", "Minimum depth (m)")], ["dmax", trEn("En derin derinlik (m)", "Maximum depth (m)")]].map(([key, label]) => <label key={key}>{label}<input type="number" step="any" required value={form[key]} onChange={(e) => update(key, e.target.value)} /></label>)}</fieldset><p>{trEn("Sorgu kutusu gölet kıyısı veya batimetri değildir. Orijin, referans ve fiziksel örnekleme sınırları kullanıcı tarafından doğrulanmalı.", "The query box does not represent the pond shoreline or bathymetry. The origin, reference and physical sampling limits require user verification.")}</p></details>
        <p>{trEn("İlk hesaplamada seçilen aralığın son dolu dönemi açılır. Zaman çizelgesinden önceki dönemlere geçebilirsiniz.", "The first calculation opens the latest period containing observations in the selected range. Use the timeline to inspect earlier periods.")}</p>
        <button className="btn primary" disabled={busy || !missionIds.length}>{busy ? trEn("Araştırma hesaplanıyor…", "Research running…") : trEn("Araştırmayı hesapla", "Run research")}</button>
      </form>
      {error && <p className="notice warning" role="alert">{error} {trEn("Önceki hesaplama varsa korunur.", "The previous calculation is retained when available.")}</p>}
      {busy && <p role="status">{trEn("Sunucuda model ve çapraz doğrulama hesaplanıyor…", "The server is calculating the models and cross-validation…")}</p>}
      {analysis && <div className="research-result" aria-label={trEn("Araştırma sonuçları", "Research results")}>
        <div className="research-result-heading"><h3>{PARAMS[analysis.parameter].label} · {analysis.source === "simulated" ? trEn("Sentetik analiz", "Synthetic analysis") : trEn("Cihaz verisi analizi", "Device data analysis")}</h3><button className="btn" onClick={download}>{trEn("Araştırma JSON indir", "Download research JSON")}</button></div>
        <p><strong>{trEn("Hesaplama kapsamı:", "Calculation scope:")}</strong> {result.missionIds.length} {trEn("görev ·", "missions ·")} {analysis.observations?.length || 0} {trEn("geçerli gözlem · referans", "valid observations · reference")} <code>{analysis.reference_id}</code> · {timeScope}{trEn(". Form değişiklikleri bu sonucu değiştirmez; yeniden hesaplayın.", ". Form changes do not update this result; run the calculation again.")}</p>
        <p>{trEn("GP uzunluğu", "GP length")} {number(Number(result.form.gp_length_m))} {trEn("m · normalize gürültü SD", "m · normalised noise SD")} {number(Number(result.form.gp_noise))} {trEn("· destek", "· support")} {number(Number(result.form.radius_m))} {trEn("m · derinlik çarpanı", "m · depth multiplier")} {number(Number(result.form.depth_scale))}.</p>
        <div className="research-scroll"><table><caption>{trEn("İstasyon dışarıda bırakmalı model karşılaştırması", "Leave-one-station-out model comparison")}</caption><thead><tr><th>Model</th><th>RMSE</th><th>MAE</th><th>{trEn("Değerlendirilen / toplam", "Evaluated / total")}</th><th>{trEn("Nominal %95 aralık kapsaması", "Nominal 95% interval coverage")}</th></tr></thead><tbody>{["idw", "gp"].map((key) => { const metric = analysis.validation?.[key] || {}; return <tr key={key}><th>{key === "gp" ? "Gaussian Process" : "IDW"}</th><td>{number(metric.rmse)} {PARAMS[analysis.parameter].unit}</td><td>{number(metric.mae)} {PARAMS[analysis.parameter].unit}</td><td>{metric.evaluated ?? 0} / {metric.total ?? 0}</td><td>{key === "gp" && Number.isFinite(metric.coverage95) ? `${number(metric.coverage95 * 100, 1)}%` : "—"}</td></tr>; })}</tbody></table></div>
        <p>{trEn("Karşılaştırma seçili veri üzerinde istasyon dışarıda bırakılarak yapılır. Kapsama oranı deneysel bir kontroldür; bağımsız saha doğrulaması değildir.", "Comparison uses leave-one-station-out validation on the selected data. Interval coverage is an empirical check and does not constitute independent field validation.")}</p>
        <Trend frames={result.timeline.frames} selected={result.frameIndex} onSelect={chooseFrame} busy={busy} unit={PARAMS[analysis.parameter].unit} />
        {!(analysis.observations || []).length && <p className="notice info">{trEn("Bu dönemde seçilen parametre, kalite ve koordinat koşullarını sağlayan ölçüm yok.", "No observations in this period meet the selected parameter, quality and coordinate requirements.")}</p>}
        <div className="research-actions"><div role="group" aria-label={trEn("Araştırma görünümü", "Research view")}><button className="btn" aria-pressed={view === "2d"} onClick={() => setView("2d")}>{trEn("2D derinlik dilimi", "2D depth slice")}</button><button className="btn" aria-pressed={view === "3d"} onClick={() => setView("3d")}>{trEn("3D araştırma hacmi", "3D research volume")}</button></div><label>{trEn("Görsel model", "Visual model")}<select value={model} onChange={(e) => { setModel(e.target.value); if (e.target.value !== "gp") setUncertainty(false); }}><option value="gp">Gaussian Process</option><option value="idw">IDW</option></select></label><label>{trEn("Gösterim", "Display")}<select value={uncertainty ? "std" : "value"} onChange={(e) => { setUncertainty(e.target.value === "std"); if (e.target.value === "std") setModel("gp"); }}><option value="value">{trEn("Parametre tahmini", "Parameter estimate")}</option><option value="std">{trEn("GP model standart sapması", "GP model standard deviation")}</option></select></label>{view === "2d" && <label>{trEn("Araştırma dilim derinliği (m)", "Research slice depth (m)")}<select value={selectedDepth ?? ""} onChange={(e) => setDepth(e.target.value)}>{depths.map((d) => <option value={d} key={d}>{number(d)}</option>)}</select></label>}</div>
        {view === "2d" ? <SliceMap result={result} depth={selectedDepth} model={model} uncertainty={uncertainty} /> : <Suspense fallback={<p>{trEn("3D araştırma görünümü yükleniyor…", "Loading the 3D research view…")}</p>}><ResearchTwin observations={analysis.observations || []} predictions={analysis.predictions || []} parameter={analysis.parameter} model={model} uncertainty={uncertainty} theme={theme} /></Suspense>}
        <h3>{trEn("Sonraki örnekleme için model önerileri", "Model recommendations for the next sample")}</h3><p>{trEn("Adaylar, sorgu ızgarasında beklenen model varyansı azalmasına göre sıralanır. Öneriler fiziksel görev veya güvenli rota onayı değildir.", "Candidates are ranked by expected model variance reduction over the query grid. Recommendations do not authorise a physical mission or confirm a safe route.")}</p>
        {(analysis.recommendations || []).length ? <div className="research-scroll"><table><caption>{trEn("Beklenen varyans azalmasına göre aday konum ve derinlik", "Candidate positions and depths ranked by expected variance reduction")}</caption><thead><tr><th>{trEn("Sıra", "Rank")}</th><th>{trEn("Doğu (m)", "East (m)")}</th><th>{trEn("Kuzey (m)", "North (m)")}</th><th>{trEn("Derinlik (m)", "Depth (m)")}</th><th>{trEn("Model standart sapması", "Model SD")}</th><th>{trEn("Skor", "Score")}</th></tr></thead><tbody>{analysis.recommendations.map((p, i) => <tr key={i}><td>{p.rank ?? i + 1}</td><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.std)}</td><td>{number(p.score, 6)}</td></tr>)}</tbody></table></div> : <p>{trEn("Bu kapsamda önerilebilir destekli aday yok.", "No supported candidates can be recommended for this selection.")}</p>}
        <h3>{trEn("Model uyumsuzluğu adayları", "Model discrepancy candidates")}</h3><p>{trEn("İstasyon dışarıda bırakmalı tahminle uyuşmayan kayıtlar inceleme adayıdır; çevresel olay veya sensör arızası tanısı değildir.", "Records that disagree with held-out-station predictions are candidates for review, not diagnoses of environmental events or sensor faults.")}</p>
        {(analysis.anomalies || []).length ? <div className="research-scroll"><table><caption>{trEn("Standartlaştırılmış çapraz doğrulama kalıntıları", "Standardised cross-validation residuals")}</caption><thead><tr><th>{trEn("Ölçüm", "Observation")}</th><th>{trEn("İstasyon", "Station")}</th><th>{trEn("z skoru", "z score")}</th><th>{trEn("Neden", "Reason")}</th></tr></thead><tbody>{analysis.anomalies.map((p, i) => <tr key={p.measurement_id || i}><td><code>{p.measurement_id}</code></td><td>{p.station_id}</td><td>{number(p.z_score)}</td><td>{researchExplanation(p.reason)}</td></tr>)}</tbody></table></div> : <p>{trEn("Bu hesaplamada model uyumsuzluğu adayı bulunmadı.", "No model discrepancy candidates were found in this calculation.")}</p>}
        <details><summary>{trEn("Analiz sınırları ve dışlanan kayıtlar", "Analysis limits and excluded records")}</summary><dl className="research-exclusions">{Object.entries(analysis.excluded || {}).map(([key, value]) => <div key={key}><dt>{exclusionLabel(key)}</dt><dd>{value}</dd></div>)}</dl><ul>{[...new Set([...(analysis.limits || []), ...(result.timeline.limits || [])])].map((limit) => <li key={limit}>{researchExplanation(limit)}</li>)}</ul></details>
        <details><summary>{trEn("Analizde kullanılan ölçümler", "Observations used in analysis")}</summary><div className="research-scroll"><table><caption>{trEn("Saklanan gözlem kayıtları", "Stored observation records")}</caption><thead><tr><th>{trEn("İstasyon", "Station")}</th><th>{trEn("UTC zaman", "UTC time")}</th><th>{trEn("Doğu / kuzey (m)", "East / north (m)")}</th><th>{trEn("Gerçek derinlik (m)", "Actual depth (m)")}</th><th>{trEn("Ölçüm", "Observation")}</th></tr></thead><tbody>{(analysis.observations || []).map((o) => <tr key={o.id}><td>{o.station_id}</td><td>{stamp(o.measured_at)}</td><td>{number(o.x_m)} / {number(o.north_m)}</td><td>{number(o.depth_m)}</td><td>{number(o.value)} {PARAMS[analysis.parameter].unit}</td></tr>)}</tbody></table></div></details>
        <details><summary>{trEn("Sorgu noktası tahminleri", "Query point estimates")}</summary><div className="research-scroll"><table><caption>{trEn("Sayısal IDW / GP tahminleri ve koşullu model belirsizliği (", "Numerical IDW / GP estimates and conditional model uncertainty (")}{PARAMS[analysis.parameter].unit || trEn("birimsiz", "dimensionless")})</caption><thead><tr><th>{trEn("Doğu (m)", "East (m)")}</th><th>{trEn("Kuzey (m)", "North (m)")}</th><th>{trEn("Derinlik (m)", "Depth (m)")}</th><th>IDW</th><th>GP</th><th>GP σ</th><th>{trEn("GP nominal %95 aralığı", "GP nominal 95% interval")}</th></tr></thead><tbody>{(analysis.predictions || []).map((p, i) => <tr key={i}><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.idw?.value)}</td><td>{number(p.gp?.value)}</td><td>{number(p.gp?.std)}</td><td>{number(p.gp?.lower95)}–{number(p.gp?.upper95)}</td></tr>)}</tbody></table></div></details>
      </div>}
    </section>
  );
}
