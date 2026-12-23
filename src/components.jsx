import { trEn, isEnglish, decimal } from "./language.js";
import { formatReading, localTime, QUALITY_LABELS } from "./api.js";
import React, { useEffect, useRef, useState } from "react";
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Download,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  PARAMS,
  STATIONS,
  targets,
  filterRecords,
  csv,
  accepted,
} from "./model.js";

function usePlotWidth() {
  const ref = useRef(null),
    [width, setWidth] = useState(440);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(Math.max(240, Math.round(w)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function Badge({ quality = "ok", children }) {
  return (
    <span
      className={`badge ${quality === "ok" ? "ok" : quality === "unstable" ? "warning" : "neutral"}`}
    >
      {quality === "ok" ? (
        <CheckCircle2 size={15} />
      ) : quality === "unstable" ? (
        <AlertTriangle size={15} />
      ) : null}
      {children || QUALITY_LABELS[quality] || trEn("İncelenmedi", "Unreviewed")}
    </span>
  );
}
export function Saved({ children }) {
  return (
    <p className="saved-note" role="status">
      <CheckCircle2 size={18} />
      {children}
    </p>
  );
}
export function downloadRecords(rows, name = "aquatwin") {
  const url = URL.createObjectURL(
    new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function PageIntro({ eyebrow, title, text, children }) {
  return (
    <div className="page-intro">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
      {children && <div className="primary-actions">{children}</div>}
    </div>
  );
}
export function Metric({ label, value, unit, text, warning }) {
  return (
    <section className={`metric ${warning ? "metric-warning" : ""}`}>
      <span>{label}</span>
      <strong>
        {value}
        <small>{unit}</small>
      </strong>
      <p>
        {warning && <AlertTriangle size={15} />} {text}
      </p>
    </section>
  );
}
// Secondary information stays available without filling the page.
export function Fold({ title, hint, children, ...props }) {
  return (
    <details className="panel fold" {...props}>
      <summary>
        <span>{title}</span>
        {hint && <small>{hint}</small>}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
// A browser cannot point at an invalid field inside a closed section, so open it first.
export function revealInvalid(event) {
  for (
    let section = event.target.closest("details");
    section;
    section = section.parentElement.closest("details")
  )
    section.open = true;
}
export function ColorScale({ title, unit, min, max, colors }) {
  const text = (value) =>
    value.toLocaleString(trEn("tr-TR", "en-GB"), { maximumFractionDigits: 2 });
  return (
    <div className="color-scale">
      <div className="scale-title">
        {title}
        {unit && ` · ${unit}`}
      </div>
      <div
        className="ramp"
        aria-hidden="true"
        style={{ background: `linear-gradient(to right, ${colors.join(",")})` }}
      />
      <div className="scale-ticks">
        <span>{text(min)}</span>
        <span>{text((min + max) / 2)}</span>
        <span>{text(max)}</span>
      </div>
    </div>
  );
}
export function Dialog({ title, children, onClose, className = "" }) {
  const ref = useRef();
  const latestClose = useRef(onClose);
  latestClose.current = onClose;
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    const close = (e) => {
      e.preventDefault();
      latestClose.current();
    };
    d.addEventListener("cancel", close);
    return () => {
      d.removeEventListener("cancel", close);
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby="dialog-title"
    >
      <div className="dialog-head">
        <h2 id="dialog-title">{title}</h2>
        <button
          className="icon-btn"
          aria-label={trEn("Pencereyi kapat", "Close dialog")}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Profile({ records, param, station }) {
  const [plotRef, plotWidth] = usePlotWidth();
  const rows = accepted(records)
      .filter((r) => r.station === station)
      .sort((a, b) => a.depth - b.depth),
    st = STATIONS.find((s) => s.id === station),
    p = PARAMS[param],
    W = plotWidth,
    H = 235,
    L = 48,
    R = 25,
    T = 25,
    B = 42;
  const X = (v) => L + ((v - p.min) / (p.max - p.min)) * (W - L - R),
    Y = (d) => T + (d / Math.ceil(st.bottom)) * (H - T - B),
    // The value is written on the side of the point that the line leaves free.
    risesAt = (i) => {
      const from = rows[i + 1] ? i : i - 1;
      return from >= 0 && rows[from + 1][param] > rows[from][param];
    };
  return (
    <section className="panel profile-panel">
      <div className="panel-head">
        <div>
          <h2>{trEn("Dikey profil ·", "Vertical profile ·")} {station}</h2>
          <p>
            {p.label} {trEn("/ derinlik ·", "/ depth ·")} {rows.length}/{targets(st).length} {trEn("hedef ölçüldü", "targets measured")}
          </p>
        </div>
        <span className="chip">{trEn("Dip:", "Bottom:")} {decimal(st.bottom, 1)} m</span>
      </div>
      <svg
        ref={plotRef}
        viewBox={`0 0 ${W} ${H}`}
        className="profile-svg"
        role="img"
        aria-label={(isEnglish() ? `Station ${station} profile. ${rows.map((r) => `${decimal(r.depth)} m: ${decimal(r[param], p.digits)} ${p.unit}`).join("; ") || "No data yet"}.` : `${station} istasyonu profili. ${rows.map((r) => `${decimal(r.depth)} m: ${decimal(r[param], p.digits)} ${p.unit}`).join("; ") || "Henüz veri yok"}.`)}
      >
        {Array.from({ length: Math.ceil(st.bottom) + 1 }, (_, d) => (
          <g key={d}>
            <line x1={L} x2={W - R} y1={Y(d)} y2={Y(d)} className="plot-grid" />
            <text x={L - 12} y={Y(d) + 4} textAnchor="end">
              {d} m
            </text>
          </g>
        ))}
        {(W < 380 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((t) => (
          <g key={t}>
            <line
              x1={X(p.min + t * (p.max - p.min))}
              x2={X(p.min + t * (p.max - p.min))}
              y1={T}
              y2={H - B}
              className="plot-grid"
            />
            <text
              x={X(p.min + t * (p.max - p.min))}
              y={H - 17}
              textAnchor="middle"
            >
              {decimal(p.min + t * (p.max - p.min), param === "ec" ? 0 : 1)}
            </text>
          </g>
        ))}
        <polyline
          points={rows.map((r) => `${X(r[param])},${Y(r.depth)}`).join(" ")}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
        />
        {rows.map((r, i) => (
          <g key={r.id}>
            <circle
              cx={X(r[param])}
              cy={Y(r.depth)}
              r="5"
              fill="var(--accent)"
              stroke="var(--surface)"
              strokeWidth="2"
            />
            <text
              x={X(r[param]) + 10}
              y={Y(r.depth) + (risesAt(i) ? -8 : 16)}
              className="plot-value"
            >
              {decimal(r[param], p.digits)}
            </text>
          </g>
        ))}
        {!rows.length && (
          <text x={W / 2} y={H / 2} textAnchor="middle">
            {trEn("Bu istasyonda henüz ölçüm yok", "No measurements at this station yet")}
          </text>
        )}
      </svg>
      <div className="panel-foot">
        {trEn("Noktalar ölçümdür; çizgi yalnızca noktaları birleştirir. Yatay eksen:", "Points are measurements; the line only connects them. Horizontal axis:")}{" "}
        {p.label} {p.unit && `(${p.unit})`}{trEn(". Derinlik aşağı doğru artar.", ". Depth increases downward.")}
      </div>
    </section>
  );
}
export function RecordDetail({ record: r, onClose }) {
  return (
    <Dialog
      title={(isEnglish() ? `${r.station} · ${decimal(r.depth, 1)} m measurement` : `${r.station} · ${decimal(r.depth, 1)} m ölçümü`)}
      onClose={onClose}
      className="record-dialog"
    >
      <div className="detail-body">
        <div className="detail-top">
          <Badge quality={r.quality} />
          <span className="chip">{r.mission}</span>
        </div>
        <p className="record-id">{r.id}</p>
        <dl className="detail-grid">
          <div>
            <dt>{trEn("Ölçüm zamanı", "Measurement time")}</dt>
            <dd>
              {localTime(r.time)} TRT
            </dd>
          </div>
          <div>
            <dt>{trEn("Konum (yerel metre)", "Position (local metres)")}</dt>
            <dd>
              {trEn("doğu", "east")} {r.x} m · {trEn("kuzey", "north")} {r.z} m
            </dd>
          </div>
          <div>
            <dt>{trEn("Sensör / örnek", "Sensor / samples")}</dt>
            <dd>
              {r.sensor} · {r.n} {trEn("ham örnek", "raw samples")}
            </dd>
          </div>
          <div>
            <dt>{trEn("DO standart sapması", "DO standard deviation")}</dt>
            <dd>{decimal(r.do_sd, 2)} mg/L</dd>
          </div>
        </dl>
        <div className={`notice ${r.quality === "ok" ? "info" : "warning"}`}>
          <div>
            <strong>
              {r.quality === "ok"
                ? trEn("Kalite kontrolünden geçti", "Passed quality control")
                : trEn("Tahmin hesabına katılmadı", "Excluded from estimates")}
            </strong>
            <p>{r.reason === "30 örneklik sentetik pencere stabil."
              ? trEn(r.reason, "The 30-sample synthetic window is stable.")
              : r.reason === "DO standart sapması demo sınırını aştı (0,30 mg/L)."
                ? trEn(r.reason, "DO standard deviation exceeded the demo limit (0.30 mg/L).")
                : r.reason}</p>
          </div>
        </div>
        <h3>{trEn("Sensör değerleri", "Sensor values")}</h3>
        <div className="sensor-grid">
          {Object.entries(PARAMS).map(([k, p]) => (
            <div key={k}>
              <span>{p.label}</span>
              <strong>
                {decimal(r[k], p.digits)} <small>{p.unit}</small>
              </strong>
            </div>
          ))}
        </div>
        <h3>{trEn("Ham DO penceresi", "Raw DO window")}</h3>
        <RawChart raw={r.raw} mean={r.do} />
        <p className="caption">
          {trEn("30 sentetik örnek · örnek indisleri, gerçek cihaz akışı değil.", "30 synthetic samples · sample indices, not an actual device stream.")}
        </p>
        <details>
          <summary>{trEn("Ham örnek tablosunu göster", "Show raw sample table")}</summary>
          <div className="raw-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{trEn("Örnek", "Sample")}</th>
                  <th scope="col">DO (mg/L)</th>
                  <th scope="col">{trEn("Sıcaklık (°C)", "Temperature (°C)")}</th>
                </tr>
              </thead>
              <tbody>
                {r.raw?.map((v, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{decimal(v.do, 3)}</td>
                    <td>{decimal(v.temp, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <h3>{trEn("Kalibrasyon", "Calibration")}</h3>
        <p>{r.calibration === "CAL-DEMO-03 · 03 Kasım 2026 · sentetik"
          ? trEn(r.calibration, "CAL-DEMO-03 · 03 November 2026 · synthetic")
          : r.calibration}</p>
        <p className="caption">
          {trEn("Değerler ve kalibrasyon metaverisi simülasyondur. Saha doğrulaması yapılmamıştır.", "Values and calibration metadata are simulated. No field validation has been performed.")}
        </p>
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={() => downloadRecords([r], r.id)}>
          <Download size={17} />
          {trEn("Bu kaydı indir", "Download this record")}
        </button>
        <button className="btn primary" onClick={onClose}>
          {trEn("Kapat", "Close")}
        </button>
      </div>
    </Dialog>
  );
}
function RawChart({ raw = [], mean }) {
  const [plotRef, width] = usePlotWidth();
  const min = Math.min(...raw.map((r) => r.do), mean) - 0.1,
    max = Math.max(...raw.map((r) => r.do), mean) + 0.1;
  return (
    <svg
      ref={plotRef}
      viewBox={`0 0 ${width} 150`}
      role="img"
      aria-label={(isEnglish() ? `Raw DO values range from ${decimal(min, 2)} to ${decimal(max, 2)} mg/L.` : `Ham DO değerleri ${decimal(min, 2)} ile ${decimal(max, 2)} mg/L arasında.`)}
      className="raw-chart"
    >
      <text x="4" y="17">
        {decimal(max, 2)}
      </text>
      <text x="4" y="126">
        {decimal(min, 2)}
      </text>
      <line x1="53" x2={width - 10} y1="130" y2="130" className="plot-grid" />
      <polyline
        points={raw
          .map(
            (r, i) =>
              `${53 + (i / Math.max(1, raw.length - 1)) * (width - 63)},${20 + ((max - r.do) / (max - min)) * 105}`,
          )
          .join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2"
      />
    </svg>
  );
}
export function RecordsTable({
  records,
  filters,
  setFilters,
  onSelect,
  selectedId,
  notify,
  missionName,
  stationOptions = STATIONS,
  depthOptions = [1, 2, 3],
}) {
  const rows = filterRecords(records, filters),
    sortKey = filters.sort || "time",
    dir = filters.direction || "desc";
  function sort(k) {
    setFilters({
      ...filters,
      sort: k,
      direction: sortKey === k && dir === "asc" ? "desc" : "asc",
    });
  }
  const heads = [
    ["station", trEn("İstasyon", "Station")],
    ["time", trEn("Zaman · TRT", "Time · TRT")],
    ["depth", trEn("Derinlik", "Depth")],
    ["temp", trEn("Sıcaklık", "Temperature")],
    ["ph", "pH"],
    ["do", "DO"],
    ["ec", trEn("İletkenlik", "Conductivity")],
    ["turb", trEn("Bulanıklık", "Turbidity")],
    ["quality", trEn("Kalite", "Quality")],
  ];
  return (
    <section className="panel records-panel">
      <div className="panel-head">
        <div>
          <h2>
            {trEn("Ölçüm kayıtları", "Measurement records")}{" "}
            <span className="chip">
              {rows.length}/{records.length}
            </span>
          </h2>
          <p>
            {trEn("“Kaydı aç” ile bir ölçümün ham verisini, kalibrasyonunu ve kalite gerekçesini görün.", "Use “Open record” to see the raw data, calibration and quality reason of a measurement.")}
          </p>
        </div>
        <button
          className="btn"
          onClick={() => {
            downloadRecords(rows, (isEnglish() ? `${missionName}-filtered` : `${missionName}-filtreli`));
            notify((isEnglish() ? `${rows.length} filtered records downloaded.` : `${rows.length} filtrelenmiş kayıt indirildi.`));
          }}
          disabled={!rows.length}
        >
          <Download size={17} />
          {isEnglish() ? `Download ${rows.length} record${rows.length === 1 ? "" : "s"}` : `${rows.length} kaydı indir`}
        </button>
      </div>
      <div className="table-filters">
        <label>
          {trEn("Ölçüm ara", "Search measurements")}
          <input
            type="search"
            value={filters.query || ""}
            placeholder={trEn("İstasyon, kayıt veya derinlik", "Station, record or depth")}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
          />
        </label>
        <label>
          {trEn("İstasyon", "Station")}
          <select
            value={filters.station || "all"}
            onChange={(e) =>
              setFilters({ ...filters, station: e.target.value })
            }
          >
            <option value="all">{trEn("Tüm istasyonlar", "All stations")}</option>
            {stationOptions.map((s) => (
              <option key={s.id}>{s.id}</option>
            ))}
          </select>
        </label>
        <label>
          {trEn("Derinlik", "Depth")}
          <select
            value={filters.depth || "all"}
            onChange={(e) => setFilters({ ...filters, depth: e.target.value })}
          >
            <option value="all">{trEn("Tüm derinlikler", "All depths")}</option>
            {depthOptions.map((d) => (
              <option key={d} value={d}>
                {decimal(d)} m
              </option>
            ))}
          </select>
        </label>
        <label>
          {trEn("Kalite", "Quality")}
          <select
            value={filters.quality || "all"}
            onChange={(e) =>
              setFilters({ ...filters, quality: e.target.value })
            }
          >
            <option value="all">{trEn("Tüm durumlar", "All statuses")}</option>
            <option value="ok">{trEn("Geçerli", "Valid")}</option>
            <option value="unstable">{trEn("Kararsız", "Unstable")}</option>
            <option value="unreviewed">{trEn("İncelenmedi", "Unreviewed")}</option>
            <option value="invalid">{trEn("Geçersiz", "Invalid")}</option>
          </select>
        </label>
        <button className="btn subtle" onClick={() => setFilters({})}>
          {trEn("Filtreleri temizle", "Clear filters")}
        </button>
      </div>
      <div
        className="table-wrap"
        tabIndex="0"
        role="region"
        aria-label={trEn("Yatay kaydırılabilir ölçüm tablosu", "Horizontally scrollable measurement table")}
      >
        <table>
          <caption className="sr-only">
            {missionName}: {rows.length} {trEn("filtrelenmiş ölçüm. Kayıt aç düğmesi ayrıntıları gösterir.", "filtered measurements. Use Open record to show details.")}
          </caption>
          <thead>
            <tr>
              {heads.map(([k, label]) => (
                <th
                  key={k}
                  scope="col"
                  aria-sort={
                    sortKey === k
                      ? dir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button onClick={() => sort(k)}>
                    {label}
                    {sortKey === k ? (
                      dir === "asc" ? (
                        <ChevronUp size={14} />
                      ) : (
                        <ChevronDown size={14} />
                      )
                    ) : null}
                  </button>
                </th>
              ))}
              <th scope="col" className="row-action">{trEn("Ayrıntı", "Details")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className={r.id === selectedId ? "row-selected" : ""}
              >
                <th scope="row">{r.station}</th>
                <td>{localTime(r.time)}</td>
                <td>{decimal(r.depth, 1)} m</td>
                <td>{formatReading(r.temp, 1, "°C")}</td>
                <td>{formatReading(r.ph, 2)}</td>
                <td>{formatReading(r.do, 2, "mg/L")}</td>
                <td>{formatReading(r.ec, 0, "µS/cm")}</td>
                <td>{formatReading(r.turb, 1, "NTU")}</td>
                <td>
                  <Badge quality={r.quality} />
                </td>
                <td className="row-action">
                  <button
                    className="btn small"
                    aria-label={(isEnglish() ? `Open record ${r.id} at ${r.station}, ${decimal(r.depth)} metres` : `${r.station} ${decimal(r.depth)} metre ${r.id} kaydını aç`)}
                    onClick={() => onSelect(r)}
                  >
                    {trEn("Kaydı aç", "Open record")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <div className="empty-state">
          <strong>{trEn("Eşleşen ölçüm bulunamadı", "No matching measurements")}</strong>
          <p>
            {trEn("Bu filtrelerde", "For these filters,")} {filters.quality === "unstable" ? trEn("kararsız ", "unstable ") : ""}
            {trEn("kayıt yok. Filtreleri temizleyerek bütün ölçümlere dönebilirsiniz.", "records were found. Clear the filters to view all measurements.")}
          </p>
        </div>
      )}
      <div className="panel-foot">
        {trEn("Saatler Türkiye saati (UTC+3); indirilen CSV dosyasında ISO UTC kullanılır. Kararsız ölçümler tahmin hesabına katılmaz.", "Times use Türkiye time (UTC+3); the downloaded CSV uses ISO UTC. Unstable measurements are excluded from estimates.")}
      </div>
    </section>
  );
}
