import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { PARAMS, dataColor, legendStops } from "./model.js";
import { CIVIDIS } from "./palettes.js";
import { RESEARCH_DEFAULTS, researchBody, researchSelection, researchRequest, researchDownload, slicePredictions } from "./research.js";
import "./research.css";

const ResearchTwin = lazy(() => import("./ResearchTwin.jsx"));
const number = (value, digits = 3) => Number.isFinite(value) ? value.toLocaleString("tr-TR", { maximumFractionDigits: digits }) : "—";
const stamp = (value) => new Date(value).toLocaleString("tr-TR", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const periods = { day: "Gün", week: "Hafta", month: "Ay", season: "Çeyrek (3 ay)", year: "Yıl" };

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
      <svg viewBox="0 0 650 365" role="img" aria-label={`${uncertainty ? "GP standart sapma" : "Su kalitesi"} 2D derinlik haritası`}>
        <rect x={left} y={top} width={width} height={height} fill="var(--surface-alt)" stroke="var(--line)" />
        {cells.map((p, index) => {
          const estimate = p[model];
          const value = uncertainty ? p.gp?.std : estimate?.value;
          if (!Number.isFinite(value)) return null;
          const fill = uncertainty ? CIVIDIS[Math.round((maxStd ? value / maxStd : 0) * 255)] : dataColor(value, analysis.parameter);
          const x1 = Math.max(left, x(p.x_m) - width / 12), x2 = Math.min(left + width, x(p.x_m) + width / 12);
          const y1 = Math.max(top, y(p.north_m) - height / 12), y2 = Math.min(top + height, y(p.north_m) + height / 12);
          return <rect key={index} x={x1} y={y1} width={x2 - x1} height={y2 - y1} fill={fill} opacity="0.88"><title>{`Tahmin · doğu ${number(p.x_m)} m, kuzey ${number(p.north_m)} m, derinlik ${number(p.depth_m)} m · ${uncertainty ? "GP σ" : model.toUpperCase()} ${number(value)} ${PARAMS[analysis.parameter].unit}`}</title></rect>;
        })}
        {observations.map((o) => <g key={o.id}><circle cx={x(o.x_m)} cy={y(o.north_m)} r="5" fill="var(--surface)" stroke="var(--text)" strokeWidth="2"><title>{`Ölçüm ${o.station_id} · ${number(o.value)} ${PARAMS[analysis.parameter].unit} · gerçek derinlik ${number(o.depth_m)} m`}</title></circle></g>)}
        {[0, 0.5, 1].map((t) => <g key={t} fill="var(--text)" fontSize="12"><text x={left + t * width} y="340" textAnchor="middle">{number(xmin + t * (xmax - xmin), 1)}</text><text x="52" y={top + height - t * height + 4} textAnchor="end">{number(ymin + t * (ymax - ymin), 1)}</text></g>)}
        <text x="340" y="362" fill="var(--text)" textAnchor="middle" fontSize="12">Doğu / x (m)</text>
        <text transform="translate(13 174) rotate(-90)" fill="var(--text)" textAnchor="middle" fontSize="12">Kuzey (m)</text>
      </svg>
      <div className="research-colorbar" style={{ background: `linear-gradient(to right, ${colors.join(",")})` }} aria-hidden="true" />
      <figcaption>{uncertainty ? `GP model standart sapması: 0–${number(maxStd)} ${PARAMS[analysis.parameter].unit}. Ölçek bu dilime aittir.` : `${PARAMS[analysis.parameter].label}: ${PARAMS[analysis.parameter].min}–${PARAMS[analysis.parameter].max} ${PARAMS[analysis.parameter].unit}. Renk sınırları sabittir; aralık dışı değerler uç renge kırpılır.`} Daireler ölçüm, renkli hücreler model tahminidir. Boş hücre destek yok demektir. Ölçümler ±{number(band)} m derinlik bandında gösterilir.</figcaption>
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
      <h3>4D zaman çizelgesi</h3>
      <p>Her dönem ayrı bir alan hesabıdır. Yalnız ölçüm bulunan UTC dönemleri gösterilir; aradaki boş tarihler için veri üretilmez. Çizgi dönem ortalamalarını bağlar.</p>
      {valid.length > 0 && <svg viewBox="0 0 640 185" role="img" aria-label="Dönemlere göre ölçüm ortalaması">
        <line x1="50" y1="150" x2="600" y2="150" stroke="var(--line)" />
        <polyline points={frames.map((frame, i) => Number.isFinite(frame.mean) ? `${x(i)},${y(frame.mean)}` : "").join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" />
        {frames.map((frame, i) => Number.isFinite(frame.mean) && <circle key={frame.start} cx={x(i)} cy={y(frame.mean)} r={i === selected ? 6 : 4} fill="var(--accent)"><title>{`${frame.start}–${frame.end} · ortalama ${number(frame.mean)} ${unit} · ${frame.count} ölçüm`}</title></circle>)}
        <text x="5" y="25" fill="var(--text)" fontSize="12">{number(max)}</text><text x="5" y="150" fill="var(--text)" fontSize="12">{number(min)}</text>
        <text x="50" y="178" fill="var(--text)" fontSize="12">{frames[0]?.start.slice(0, 10)}</text><text x="600" y="178" textAnchor="end" fill="var(--text)" fontSize="12">{frames.at(-1)?.start.slice(0, 10)}</text>
      </svg>}
      <label>Tarihsel dönem
        <input type="range" min="0" max={Math.max(0, frames.length - 1)} step="1" value={selected} disabled={busy || frames.length < 2} onChange={(event) => onSelect(Number(event.target.value))} />
      </label>
      <div className="research-actions">
        <button type="button" className="btn" disabled={busy || selected <= 0} onClick={() => onSelect(selected - 1)}>Önceki dönem</button>
        <button type="button" className="btn" disabled={busy || selected >= frames.length - 1} onClick={() => onSelect(selected + 1)}>Sonraki dönem</button>
        <span role="status">{frames.length ? `${selected + 1}/${frames.length} · ${stamp(frames[selected].start)} UTC` : "Ölçüm bulunan dönem yok"}</span>
      </div>
      <details><summary>Dönem istatistikleri</summary><div className="research-scroll"><table><caption>Seçilen parametrenin UTC dönem özetleri ({unit || "birimsiz"})</caption><thead><tr><th>Dönem başlangıcı</th><th>Ölçüm</th><th>Ortalama</th><th>Min–maks</th><th>Örnek SD</th></tr></thead><tbody>{frames.map((frame, i) => <tr key={frame.start}><td><button className="research-text-button" disabled={busy} onClick={() => onSelect(i)}>{stamp(frame.start)} UTC</button></td><td>{frame.count}</td><td>{number(frame.mean)}</td><td>{number(frame.min)}–{number(frame.max)}</td><td>{number(frame.std)}</td></tr>)}</tbody></table></div></details>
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
    ? `${analysis.settings.start ? stamp(analysis.settings.start) : "Açık başlangıç"}–${analysis.settings.end ? stamp(analysis.settings.end) : "açık bitiş"} UTC`
    : "Bütün seçili zaman aralığı";
  const depths = [...new Set((analysis?.predictions || []).map((p) => p.depth_m))].sort((a, b) => a - b);
  const selectedDepth = depths.includes(Number(depth)) ? Number(depth) : depths[Math.floor(depths.length / 2)];
  return (
    <section className="panel research-panel" aria-label="Araştırma ve 4D analiz">
      <span className="eyebrow">AquaTwin · mekânsal araştırma</span>
      <h2>Araştırma ve 4D analiz</h2>
      <p>IDW ve Gaussian Process (GP) aynı kayıtlarla karşılaştırılır. GP aralıkları seçilen model varsayımlarına bağlıdır; saha verisiyle kalibre edilmiş güven aralığı değildir.</p>
      <p className="notice info"><strong>{mission.source === "device" ? "CİHAZ KAYNAĞI" : "SENTETİK KAYNAK · saha ölçümü değil"}</strong> · Ölçümler, model tahminleri ve model belirsizliği ayrı gösterilir.</p>
      <form onSubmit={calculate}>
        <fieldset disabled={busy} className="research-fields">
          <legend>Veri ve model seçimi</legend>
          <label>Araştırma parametresi<select value={form.parameter} onChange={(e) => update("parameter", e.target.value)}>{Object.entries(PARAMS).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}</select></label>
          <label>Araştırma koordinat referansı<input maxLength="120" required value={form.reference_id} onChange={(e) => { referenceTouched.current = true; update("reference_id", e.target.value); }} /></label>
          <label>Dönem<select value={form.period} onChange={(e) => update("period", e.target.value)}>{Object.entries(periods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Araştırma başlangıcı (yerel)<input type="datetime-local" value={form.start} onChange={(e) => update("start", e.target.value)} /></label>
          <label>Araştırma bitişi (yerel)<input type="datetime-local" value={form.end} onChange={(e) => update("end", e.target.value)} /></label>
          <label>GP uzunluk ölçeği (m)<input type="number" step="any" min="0.001" required value={form.gp_length_m} onChange={(e) => update("gp_length_m", e.target.value)} /></label>
          <label>GP normalize gürültü SD<input type="number" step="any" min="0.000001" required value={form.gp_noise} onChange={(e) => update("gp_noise", e.target.value)} /></label>
          <label>Destek yarıçapı (m)<input type="number" step="any" min="0.001" max="100000" required value={form.radius_m} onChange={(e) => update("radius_m", e.target.value)} /></label>
          <label>Derinlik mesafe çarpanı<input type="number" step="any" min="0.001" max="100" required value={form.depth_scale} onChange={(e) => update("depth_scale", e.target.value)} /></label>
          <label>IDW kuvveti<input type="number" step="any" min="1" max="4" required value={form.power} onChange={(e) => update("power", e.target.value)} /></label>
          {form.reference_id.trim() === "wgs84-enu-v1" && <><label>Orijin enlemi (WGS84)<input type="number" step="any" min="-90" max="90" required value={form.latitude} onChange={(e) => update("latitude", e.target.value)} /></label><label>Orijin boylamı (WGS84)<input type="number" step="any" min="-180" max="180" required value={form.longitude} onChange={(e) => update("longitude", e.target.value)} /></label></>}
        </fieldset>
        <details className="research-scope"><summary>Araştırmaya dahil edilen görevler ({missionIds.length}/24)</summary><p>Aynı kaynak türündeki görevleri açıkça seçin. Farklı kaynaklar birleştirilmez. Her zaman dilimi kendi ölçümleriyle hesaplanır.</p><div className="research-actions"><button type="button" className="btn" disabled={busy || eligible.length > 24} onClick={() => setMissionIds(eligible.map((item) => item.id))}>Listelenen {eligible.length} görevi seç</button><button type="button" className="btn" disabled={busy} onClick={() => setMissionIds([mission.id])}>Yalnız bu görev</button></div>{eligible.length > 24 && <p>En çok 24 görev seçilebilir; ilgili görevleri aşağıdan tek tek işaretleyin.</p>}<div className="research-missions">{eligible.map((item) => <label key={item.id}><input type="checkbox" checked={missionIds.includes(item.id)} disabled={busy || (!missionIds.includes(item.id) && missionIds.length >= 24)} onChange={(e) => setMissionIds((old) => e.target.checked ? [...old, item.id] : old.filter((id) => id !== item.id))} />{item.name}</label>)}</div></details>
        <details className="research-scope"><summary>3D sorgu ızgarası · 7 × 7 × 3</summary><fieldset disabled={busy} className="research-fields"><legend>Yerel metre sınırları</legend>{[["xmin", "Doğu alt sınırı (m)"], ["xmax", "Doğu üst sınırı (m)"], ["ymin", "Kuzey alt sınırı (m)"], ["ymax", "Kuzey üst sınırı (m)"], ["dmin", "En sığ derinlik (m)"], ["dmax", "En derin derinlik (m)"]].map(([key, label]) => <label key={key}>{label}<input type="number" step="any" required value={form[key]} onChange={(e) => update(key, e.target.value)} /></label>)}</fieldset><p>Sorgu kutusu gölet kıyısı veya batimetri değildir. Orijin, referans ve fiziksel örnekleme sınırları kullanıcı tarafından doğrulanmalı.</p></details>
        <p>İlk hesaplamada seçilen aralığın son dolu dönemi açılır. Zaman çizelgesinden önceki dönemlere geçebilirsiniz.</p>
        <button className="btn primary" disabled={busy || !missionIds.length}>{busy ? "Araştırma hesaplanıyor…" : "Araştırmayı hesapla"}</button>
      </form>
      {error && <p className="notice warning" role="alert">{error} Önceki hesaplama varsa korunur.</p>}
      {busy && <p role="status">Sunucuda model ve çapraz doğrulama hesaplanıyor…</p>}
      {analysis && <div className="research-result" aria-label="Araştırma sonuçları">
        <div className="research-result-heading"><h3>{PARAMS[analysis.parameter].label} · {analysis.source === "simulated" ? "Sentetik analiz" : "Cihaz verisi analizi"}</h3><button className="btn" onClick={download}>Araştırma JSON indir</button></div>
        <p><strong>Hesaplama kapsamı:</strong> {result.missionIds.length} görev · {analysis.observations?.length || 0} geçerli gözlem · referans <code>{analysis.reference_id}</code> · {timeScope}. Form değişiklikleri bu sonucu değiştirmez; yeniden hesaplayın.</p>
        <p>GP uzunluğu {number(Number(result.form.gp_length_m))} m · normalize gürültü SD {number(Number(result.form.gp_noise))} · destek {number(Number(result.form.radius_m))} m · derinlik çarpanı {number(Number(result.form.depth_scale))}.</p>
        <div className="research-scroll"><table><caption>İstasyon dışarıda bırakmalı model karşılaştırması</caption><thead><tr><th>Model</th><th>RMSE</th><th>MAE</th><th>Değerlendirilen / toplam</th><th>Nominal %95 aralık kapsaması</th></tr></thead><tbody>{["idw", "gp"].map((key) => { const metric = analysis.validation?.[key] || {}; return <tr key={key}><th>{key === "gp" ? "Gaussian Process" : "IDW"}</th><td>{number(metric.rmse)} {PARAMS[analysis.parameter].unit}</td><td>{number(metric.mae)} {PARAMS[analysis.parameter].unit}</td><td>{metric.evaluated ?? 0} / {metric.total ?? 0}</td><td>{key === "gp" && Number.isFinite(metric.coverage95) ? `${number(metric.coverage95 * 100, 1)}%` : "—"}</td></tr>; })}</tbody></table></div>
        <p>Karşılaştırma seçili veri üzerinde istasyon dışarıda bırakılarak yapılır. Kapsama oranı deneysel bir kontroldür; bağımsız saha doğrulaması değildir.</p>
        <Trend frames={result.timeline.frames} selected={result.frameIndex} onSelect={chooseFrame} busy={busy} unit={PARAMS[analysis.parameter].unit} />
        {!(analysis.observations || []).length && <p className="notice info">Bu dönemde seçilen parametre, kalite ve koordinat koşullarını sağlayan ölçüm yok.</p>}
        <div className="research-actions"><div role="group" aria-label="Araştırma görünümü"><button className="btn" aria-pressed={view === "2d"} onClick={() => setView("2d")}>2D derinlik dilimi</button><button className="btn" aria-pressed={view === "3d"} onClick={() => setView("3d")}>3D araştırma hacmi</button></div><label>Görsel model<select value={model} onChange={(e) => { setModel(e.target.value); if (e.target.value !== "gp") setUncertainty(false); }}><option value="gp">Gaussian Process</option><option value="idw">IDW</option></select></label><label>Gösterim<select value={uncertainty ? "std" : "value"} onChange={(e) => { setUncertainty(e.target.value === "std"); if (e.target.value === "std") setModel("gp"); }}><option value="value">Parametre tahmini</option><option value="std">GP model standart sapması</option></select></label>{view === "2d" && <label>Araştırma dilim derinliği (m)<select value={selectedDepth ?? ""} onChange={(e) => setDepth(e.target.value)}>{depths.map((d) => <option value={d} key={d}>{number(d)}</option>)}</select></label>}</div>
        {view === "2d" ? <SliceMap result={result} depth={selectedDepth} model={model} uncertainty={uncertainty} /> : <Suspense fallback={<p>3D araştırma görünümü yükleniyor…</p>}><ResearchTwin observations={analysis.observations || []} predictions={analysis.predictions || []} parameter={analysis.parameter} model={model} uncertainty={uncertainty} theme={theme} /></Suspense>}
        <h3>Sonraki örnekleme için model önerileri</h3><p>Adaylar, sorgu ızgarasında beklenen model varyansı azalmasına göre sıralanır. Öneriler fiziksel görev veya güvenli rota onayı değildir.</p>
        {(analysis.recommendations || []).length ? <div className="research-scroll"><table><caption>Beklenen varyans azalmasına göre aday konum ve derinlik</caption><thead><tr><th>Sıra</th><th>Doğu (m)</th><th>Kuzey (m)</th><th>Derinlik (m)</th><th>Model SD</th><th>Skor</th></tr></thead><tbody>{analysis.recommendations.map((p, i) => <tr key={i}><td>{p.rank ?? i + 1}</td><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.std)}</td><td>{number(p.score, 6)}</td></tr>)}</tbody></table></div> : <p>Bu kapsamda önerilebilir destekli aday yok.</p>}
        <h3>Model uyumsuzluğu adayları</h3><p>İstasyon dışarıda bırakmalı tahminle uyuşmayan kayıtlar inceleme adayıdır; çevresel olay veya sensör arızası tanısı değildir.</p>
        {(analysis.anomalies || []).length ? <div className="research-scroll"><table><caption>Standartlaştırılmış çapraz doğrulama kalıntıları</caption><thead><tr><th>Ölçüm</th><th>İstasyon</th><th>z skoru</th><th>Neden</th></tr></thead><tbody>{analysis.anomalies.map((p, i) => <tr key={p.measurement_id || i}><td><code>{p.measurement_id}</code></td><td>{p.station_id}</td><td>{number(p.z_score)}</td><td>{p.reason}</td></tr>)}</tbody></table></div> : <p>Bu hesaplamada model uyumsuzluğu adayı bulunmadı.</p>}
        <details><summary>Analiz sınırları ve dışlanan kayıtlar</summary><dl className="research-exclusions">{Object.entries(analysis.excluded || {}).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl><ul>{[...new Set([...(analysis.limits || []), ...(result.timeline.limits || [])])].map((limit) => <li key={limit}>{limit}</li>)}</ul></details>
        <details><summary>Analizde kullanılan ölçümler</summary><div className="research-scroll"><table><caption>Saklanan gözlem kayıtları</caption><thead><tr><th>İstasyon</th><th>UTC zaman</th><th>Doğu / kuzey (m)</th><th>Gerçek derinlik (m)</th><th>Ölçüm</th></tr></thead><tbody>{(analysis.observations || []).map((o) => <tr key={o.id}><td>{o.station_id}</td><td>{stamp(o.measured_at)}</td><td>{number(o.x_m)} / {number(o.north_m)}</td><td>{number(o.depth_m)}</td><td>{number(o.value)} {PARAMS[analysis.parameter].unit}</td></tr>)}</tbody></table></div></details>
        <details><summary>Sorgu noktası tahminleri</summary><div className="research-scroll"><table><caption>Sayısal IDW / GP tahminleri ve koşullu model belirsizliği ({PARAMS[analysis.parameter].unit || "birimsiz"})</caption><thead><tr><th>Doğu (m)</th><th>Kuzey (m)</th><th>Derinlik (m)</th><th>IDW</th><th>GP</th><th>GP σ</th><th>GP nominal %95 aralığı</th></tr></thead><tbody>{(analysis.predictions || []).map((p, i) => <tr key={i}><td>{number(p.x_m)}</td><td>{number(p.north_m)}</td><td>{number(p.depth_m)}</td><td>{number(p.idw?.value)}</td><td>{number(p.gp?.value)}</td><td>{number(p.gp?.std)}</td><td>{number(p.gp?.lower95)}–{number(p.gp?.upper95)}</td></tr>)}</tbody></table></div></details>
      </div>}
    </section>
  );
}
