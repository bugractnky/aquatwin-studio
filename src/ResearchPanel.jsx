import { researchExplanation, exclusionLabel } from "./researchLabels.js";
import { trEn, isEnglish, decimal } from "./language.js";
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Pause, Play, RefreshCw, Settings2 } from "lucide-react";
import { PARAMS, dataColor, legendStops } from "./model.js";
import { CIVIDIS } from "./palettes.js";
import { displayMissionName } from "./api.js";
import { ColorScale, Fold, PageIntro, revealInvalid } from "./components.jsx";
import { SHORE_POINTS, shoreRadius } from "./shoreline.js";
import { POND_CELL, RESEARCH_DEFAULTS, defaultMissionIds, inPond, frameAt, periodLabel, researchBody, researchBox, researchSelection, researchRequest, researchDownload, slicePredictions, periodRange } from "./research.js";
import "./research.css";

const ResearchTwin = lazy(() => import("./ResearchTwin.jsx"));
const PLAY_STEP_MS = 1300;
const number = (value, digits = 3) => Number.isFinite(value) ? value.toLocaleString(trEn("tr-TR", "en-GB"), { maximumFractionDigits: digits }) : "—";
const count = (n, turkish, english) => `${n} ${trEn(turkish, n === 1 ? english : `${english}s`)}`;
const stamp = (value) => new Date(value).toLocaleString(trEn("tr-TR", "en-GB"), { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const periods = { get day() { return trEn("Gün", "Day"); }, get week() { return trEn("Hafta", "Week"); }, get month() { return trEn("Ay", "Month"); }, get season() { return trEn("Çeyrek (3 ay)", "Quarter (3 months)"); }, get year() { return trEn("Yıl", "Year"); } };

const SHORE = Array.from({ length: SHORE_POINTS }, (_, i) => {
  const angle = (i / SHORE_POINTS) * Math.PI * 2, reach = shoreRadius(angle);
  return [reach * Math.cos(angle), -reach * Math.sin(angle)]; // East, north.
});

function SliceMap({ result, depth, model, uncertainty, maxStd, range }) {
  const analysis = result.analysis, form = result.form;
  const xmin = Number(form.xmin), xmax = Number(form.xmax), ymin = Number(form.ymin), ymax = Number(form.ymax);
  // The pond is drawn to scale; other areas fill the picture.
  const pond = inPond(form.reference_id);
  const top = 20, height = pond ? 420 : 300, width = pond ? Math.min(560, height * (xmax - xmin) / (ymax - ymin)) : 560;
  const left = pond ? 60 + (560 - width) / 2 : 60, foot = top + height;
  const halfX = pond ? width * POND_CELL / (xmax - xmin) / 2 : width / 12, halfY = pond ? height * POND_CELL / (ymax - ymin) / 2 : height / 12;
  const x = (n) => left + (n - xmin) / (xmax - xmin) * width;
  const y = (n) => top + height - (n - ymin) / (ymax - ymin) * height;
  const cells = slicePredictions(analysis.predictions || [], depth);
  const band = (Number(form.dmax) - Number(form.dmin)) / 4;
  const observations = (analysis.observations || []).filter((o) => Math.abs(o.depth_m - Number(depth)) <= band && o.x_m >= xmin && o.x_m <= xmax && o.north_m >= ymin && o.north_m <= ymax);
  const palette = PARAMS[analysis.parameter];
  return (
    <figure className="research-map">
      <svg viewBox={`0 0 650 ${foot + 45}`} role="img" aria-label={(isEnglish() ? `${uncertainty ? "GP standard deviation" : "Water quality"} 2D depth map` : `${uncertainty ? "GP standart sapma" : "Su kalitesi"} 2D derinlik haritası`)}>
        <rect x={left} y={top} width={width} height={height} fill="var(--surface-alt)" stroke="var(--line)" />
        {pond && <polygon points={SHORE.map(([east, north]) => `${x(east)},${y(north)}`).join(" ")} fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />}
        {cells.map((p, index) => {
          const estimate = p[model];
          const value = uncertainty ? p.gp?.std : estimate?.value;
          if (!Number.isFinite(value)) return null;
          const fill = uncertainty ? CIVIDIS[Math.round((maxStd ? value / maxStd : 0) * 255)] : dataColor(value, analysis.parameter, { range });
          const x1 = Math.max(left, x(p.x_m) - halfX), x2 = Math.min(left + width, x(p.x_m) + halfX);
          const y1 = Math.max(top, y(p.north_m) - halfY), y2 = Math.min(top + height, y(p.north_m) + halfY);
          return <rect key={index} x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill={fill} opacity="0.88"><title>{(isEnglish() ? `Estimate · east ${number(p.x_m)} m, north ${number(p.north_m)} m, depth ${number(p.depth_m)} m · ${uncertainty ? "GP σ" : model.toUpperCase()} ${number(value)} ${palette.unit}` : `Tahmin · doğu ${number(p.x_m)} m, kuzey ${number(p.north_m)} m, derinlik ${number(p.depth_m)} m · ${uncertainty ? "GP σ" : model.toUpperCase()} ${number(value)} ${palette.unit}`)}</title></rect>;
        })}
        {observations.map((o) => <g key={o.id}><circle cx={x(o.x_m)} cy={y(o.north_m)} r="5" fill="var(--surface)" stroke="var(--text)" strokeWidth="2"><title>{(isEnglish() ? `Observation ${o.station_id} · ${number(o.value)} ${palette.unit} · actual depth ${number(o.depth_m)} m` : `Ölçüm ${o.station_id} · ${number(o.value)} ${palette.unit} · gerçek derinlik ${number(o.depth_m)} m`)}</title></circle></g>)}
        {[0, 0.5, 1].map((t) => <g key={t} fill="var(--text)" fontSize="12"><text x={left + t * width} y={foot + 20} textAnchor="middle">{number(xmin + t * (xmax - xmin), 1)}</text><text x={left - 8} y={top + height - t * height + 4} textAnchor="end">{number(ymin + t * (ymax - ymin), 1)}</text></g>)}
        <text x={left + width / 2} y={foot + 42} fill="var(--text)" textAnchor="middle" fontSize="12">{trEn("Doğu / x (m)", "East / x (m)")}</text>
        <text transform={`translate(${left - 47} ${top + height / 2}) rotate(-90)`} fill="var(--text)" textAnchor="middle" fontSize="12">{trEn("Kuzey (m)", "North (m)")}</text>
      </svg>
      <figcaption>{trEn("Seçilen derinliğin ±", "Observations within ±")}{number(band)} {trEn("m yakınındaki ölçümler gösterilir. Boş hücre, yakında ölçüm yok demektir.", "m of the selected depth are shown. An empty cell has no observation nearby.")}</figcaption>
    </figure>
  );
}

// Time control under the picture: buttons, slider and one button per period do the same thing.
function Timeline({ frames, period, parameter, swatches, selected, waiting, onSelect, playing, onPlay }) {
  const palette = PARAMS[parameter], last = frames.length - 1;
  const name = periodLabel(frames[selected], period);
  const list = useRef(null);
  useEffect(() => { // Keep the chosen period visible without moving the page.
    const button = list.current?.children[selected];
    if (button) list.current.scrollLeft = button.offsetLeft - (list.current.clientWidth - button.offsetWidth) / 2;
  }, [selected, frames]);
  return (
    <div className="research-timeline" role="group" aria-label={trEn("4D zaman çizelgesi", "4D timeline")}>
      <div className="timeline-controls">
        <button type="button" className="btn primary" disabled={!last} onClick={onPlay}>
          {playing ? <Pause size={17} /> : <Play size={17} />}{playing ? trEn("Durdur", "Stop") : trEn("Oynat", "Play")}
        </button>
        <button type="button" className="icon-btn" aria-label={trEn("Önceki dönem", "Previous period")} title={trEn("Önceki dönem", "Previous period")} disabled={selected <= 0} onClick={() => onSelect(selected - 1)}><ChevronLeft size={20} /></button>
        <label><span className="sr-only">{trEn("Tarihsel dönem", "Historical period")}</span>
          <input type="range" min="0" max={last} step="1" value={selected} disabled={!last} aria-valuetext={name} onChange={(event) => onSelect(Number(event.target.value))} />
        </label>
        <button type="button" className="icon-btn" aria-label={trEn("Sonraki dönem", "Next period")} title={trEn("Sonraki dönem", "Next period")} disabled={selected >= last} onClick={() => onSelect(selected + 1)}><ChevronRight size={20} /></button>
        <span role="status"><strong>{name}</strong> · {selected + 1}/{frames.length}{waiting && <small className="research-pending">{trEn("Hesaplanıyor…", "Calculating…")}</small>}</span>
      </div>
      {frames.length > 1 && frames.length <= 36 && <div ref={list} className="period-list" role="group" aria-label={trEn("Dönem seçin", "Choose a period")}>
        {frames.map((frame, i) => (
          <button type="button" key={frame.start} aria-pressed={i === selected} style={{ "--swatch": swatches ? dataColor(frame.mean, parameter) : "var(--line)" }} onClick={() => onSelect(i)}>
            <span>{periodLabel(frame, period, true)}</span>
            <strong>{decimal(frame.mean, palette.digits)} <small>{palette.unit}</small></strong>
          </button>
        ))}
      </div>}
      {frames.length === 1 && <p className="caption">{trEn("Bu seçimde tek dönem var. Zamanla değişimi görmek için üstten başka bir görev veya daha kısa bir dönem seçin.", "This selection has a single period. To see change over time, choose another mission above or a shorter period.")}</p>}
    </div>
  );
}

function TrendChart({ frames, selected, unit }) {
  const min = Math.min(...frames.map((frame) => frame.mean)), max = Math.max(...frames.map((frame) => frame.mean));
  const firstTime = new Date(frames[0].start).getTime(), lastTime = new Date(frames.at(-1).start).getTime();
  const x = (frame) => 50 + (new Date(frame.start).getTime() - firstTime) * 550 / (lastTime - firstTime || 1);
  const y = (frame) => 150 - (frame.mean - min) / (max - min || 1) * 120;
  return (
    <svg className="research-trend" viewBox="0 0 640 185" role="img" aria-label={trEn("Dönemlere göre ölçüm ortalaması", "Mean observation by period")}>
      <line x1="50" y1="150" x2="600" y2="150" stroke="var(--line)" />
      <polyline points={frames.map((frame) => `${x(frame)},${y(frame)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
      {frames.map((frame, i) => <circle key={frame.start} cx={x(frame)} cy={y(frame)} r={i === selected ? 6 : 4} fill="var(--accent)"><title>{(isEnglish() ? `${frame.start}–${frame.end} · mean ${number(frame.mean)} ${unit} · ${frame.count} observations` : `${frame.start}–${frame.end} · ortalama ${number(frame.mean)} ${unit} · ${frame.count} ölçüm`)}</title></circle>)}
      <text x="5" y="25" fill="var(--text)" fontSize="12">{number(max, 2)}</text><text x="5" y="150" fill="var(--text)" fontSize="12">{number(min, 2)}</text>
      <text x="50" y="178" fill="var(--text)" fontSize="12">{frames[0].start.slice(0, 10)}</text><text x="600" y="178" textAnchor="end" fill="var(--text)" fontSize="12">{frames.at(-1).start.slice(0, 10)}</text>
    </svg>
  );
}

const Exclusions = ({ counts }) => <dl className="research-exclusions">{Object.entries(counts || {}).map(([key, value]) => <div key={key}><dt>{exclusionLabel(key)}</dt><dd>{value}</dd></div>)}</dl>;

// Empty until the user types: the reference and the box come from the measurements.
const AUTOMATIC = { ...RESEARCH_DEFAULTS, reference_id: null, xmin: null, xmax: null, ymin: null, ymax: null, dmin: null, dmax: null };

export default function ResearchPanel({ mission, missions = [], records = [], ready = true, active = true, theme = "light", parameter = RESEARCH_DEFAULTS.parameter, onParameter = () => {} }) {
  const [draft, setDraft] = useState(AUTOMATIC);
  const [picked, setPicked] = useState(null); // null: every mission of the same source.
  const [result, setResult] = useState(null);
  const [known, setKnown] = useState(0); // Measurements of this mission when the result was calculated.
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [view, setView] = useState("3d");
  const [model, setModel] = useState("gp");
  const [uncertainty, setUncertainty] = useState(false);
  const [ownScale, setOwnScale] = useState(false); // Colours for this period only, not comparable over time.
  const [depth, setDepth] = useState("2");
  const controller = useRef(null), calculated = useRef(new Map()), automatic = useRef(""), settings = useRef(null);

  const position = records[0]?.packet?.position;
  const measuredReference = position?.reference_id || (position?.latitude != null ? "wgs84-enu-v1" : "");
  const reference_id = draft.reference_id ?? (measuredReference || RESEARCH_DEFAULTS.reference_id);
  const box = useMemo(() => researchBox(records, reference_id.trim()), [records, reference_id]);
  const form = { ...draft, parameter, reference_id };
  for (const key of Object.keys(box)) form[key] ??= box[key];
  const needsOrigin = reference_id.trim() === "wgs84-enu-v1";
  const eligible = [mission, ...missions.filter((item) => item.source === mission.source && item.id !== mission.id)];
  const missionIds = picked ?? defaultMissionIds(mission, missions);
  const update = (key, value) => setDraft((old) => ({ ...old, [key]: value }));

  function begin(kind) {
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(kind); setError(""); return request;
  }
  function finish(request) {
    if (request.signal.aborted) return;
    setBusy(""); setPending(null);
  }
  function fail(request, failure) {
    if (request.signal.aborted) return;
    setError(failure.message); setPlaying(false);
  }
  async function calculate(changes = {}) {
    const next = { ...form, ...changes }, request = begin("all"), measured = records.length;
    setPending(null);
    try {
      const selected = researchSelection(next, missionIds);
      researchBody(next, missionIds); // Validate numeric settings before making a request.
      const timeline = await researchRequest("/research/timeline", { ...selected, period: next.period }, request.signal);
      if (request.signal.aborted) return;
      const { frames } = timeline;
      const frameIndex = frameAt(frames, result?.timeline.frames[result.frameIndex]?.start ?? records.at(-1)?.time);
      const analysis = frames.length ? await researchRequest("/research", researchBody(next, missionIds, frames[frameIndex]), request.signal) : null;
      if (request.signal.aborted) return;
      calculated.current = new Map([[frameIndex, analysis]]);
      setResult({ analysis, timeline, form: next, missionIds: [...missionIds], frameIndex });
      setKnown(measured);
    } catch (failure) { fail(request, failure); }
    finally { finish(request); }
  }
  async function showFrame(index) {
    if (!result?.timeline.frames[index]) return;
    const snapshot = result, request = begin("frame");
    setPending(index);
    try {
      const analysis = calculated.current.get(index) ?? await researchRequest("/research", researchBody(snapshot.form, snapshot.missionIds, snapshot.timeline.frames[index]), request.signal);
      if (request.signal.aborted) return;
      calculated.current.set(index, analysis);
      setResult({ ...snapshot, analysis, frameIndex: index });
    } catch (failure) { fail(request, failure); }
    finally { finish(request); }
  }
  function chooseFrame(index) { setPlaying(false); showFrame(index); }
  function togglePlay() {
    setPlaying(!playing);
    if (!playing && result.frameIndex === result.timeline.frames.length - 1) showFrame(0);
  }
  function openSettings() {
    setSettingsOpen(true);
    requestAnimationFrame(() => settings.current?.scrollIntoView({ block: "start" }));
  }

  // Opening the page is enough: all missions, latest settings, 3D. Later runs follow the parameter.
  useEffect(() => {
    if (!ready || !active || automatic.current === parameter) return;
    automatic.current = parameter;
    if (needsOrigin && !form.latitude) setSettingsOpen(true);
    else calculate();
  }, [ready, active, parameter]);
  useEffect(() => { if (!active) setPlaying(false); }, [active]);
  useEffect(() => {
    if (!playing || busy || !result) return;
    if (result.frameIndex >= result.timeline.frames.length - 1) { setPlaying(false); return; }
    const timer = setTimeout(() => showFrame(result.frameIndex + 1), PLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, busy, result]);
  useEffect(() => () => controller.current?.abort(), []);

  function download() {
    const url = URL.createObjectURL(new Blob([researchDownload(result)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `aquatwin-research-${mission.id}.json`;
    anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const analysis = result?.analysis, frames = result?.timeline.frames || [], frame = frames[result?.frameIndex];
  const palette = analysis && PARAMS[analysis.parameter];
  const excluded = Object.values(result?.timeline.excluded || {}).reduce((sum, count) => sum + count, 0);
  const changed = result && !busy && JSON.stringify([form, missionIds]) !== JSON.stringify([result.form, result.missionIds]);
  const maxStd = Math.max(0, ...(analysis?.predictions || []).map((p) => p.gp?.std).filter(Number.isFinite));
  const range = useMemo(() => (ownScale && !uncertainty ? periodRange(analysis, model) : null), [ownScale, uncertainty, analysis, model]);
  const depths = [...new Set((analysis?.predictions || []).map((p) => p.depth_m))].sort((a, b) => a - b);
  const selectedDepth = depths.includes(Number(depth)) ? Number(depth) : depths[Math.floor(depths.length / 2)];
  const field = (key, label, props) => <label key={key}>{label}<input type="number" step="any" required value={form[key]} onChange={(e) => update(key, e.target.value)} {...props} /></label>;
  return (
    <section className="research-panel" aria-label={trEn("Araştırma ve 4D analiz", "Research and 4D analysis")}>
      <PageIntro
        title={trEn("4D görünüm", "4D view")}
        text={trEn("Su kalitesini üç boyutta görün, dönemler arasında geçerek zamanla nasıl değiştiğini izleyin.", "See water quality in three dimensions and step through time to follow how it changes.")}
      />
      <div className="panel research-view">
        <div className="research-toolbar">
          <label>{trEn("Ne gösterilsin?", "What to show")}<select value={parameter} onChange={(e) => onParameter(e.target.value)}>{Object.entries(PARAMS).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}</select></label>
          <label>{trEn("Dönem", "Period")}<select value={form.period} onChange={(e) => { update("period", e.target.value); calculate({ period: e.target.value }); }}>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>{trEn("Gösterim", "Display")}<select value={uncertainty ? "std" : "value"} onChange={(e) => { setUncertainty(e.target.value === "std"); if (e.target.value === "std") setModel("gp"); }}><option value="value">{trEn("Tahmini değer", "Estimated value")}</option><option value="std">{trEn("Model belirsizliği", "Model uncertainty")}</option></select></label>
          <label>{trEn("Renk ölçeği", "Colour scale")}<select value={ownScale && !uncertainty ? "own" : "fixed"} disabled={uncertainty} onChange={(e) => setOwnScale(e.target.value === "own")}><option value="fixed">{trEn("Sabit ölçek", "Fixed scale")}</option><option value="own">{trEn("Bu dönem", "This period")}</option></select></label>
          {view === "2d" && depths.length > 0 && <label>{trEn("Derinlik (m)", "Depth (m)")}<select value={selectedDepth ?? ""} onChange={(e) => setDepth(e.target.value)}>{depths.map((d) => <option value={d} key={d}>{number(d)}</option>)}</select></label>}
          <div className="segmented" role="group" aria-label={trEn("Araştırma görünümü", "Research view")}>
            <button type="button" aria-pressed={view === "3d"} onClick={() => setView("3d")}>{trEn("3D görünüm", "3D view")}</button>
            <button type="button" aria-pressed={view === "2d"} onClick={() => setView("2d")}>{trEn("2D harita", "2D map")}</button>
          </div>
        </div>
        {error && <div className="notice warning" role="alert"><div><strong>{trEn("Hesaplanamadı", "Calculation failed")}</strong><p>{error} {result && trEn("Aşağıda önceki hesaplama duruyor.", "The previous calculation is still shown below.")}</p></div><button type="button" className="btn" onClick={() => calculate()}>{trEn("Yeniden dene", "Try again")}</button></div>}
        {!result && !error && <p className="research-wait" role="status">{needsOrigin && !busy
          ? trEn("Bu görev GPS konumu kullanıyor. Aşağıdaki ayarlara başlangıç noktasının enlem ve boylamını yazıp hesaplayın.", "This mission uses GPS positions. Enter the origin latitude and longitude in the settings below, then calculate.")
          : (isEnglish() ? `Preparing the 4D view from ${missionIds.length} missions…` : `${missionIds.length} görevin ölçümlerinden 4D görünüm hazırlanıyor…`)}</p>}
        {result && !analysis && <div className="research-wait"><strong>{trEn("Bu seçimde gösterilecek ölçüm yok", "No observations to show for this selection")}</strong><p>{isEnglish() ? `The selected missions contain no usable “${PARAMS[result.form.parameter].label}” observation. Choose another value above, or another mission.` : `Seçilen görevlerde kullanılabilir “${PARAMS[result.form.parameter].label}” ölçümü bulunamadı. Üstten başka bir değer veya başka bir görev seçin.`}</p><Exclusions counts={result.timeline.excluded} /></div>}
        {analysis && <div className="research-result" role="group" aria-label={trEn("Araştırma sonuçları", "Research results")} aria-busy={Boolean(busy)}>
          <div className="research-visual">
            {view === "2d" ? <SliceMap result={result} depth={selectedDepth} model={model} uncertainty={uncertainty} maxStd={maxStd} range={range} /> : <Suspense fallback={<p className="research-wait" role="status">{trEn("3D görünüm yükleniyor…", "Loading the 3D view…")}</p>}><ResearchTwin observations={analysis.observations || []} predictions={analysis.predictions || []} parameter={analysis.parameter} model={model} uncertainty={uncertainty} maxStd={maxStd} range={range} theme={theme} pond={inPond(result.form.reference_id)} /></Suspense>}
          </div>
          <aside className="research-now" aria-label={trEn("Gösterilen dönem", "Period shown")}>
            <div>
              <h2>{periodLabel(frame, result.form.period)}</h2>
              <p className="research-mean"><strong>{decimal(frame.mean, palette.digits)}</strong> {palette.unit}<small>{palette.label} · {trEn("ölçüm ortalaması", "mean of observations")}</small></p>
            </div>
            <dl>
              <div><dt>{trEn("En düşük", "Lowest")}</dt><dd>{decimal(frame.min, palette.digits)} {palette.unit}</dd></div>
              <div><dt>{trEn("En yüksek", "Highest")}</dt><dd>{decimal(frame.max, palette.digits)} {palette.unit}</dd></div>
              <div><dt>{trEn("Ölçüm", "Observations")}</dt><dd>{frame.count}</dd></div>
            </dl>
            <div className="research-key">
              <ColorScale
                title={uncertainty ? trEn("Model belirsizliği (GP σ), bu döneme göre", "Model uncertainty (GP σ), for this period") : palette.label}
                unit={palette.unit}
                min={uncertainty ? 0 : range ? range[0] : palette.min}
                max={uncertainty ? maxStd : range ? range[1] : palette.max}
                colors={legendStops(analysis.parameter)}
              />
              {range && <p className="warning-text">{trEn("Renkler yalnız bu dönem içindir; başka dönemle karşılaştırmayın.", "Colours apply to this period only; do not compare them with another period.")}</p>}
              <p>● {trEn("Ölçüm", "Observation")}<br />▧ {uncertainty ? trEn("GP standart sapması", "GP standard deviation") : model === "gp" ? trEn("GP model tahmini", "GP model estimate") : trEn("IDW tahmini", "IDW estimate")}</p>
            </div>
          </aside>
          <Timeline frames={frames} period={result.form.period} parameter={analysis.parameter} swatches={!range} selected={pending ?? result.frameIndex} waiting={Boolean(busy)} onSelect={chooseFrame} playing={playing} onPlay={togglePlay} />
          <div className="research-scope">
            <p><b>{analysis.source === "simulated" ? trEn("Sentetik veri.", "Synthetic data.") : trEn("Cihaz verisi.", "Device data.")}</b> {count(result.missionIds.length, "görev", "mission")}, {count(frames.length, "dönem", "period")}, {count(frames.reduce((sum, item) => sum + item.count, 0), "ölçüm", "observation")}.{excluded > 0 && (isEnglish() ? ` ${excluded} records are outside this selection.` : ` ${excluded} kayıt bu seçimin dışında kaldı.`)} {trEn("Her dönem yalnız kendi ölçümleriyle hesaplanır; aradaki boş tarihler doldurulmaz.", "Each period is calculated from its own observations only; gaps between dates are not filled.")}</p>
            {changed && <p className="warning-text" role="status">{trEn("Ayarlar veya görev listesi değişti. Görünümü güncellemek için yeniden hesaplayın.", "The settings or the mission list changed. Recalculate to update the view.")}</p>}
            {!changed && !busy && records.length > known && <p className="warning-text" role="status">{trEn("Bu hesaptan sonra yeni ölçüm geldi. Görmek için yeniden hesaplayın.", "New measurements arrived after this calculation. Recalculate to include them.")}</p>}
            <div className="research-actions">
              <button type="button" className="btn small" disabled={busy === "all"} onClick={() => calculate()}><RefreshCw size={16} />{trEn("Yeniden hesapla", "Recalculate")}</button>
              <button type="button" className="btn small" onClick={openSettings}><Settings2 size={16} />{trEn("Görevleri ve ayarları değiştir", "Change missions and settings")}</button>
              <button type="button" className="btn small" onClick={download}><Download size={16} />{trEn("Araştırma JSON indir", "Download research JSON")}</button>
            </div>
          </div>
        </div>}
      </div>

      <div className="fold-list">
        {analysis && <>
          <Fold title={trEn("Zaman grafiği ve dönem istatistikleri", "Trend chart and period statistics")} hint={count(frames.length, "dönem", "period")}>
            {frames.length > 1 && <TrendChart frames={frames} selected={result.frameIndex} unit={palette.unit} />}
            <p className="caption">{trEn("Yalnız ölçüm bulunan UTC dönemleri gösterilir. Çizgi dönem ortalamalarını bağlar; aradaki tarihler için veri üretilmez.", "Only UTC periods containing observations are shown. The line connects period means; no data is generated for the dates between them.")}</p>
            <div className="research-scroll"><table><caption>{trEn("Seçilen parametrenin UTC dönem özetleri (", "UTC period summaries for the selected parameter (")}{palette.unit || trEn("birimsiz", "dimensionless")})</caption><thead><tr><th>{trEn("Dönem", "Period")}</th><th>{trEn("Ölçüm", "Observations")}</th><th>{trEn("Ortalama", "Mean")}</th><th>{trEn("Min–maks", "Min–max")}</th><th>{trEn("Örnek SD", "Sample SD")}</th></tr></thead><tbody>{frames.map((item, i) => <tr key={item.start} className={i === result.frameIndex ? "row-selected" : ""}><td><button type="button" className="research-text-button" title={`${stamp(item.start)} – ${stamp(item.end)} UTC`} onClick={() => chooseFrame(i)}>{periodLabel(item, result.form.period)}</button></td><td>{item.count}</td><td>{number(item.mean)}</td><td>{number(item.min)}–{number(item.max)}</td><td>{number(item.std)}</td></tr>)}</tbody></table></div>
          </Fold>
          <Fold title={trEn("Tahminler ne kadar tutuyor?", "How well do the estimates fit?")} hint={Number.isFinite(analysis.validation?.gp?.rmse) ? `${trEn("GP hatası", "GP error")} ${number(analysis.validation.gp.rmse, 2)} ${palette.unit}` : trEn("ölçüm yetersiz", "not enough observations")}>
            <p>{trEn("Her istasyon sırayla gizlenir ve kalan istasyonlardan tahmin edilir. Hata küçükse model bu veriye iyi uyuyor demektir. Bu, sahada yapılmış bağımsız bir doğrulama değildir.", "Each station is hidden in turn and estimated from the others. A small error means the model fits this data well. It is not an independent field validation.")}</p>
            <div className="research-scroll"><table><caption>{trEn("İstasyon dışarıda bırakmalı model karşılaştırması", "Leave-one-station-out model comparison")}</caption><thead><tr><th>Model</th><th>RMSE</th><th>MAE</th><th>{trEn("Değerlendirilen / toplam", "Evaluated / total")}</th><th>{trEn("Nominal %95 aralık kapsaması", "Nominal 95% interval coverage")}</th></tr></thead><tbody>{["idw", "gp"].map((key) => { const metric = analysis.validation?.[key] || {}; return <tr key={key}><th>{key === "gp" ? "Gaussian Process" : "IDW"}</th><td>{number(metric.rmse)} {palette.unit}</td><td>{number(metric.mae)} {palette.unit}</td><td>{metric.evaluated ?? 0} / {metric.total ?? 0}</td><td>{key === "gp" && Number.isFinite(metric.coverage95) ? `${number(metric.coverage95 * 100, 1)}%` : "—"}</td></tr>; })}</tbody></table></div>
            <label className="research-model">{trEn("Görselde kullanılan model", "Model used in the picture")}<select value={model} onChange={(e) => { setModel(e.target.value); if (e.target.value !== "gp") setUncertainty(false); }}><option value="gp">Gaussian Process (GP)</option><option value="idw">IDW</option></select></label>
          </Fold>
          <Fold title={trEn("Bir sonraki ölçüm nereden alınabilir?", "Where could the next sample be taken?")} hint={count((analysis.recommendations || []).length, "öneri", "suggestion")}>
            <p>{trEn("Model belirsizliğini en çok azaltması beklenen noktalar üstte yer alır. Öneriler güvenli rota veya görev onayı değildir.", "Points expected to reduce model uncertainty the most are listed first. Suggestions do not confirm a safe route or approve a mission.")}</p>
            {(analysis.recommendations || []).length ? <div className="research-scroll"><table><caption>{trEn("Beklenen varyans azalmasına göre aday konum ve derinlik", "Candidate positions and depths ranked by expected variance reduction")}</caption><thead><tr><th>{trEn("Sıra", "Rank")}</th><th>{trEn("Doğu (m)", "East (m)")}</th><th>{trEn("Kuzey (m)", "North (m)")}</th><th>{trEn("Derinlik (m)", "Depth (m)")}</th><th>{trEn("Model standart sapması", "Model SD")}</th><th>{trEn("Skor", "Score")}</th></tr></thead><tbody>{analysis.recommendations.map((p, i) => <tr key={i}><td>{p.rank ?? i + 1}</td><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.std)}</td><td>{number(p.score, 6)}</td></tr>)}</tbody></table></div> : <p>{trEn("Bu kapsamda önerilebilir destekli aday yok.", "No supported candidates can be recommended for this selection.")}</p>}
          </Fold>
          <Fold title={trEn("Modele uymayan ölçümler", "Observations that do not fit the model")} hint={count((analysis.anomalies || []).length, "kayıt", "record")}>
            <p>{trEn("Buradaki kayıtlar incelenmesi gereken adaylardır; çevresel olay veya sensör arızası tanısı değildir.", "Records listed here are candidates for review, not diagnoses of environmental events or sensor faults.")}</p>
            {(analysis.anomalies || []).length ? <div className="research-scroll"><table><caption>{trEn("Standartlaştırılmış çapraz doğrulama kalıntıları", "Standardised cross-validation residuals")}</caption><thead><tr><th>{trEn("Ölçüm", "Observation")}</th><th>{trEn("İstasyon", "Station")}</th><th>{trEn("z skoru", "z score")}</th><th>{trEn("Neden", "Reason")}</th></tr></thead><tbody>{analysis.anomalies.map((p, i) => <tr key={p.measurement_id || i}><td><code>{p.measurement_id}</code></td><td>{p.station_id}</td><td>{number(p.z_score)}</td><td>{researchExplanation(p.reason)}</td></tr>)}</tbody></table></div> : <p>{trEn("Bu hesaplamada model uyumsuzluğu adayı bulunmadı.", "No model discrepancy candidates were found in this calculation.")}</p>}
          </Fold>
          <Fold title={trEn("Sayısal tablolar", "Numerical tables")} hint={`${count((analysis.observations || []).length, "ölçüm", "observation")}, ${count((analysis.predictions || []).length, "tahmin", "estimate")}`}>
            <div className="research-scroll research-tall"><table><caption>{trEn("Bu dönemde kullanılan ölçümler", "Observations used in this period")}</caption><thead><tr><th>{trEn("İstasyon", "Station")}</th><th>{trEn("UTC zaman", "UTC time")}</th><th>{trEn("Doğu / kuzey (m)", "East / north (m)")}</th><th>{trEn("Gerçek derinlik (m)", "Actual depth (m)")}</th><th>{trEn("Ölçüm", "Observation")}</th></tr></thead><tbody>{(analysis.observations || []).map((o) => <tr key={o.id}><td>{o.station_id}</td><td>{stamp(o.measured_at)}</td><td>{number(o.x_m)} / {number(o.north_m)}</td><td>{number(o.depth_m)}</td><td>{number(o.value)} {palette.unit}</td></tr>)}</tbody></table></div>
            <div className="research-scroll research-tall"><table><caption>{trEn("Sayısal IDW / GP tahminleri ve koşullu model belirsizliği (", "Numerical IDW / GP estimates and conditional model uncertainty (")}{palette.unit || trEn("birimsiz", "dimensionless")})</caption><thead><tr><th>{trEn("Doğu (m)", "East (m)")}</th><th>{trEn("Kuzey (m)", "North (m)")}</th><th>{trEn("Derinlik (m)", "Depth (m)")}</th><th>IDW</th><th>GP</th><th>GP σ</th><th>{trEn("GP nominal %95 aralığı", "GP nominal 95% interval")}</th></tr></thead><tbody>{(analysis.predictions || []).map((p, i) => <tr key={i}><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.idw?.value)}</td><td>{number(p.gp?.value)}</td><td>{number(p.gp?.std)}</td><td>{number(p.gp?.lower95)}–{number(p.gp?.upper95)}</td></tr>)}</tbody></table></div>
          </Fold>
        </>}
        <div ref={settings} className="research-settings">
          <Fold title={trEn("Görevler ve model ayarları", "Missions and model settings")} hint={`${count(missionIds.length, "görev", "mission")} ${trEn("seçili", "selected")}`} open={settingsOpen} onToggle={(e) => { if (e.target === e.currentTarget) setSettingsOpen(e.currentTarget.open); }}>
            <form onInvalidCapture={revealInvalid} onSubmit={(event) => { event.preventDefault(); calculate(); }}>
              <fieldset disabled={busy === "all"} className="research-group">
                <legend>{trEn("Hangi görevler dahil?", "Which missions are included?")}</legend>
                <p className="caption">{trEn("Yalnız aynı kaynak türündeki görevler birlikte hesaplanır; en çok 24 görev seçilebilir.", "Only missions of the same source type are calculated together; up to 24 can be selected.")}{eligible.length > 24 && trEn(" Başlangıçta en yeni 24 görev seçilidir.", " The newest 24 are selected at first.")}</p>
                <div className="research-actions"><button type="button" className="btn small" onClick={() => setPicked(defaultMissionIds(mission, missions, 24, false))}>{eligible.length > 24 ? trEn("En yeni 24 görev", "Newest 24 missions") : trEn("Tüm görevler", "All missions")}</button><button type="button" className="btn small" onClick={() => setPicked([mission.id])}>{trEn("Yalnız bu görev", "This mission only")}</button></div>
                <div className="research-missions">{eligible.map((item) => <label key={item.id}><input type="checkbox" checked={missionIds.includes(item.id)} disabled={!missionIds.includes(item.id) && missionIds.length >= 24} onChange={(e) => setPicked(e.target.checked ? [...missionIds, item.id] : missionIds.filter((id) => id !== item.id))} />{displayMissionName(item.name)}</label>)}</div>
              </fieldset>
              <fieldset disabled={busy === "all"} className="research-fields">
                <legend>{trEn("Tarih aralığı (boş bırakırsanız hepsi)", "Date range (leave blank for all)")}</legend>
                <label>{trEn("Araştırma başlangıcı (yerel)", "Research start (local time)")}<input type="datetime-local" value={form.start} onChange={(e) => update("start", e.target.value)} /></label>
                <label>{trEn("Araştırma bitişi (yerel)", "Research end (local time)")}<input type="datetime-local" value={form.end} onChange={(e) => update("end", e.target.value)} /></label>
              </fieldset>
              <fieldset disabled={busy === "all"} className="research-fields">
                <legend>{trEn("Konum ve model", "Position and model")}</legend>
                <label>{trEn("Araştırma koordinat referansı", "Research coordinate reference")}<input maxLength="120" required value={form.reference_id} onChange={(e) => update("reference_id", e.target.value)} /></label>
                {needsOrigin && <>{field("latitude", trEn("Orijin enlemi (WGS84)", "Origin latitude (WGS84)"), { min: -90, max: 90 })}{field("longitude", trEn("Orijin boylamı (WGS84)", "Origin longitude (WGS84)"), { min: -180, max: 180 })}</>}
                {field("gp_length_m", trEn("GP uzunluk ölçeği (m)", "GP length scale (m)"), { min: 0.001 })}
                {field("gp_noise", trEn("GP normalize gürültü SD", "GP normalised noise SD"), { min: 0.000001 })}
                {field("radius_m", trEn("Destek yarıçapı (m)", "Support radius (m)"), { min: 0.001, max: 100000 })}
                {field("depth_scale", trEn("Derinlik mesafe çarpanı", "Depth distance multiplier"), { min: 0.001, max: 100 })}
                {field("power", trEn("IDW kuvveti", "IDW power"), { min: 1, max: 4 })}
              </fieldset>
              <fieldset disabled={busy === "all"} className="research-fields">
                <legend>{inPond(form.reference_id) ? trEn("Göletin içinde hesaplanan alan · 5 m aralık, 3 derinlik", "Area calculated inside the pond · 5 m spacing, 3 depths") : trEn("Hesaplanan kutu · 7 × 7 × 3 nokta", "Calculated box · 7 × 7 × 3 points")}</legend>
                {[["xmin", trEn("Doğu alt sınırı (m)", "East minimum (m)")], ["xmax", trEn("Doğu üst sınırı (m)", "East maximum (m)")], ["ymin", trEn("Kuzey alt sınırı (m)", "North minimum (m)")], ["ymax", trEn("Kuzey üst sınırı (m)", "North maximum (m)")], ["dmin", trEn("En sığ derinlik (m)", "Minimum depth (m)")], ["dmax", trEn("En derin derinlik (m)", "Maximum depth (m)")]].map(([key, label]) => field(key, label))}
              </fieldset>
              <p className="caption">{trEn("Kutu gölet kıyısı veya batimetri değildir; gölet modelindeki kıyı uydu görüntüsünden yaklaşıktır, dip temsilîdir. Başlangıç noktasını, referansı ve ölçüm sınırlarını siz doğrulamalısınız.", "The box does not represent the pond shoreline or bathymetry; in the pond model the shore is approximated from a satellite image and the bed is illustrative. The origin, reference and sampling limits require your verification.")}</p>
              <div className="research-actions">
                <button className="btn primary" disabled={busy === "all" || !missionIds.length}>{busy === "all" ? trEn("Araştırma hesaplanıyor…", "Research running…") : trEn("Araştırmayı hesapla", "Run research")}</button>
                <button type="button" className="btn" disabled={busy === "all"} onClick={() => { setDraft(AUTOMATIC); setPicked(null); }}>{trEn("Varsayılan ayarlar", "Default settings")}</button>
              </div>
            </form>
          </Fold>
        </div>
        <Fold title={trEn("Bu görünüm nasıl okunur, sınırları neler?", "How to read this view, and its limits")}>
          <ul>
            <li>{trEn("Küreler kayıtlı ölçümler, renkli kutular modelin tahminidir. Yakında ölçüm yoksa kutu çizilmez.", "Spheres are the stored observations; coloured boxes are model estimates. No box is drawn where there is no observation nearby.")}</li>
            <li>{trEn("Gölet derinliğine göre çok geniştir; bu yüzden 3D görünümde derinlik büyütülür ve katsayısı resmin üzerinde yazar. Gölet modelinde kıyı uydu görüntüsünden yaklaşık, dip temsilîdir; diğer konum sistemlerinde kıyı çizilmez.", "A pond is far wider than it is deep, so the 3D view enlarges depth and states the factor on the picture. In the pond model the shore is approximated from a satellite image and the bed is illustrative; other coordinate references show no shore.")}</li>
            <li>{trEn("Renk sınırları dönemler arasında sabittir; böylece aylar karşılaştırılabilir. Aralık dışı değerler uç renge kırpılır.", "Colour limits stay fixed between periods, so months can be compared. Out-of-range values use the endpoint colour.")}</li>
            <li>{trEn("GP aralıkları seçilen model varsayımlarına bağlıdır; saha verisiyle kalibre edilmiş güven aralığı değildir.", "GP intervals depend on the selected model assumptions and have not been calibrated against field data.")}</li>
          </ul>
          {result && <>
            <h3>{trEn("Hesaba alınmayan kayıtlar", "Records left out")}</h3>
            <Exclusions counts={result.timeline.excluded} />
            <h3>{trEn("Yöntem sınırları", "Method limits")}</h3>
            <ul className="research-limits">{[...new Set([...(analysis?.limits || []), ...(result.timeline.limits || [])])].map((limit) => <li key={limit}>{researchExplanation(limit)}</li>)}</ul>
          </>}
        </Fold>
      </div>
    </section>
  );
}
