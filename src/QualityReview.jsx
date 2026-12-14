import { trEn, isEnglish } from "./language.js";
import React, { useEffect, useState } from "react";
import { planningRequest } from "./planning.js";
import { PARAMS } from "./model.js";

const STABILITY_LABELS = {
  get not_evaluated() { return trEn("Değerlendirilmedi", "Not evaluated"); },
  get insufficient() { return trEn("Yetersiz örnek veya süre", "Insufficient samples or duration"); },
  get within_declared_threshold() { return trEn("Beyan edilen eşikler içinde", "Within declared thresholds"); },
  get exceeds_declared_threshold() { return trEn("Beyan edilen eşikler dışında", "Exceeds declared thresholds"); },
  get numeric_overflow() { return trEn("Sayısal taşma", "Numerical overflow"); },
};
const CALIBRATION_OUTCOMES = { get unreviewed() { return trEn("İncelenmedi", "Unreviewed"); }, get pass() { return trEn("Başarılı", "Pass"); }, get fail() { return trEn("Başarısız", "Fail"); } };

export default function QualityReview({ record, operator }) {
  const [data, setData] = useState(null);
  const [calibrations, setCalibrations] = useState([]);
  const [rows, setRows] = useState({});
  const [reviewer, setReviewer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    Promise.all([
      planningRequest(`/measurements/${record.id}/quality`, {
        signal: controller.signal,
      }),
      planningRequest("/calibrations?limit=200", { signal: controller.signal }),
    ])
      .then(([quality, calibration]) => {
        if (controller.signal.aborted) return;
        setData(quality);
        setCalibrations(calibration.items);
        setReviewer(quality.review?.recorded_by || "");
        setRows(
          Object.fromEntries(
            Object.keys(record.packet.parameters).map((key) => {
              const old = quality.review?.parameters[key];
              return [
                key,
                {
                  status: old?.status || "unreviewed",
                  reason: old?.reason || "",
                  calibration_id: old?.calibration_id || "",
                  useThresholds: !!old?.thresholds,
                  min_samples: old?.thresholds?.min_samples ?? "",
                  min_duration_s: old?.thresholds?.min_duration_s ?? "",
                  max_sd: old?.thresholds?.max_sd ?? "",
                  rationale: old?.thresholds?.rationale || "",
                },
              ];
            }),
          ),
        );
        setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [record.id, record.packet, attempt]);
  const update = (key, field, value) =>
    setRows((old) => ({ ...old, [key]: { ...old[key], [field]: value } }));
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const parameters = Object.fromEntries(
        Object.entries(rows).map(([key, row]) => [
          key,
          {
            status: row.status,
            reason: row.reason,
            calibration_id: row.calibration_id || null,
            thresholds: row.useThresholds
              ? {
                  min_samples: Number(row.min_samples),
                  min_duration_s: Number(row.min_duration_s),
                  max_sd: Number(row.max_sd),
                  rationale: row.rationale,
                }
              : null,
          },
        ]),
      );
      await planningRequest(`/measurements/${record.id}/quality`, {
        method: "PUT",
        csrf: operator.session.csrf_token,
        body: {
          expected_revision: data.revision,
          recorded_by: reviewer,
          parameters,
        },
      });
      setAttempt((v) => v + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="quality-review"
      aria-label={trEn("Parametre kalite incelemesi", "Parameter quality review")}
    >
      <h3>{trEn("Parametre kalite incelemesi", "Parameter quality review")}</h3>
      <p>
        {trEn("Ham ölçüm ve ilk kalite beyanı değişmez. Aşağıdaki değerlendirmeler sürümlü saklanır; analiz son değerlendirmeyi kullanır.", "The raw measurement and original quality declaration remain unchanged. Reviews are versioned; analysis uses the latest review.")}
      </p>
      <p>
        {trEn("Örnek sayısı, pencere süresi ve örnek standart sapması ham veriden hesaplanır. Eşik girilmediyse stabilite kararı üretilmez. Eşiğin karşılanması otomatik ölçüm onayı değildir.", "Sample count, window duration and sample standard deviation are calculated from the raw data. No stability decision is generated without declared thresholds. Meeting a threshold does not automatically approve a measurement.")}
      </p>
      {error && (
        <p role="alert" className="notice warning">
          {error}
        </p>
      )}
      <button
        className="btn"
        disabled={busy}
        onClick={() => setAttempt((v) => v + 1)}
      >
        {trEn("Kaliteyi yeniden yükle", "Reload quality")}
      </button>
      {data && (
        <>
          <p>{trEn("Değerlendirme sürümü", "Review revision")} {data.revision}</p>
          <form onSubmit={save}>
            <fieldset
              disabled={busy || loading || !operator.session.authenticated}
            >
              <label>
                {trEn("Kaydı giren kişi (beyan)", "Recorded by (self-reported)")}
                <input
                  required
                  maxLength={120}
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                />
              </label>
              {Object.entries(rows).map(([key, row]) => (
                <fieldset key={key}>
                  <legend>
                    {PARAMS[key].label} ·{" "}
                    {record.packet.parameters[key].sensor_id}
                  </legend>
                  <p>
                    n={data.summaries[key].n} {trEn("· süre=", "· duration=")}
                    {data.summaries[key].duration_s ?? trEn("yok", "not available")} {trEn("sn · SD=", "s · SD=")}
                    {data.summaries[key].sample_sd?.toFixed(4) ?? trEn("yok", "not available")} ·{" "}
                    {STABILITY_LABELS[data.summaries[key].stability] || data.summaries[key].stability}
                  </p>
                  <label>
                    {trEn("Karar ·", "Decision ·")} {PARAMS[key].label}
                    <select
                      value={row.status}
                      onChange={(e) => update(key, "status", e.target.value)}
                    >
                      <option value="unreviewed">{trEn("İncelenmedi", "Unreviewed")}</option>
                      <option value="valid">{trEn("Geçerli", "Valid")}</option>
                      <option value="unstable">{trEn("Kararsız", "Unstable")}</option>
                      <option value="invalid">{trEn("Geçersiz", "Invalid")}</option>
                    </select>
                  </label>
                  <label>
                    {trEn("Gerekçe ·", "Reason ·")} {PARAMS[key].label}
                    <input
                      required
                      maxLength={1000}
                      value={row.reason}
                      onChange={(e) => update(key, "reason", e.target.value)}
                    />
                  </label>
                  <label>
                    {trEn("Kalibrasyon ·", "Calibration ·")} {PARAMS[key].label}
                    <select
                      value={row.calibration_id}
                      onChange={(e) =>
                        update(key, "calibration_id", e.target.value)
                      }
                    >
                      <option value="">{trEn("Bağlanmadı", "Not linked")}</option>
                      {calibrations
                        .filter(
                          (c) =>
                            c.sensor_id ===
                              record.packet.parameters[key].sensor_id &&
                            c.parameter === key &&
                            c.source === record.packet.source,
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.id} · {CALIBRATION_OUTCOMES[c.outcome] || c.outcome} · {c.performed_at}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={row.useThresholds}
                      onChange={(e) =>
                        update(key, "useThresholds", e.target.checked)
                      }
                    />{" "}
                    {trEn("Beyan edilen stabilite eşiği kullan ·", "Use declared stability thresholds ·")} {PARAMS[key].label}
                  </label>
                  {row.useThresholds && (
                    <div className="quality-fields">
                      {[
                        ["min_samples", trEn("Asgari örnek sayısı", "Minimum sample count"), 2, 1],
                        ["min_duration_s", trEn("Asgari süre (sn)", "Minimum duration (s)"), 0, "any"],
                        [
                          "max_sd",
                          (isEnglish() ? `Maximum SD (${PARAMS[key].unit || "dimensionless"})` : `Azami SD (${PARAMS[key].unit || "birimsiz"})`),
                          0,
                          "any",
                        ],
                      ].map(([field, label, min, step]) => (
                        <label key={field}>
                          {label}
                          <input
                            required
                            type="number"
                            min={min}
                            step={step}
                            value={row[field]}
                            onChange={(e) => update(key, field, e.target.value)}
                          />
                        </label>
                      ))}
                      <label>
                        {trEn("Eşiğin dayanağı", "Threshold rationale")}
                        <input
                          required
                          value={row.rationale}
                          onChange={(e) =>
                            update(key, "rationale", e.target.value)
                          }
                        />
                      </label>
                    </div>
                  )}
                </fieldset>
              ))}
              <button className="btn primary" type="submit">
                {trEn("Kalite değerlendirmesini kaydet", "Save quality review")}
              </button>
            </fieldset>
          </form>
          {!operator.session.authenticated && (
            <p>{trEn("Düzenleme için operatör girişi gerekir.", "Sign in as an operator to edit.")}</p>
          )}
          <p>
            {trEn("Kalibrasyon listesinde son 200 kayıt gösterilir. Uygun sensör/parametre/kaynak eşleşse bile tarih ve sonuç sunucuda ayrıca doğrulanır.", "The calibration list shows the latest 200 records. Even when the sensor, parameter and source match, the server also verifies the date and outcome.")}
          </p>
          <details>
            <summary>{trEn("Değerlendirme geçmişi ve ham istatistik özeti", "Review history and raw-sample statistics")}</summary>
            <pre className="api-json">{JSON.stringify(data, null, 2)}</pre>
          </details>
        </>
      )}
      {operator.session.authenticated && (
        <CalibrationForm
          record={record}
          csrf={operator.session.csrf_token}
          onSaved={() => {
            planningRequest("/calibrations?limit=200")
              .then((value) => setCalibrations(value.items))
              .catch((e) => setError(e.message));
          }}
        />
      )}
    </section>
  );
}

function CalibrationForm({ record, csrf, onSaved }) {
  const [param, setParam] = useState(Object.keys(record.packet.parameters)[0]);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const performed_at = new Date(form.get("performed")).toISOString();
      const expires_at = form.get("expires")
        ? new Date(form.get("expires")).toISOString()
        : null;
      await planningRequest("/calibrations", {
        method: "POST",
        csrf,
        body: {
          id,
          sensor_id: record.packet.parameters[param].sensor_id,
          parameter: param,
          source: record.packet.source,
          unit: record.packet.parameters[param].unit,
          performed_at,
          expires_at,
          procedure: form.get("procedure"),
          recorded_by: form.get("person"),
          outcome: form.get("outcome"),
          references: [
            {
              reference_value: Number(form.get("reference")),
              observed_value: Number(form.get("observed")),
            },
          ],
        },
      });
      setId(crypto.randomUUID());
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>{trEn("Yeni kalibrasyon kaydı ekle", "Add a calibration record")}</summary>
      <p>
        {trEn("Gerçek kalibrasyon yapıldıysa gerçek kayıt girin. Sentetik görevde kayıt da sentetik işaretlenir. Buradaki kayıt ölçüm değerlerini otomatik düzeltmez. Kaydedilen kayıt değiştirilemez; düzeltme için yeni kayıt gerekir.", "Enter a real record only after performing a real calibration. Records for synthetic missions are also marked synthetic. This record does not automatically correct measurement values. Saved records are immutable; corrections require a new record.")}
      </p>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <label>
            {trEn("Kalibrasyon parametresi", "Calibration parameter")}
            <select
              value={param}
              onChange={(e) => {
                setParam(e.target.value);
                setId(crypto.randomUUID());
              }}
            >
              {Object.keys(record.packet.parameters).map((p) => (
                <option key={p} value={p}>
                  {PARAMS[p].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {trEn("Uygulanma zamanı (yerel)", "Performed at (local time)")}
            <input required name="performed" type="datetime-local" />
          </label>
          <label>
            {trEn("Geçerlilik sonu (yerel, isteğe bağlı)", "Expires at (local time, optional)")}
            <input name="expires" type="datetime-local" />
          </label>
          <label>
            {trEn("Prosedür ve referans malzeme", "Procedure and reference material")}
            <input required name="procedure" maxLength={2000} />
          </label>
          <label>
            {trEn("Kalibrasyonu kaydeden (beyan)", "Calibration recorded by (self-reported)")}
            <input required name="person" maxLength={120} />
          </label>
          <label>
            {trEn("Kalibrasyon sonucu", "Calibration outcome")}
            <select name="outcome">
              <option value="unreviewed">{trEn("İncelenmedi", "Unreviewed")}</option>
              <option value="pass">{trEn("Başarılı", "Pass")}</option>
              <option value="fail">{trEn("Başarısız", "Fail")}</option>
            </select>
          </label>
          <label>
            {trEn("Referans değeri", "Reference value")}
            <input required type="number" step="any" name="reference" />
          </label>
          <label>
            {trEn("Gözlenen değer", "Observed value")}
            <input required type="number" step="any" name="observed" />
          </label>
          <button className="btn" type="submit">
            {trEn("Kalibrasyonu kaydet", "Save calibration")}
          </button>
        </fieldset>
      </form>
    </details>
  );
}
