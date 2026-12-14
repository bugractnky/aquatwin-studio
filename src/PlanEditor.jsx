import { trEn, isEnglish } from "./language.js";
import React, { useState } from "react";
import { Dialog } from "./components.jsx";
import { planPayload, planningRequest, rowsFromPlan } from "./planning.js";
import { displayMissionName } from "./api.js";

function stationRow(index) {
  return {
    key: crypto.randomUUID(),
    id: `S${String(index).padStart(2, "0")}`,
    name: (isEnglish() ? `Station ${index}` : `İstasyon ${index}`),
    first: "",
    second: "",
    depths: "1, 2, 3",
  };
}

export default function PlanEditor({
  mission,
  currentPlan,
  csrf,
  onSaved,
  onClose,
}) {
  const editing = Boolean(mission);
  const [id] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(mission?.name || "");
  const [source, setSource] = useState(mission?.source || "simulated");
  const [mode, setMode] = useState(
    currentPlan?.plan?.stations[0]?.position.local_x_m != null
      ? currentPlan.plan.stations[0].position.reference_id === "demo-pond-v1"
        ? "demo"
        : "local"
      : currentPlan?.plan
        ? "geo"
        : "demo",
  );
  const [referenceId, setReferenceId] = useState(
    currentPlan?.plan?.stations[0]?.position.reference_id || "",
  );
  const [rows, setRows] = useState(() =>
    currentPlan?.plan ? rowsFromPlan(currentPlan.plan) : [stationRow(1)],
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  function update(key, field, value) {
    setRows((old) =>
      old.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  }
  function changeMode(value) {
    setMode(value);
    setRows((old) => old.map((r) => ({ ...r, first: "", second: "" })));
  }
  async function save(event) {
    event.preventDefault();
    setError("");
    try {
      const plan = planPayload(
        rows,
        mode,
        mode === "demo" ? "demo-pond-v1" : referenceId,
      );
      if (
        source === "device" &&
        (mode === "demo" || referenceId.trim() === "demo-pond-v1")
      )
        throw new Error(trEn("Cihaz görevinde şematik demo referansı kullanılamaz.", "A device mission cannot use the schematic demo reference."));
      setBusy(true);
      const result = editing
        ? await planningRequest(`/missions/${mission.id}/plan`, {
            method: "PUT",
            csrf,
            body: { expected_revision: currentPlan.revision, plan },
          })
        : await planningRequest("/planned-missions", {
            method: "POST",
            csrf,
            body: { id, name: name.trim(), source, plan },
          });
      onSaved(editing ? mission : result.mission);
    } catch (e) {
      setError(e.message || trEn("Plan kaydedilemedi. Tekrar deneyebilirsiniz.", "The plan could not be saved. You can try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={editing ? trEn("Görev planını düzenle", "Edit mission plan") : trEn("Yeni görev planı", "New mission plan")}
      onClose={() => {
        if (!busy) onClose();
      }}
      className="plan-dialog"
    >
      <form onSubmit={save}>
        <p>
          {trEn("Bu işlem ölçüm planını kaydeder; botu veya vinci hareket ettirmez. Derinliklerin sahada uygunluğu ayrıca doğrulanmalıdır.", "This saves the measurement plan; it does not move the boat or winch. Suitable field depths must be verified separately.")}
        </p>
        <fieldset disabled={busy} className="plan-fields">
          <label>
            {trEn("Görev adı", "Mission name")}
            <input
              required
              maxLength={120}
              value={editing ? displayMissionName(name) : name}
              disabled={editing}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            {trEn("Veri kaynağı", "Data source")}
            <select
              value={source}
              disabled={editing}
              onChange={(e) => {
                setSource(e.target.value);
                if (e.target.value === "device" && mode === "demo")
                  changeMode("geo");
              }}
            >
              <option value="simulated">{trEn("Sentetik görev", "Synthetic mission")}</option>
              <option value="device">{trEn("Cihaz görevi", "Device mission")}</option>
            </select>
          </label>
          <label>
            {trEn("Konum sistemi", "Coordinate system")}
            <select value={mode} onChange={(e) => changeMode(e.target.value)}>
              <option value="demo" disabled={source === "device"}>
                {trEn("Şematik yerel metre · demo-pond-v1", "Schematic local metres · demo-pond-v1")}
              </option>
              <option value="local">{trEn("Referanslı yerel metre", "Referenced local metres")}</option>
              <option value="geo">{trEn("Enlem / boylam · WGS84", "Latitude / longitude · WGS84")}</option>
            </select>
          </label>
          {mode === "local" && (
            <label>
              {trEn("Yerel koordinat referansı", "Local coordinate reference")}
              <input
                required
                maxLength={120}
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
              />
            </label>
          )}
          <p>
            {trEn("Konum sistemi değişirse eski sayılar yeni birime çevrilmez; alanlar temizlenir. İstasyonlar listelendikleri sırayla planlanır.", "Changing the coordinate system clears the fields rather than converting their values. Stations are planned in the order listed.")}
          </p>
          {rows.map((row, index) => (
            <fieldset className="plan-station" key={row.key}>
              <legend>{trEn("İstasyon", "Station")} {index + 1}</legend>
              <div className="plan-grid">
                <label>
                  {trEn("İstasyon kimliği", "Station ID")}
                  <input
                    required
                    maxLength={40}
                    value={row.id}
                    onChange={(e) => update(row.key, "id", e.target.value)}
                  />
                </label>
                <label>
                  {trEn("İstasyon adı", "Station name")}
                  <input
                    required
                    maxLength={120}
                    value={row.name}
                    onChange={(e) => update(row.key, "name", e.target.value)}
                  />
                </label>
                <label>
                  {mode !== "geo" ? trEn("X · metre", "X · metres") : trEn("Enlem · derece", "Latitude · degrees")}
                  <input
                    required
                    type="number"
                    step="any"
                    value={row.first}
                    onChange={(e) => update(row.key, "first", e.target.value)}
                  />
                </label>
                <label>
                  {mode !== "geo" ? trEn("Kuzey · metre", "North · metres") : trEn("Boylam · derece", "Longitude · degrees")}
                  <input
                    required
                    type="number"
                    step="any"
                    value={row.second}
                    onChange={(e) => update(row.key, "second", e.target.value)}
                  />
                </label>
                <label>
                  {trEn("Hedef derinlikler · metre", "Target depths · metres")}
                  <input
                    required
                    value={row.depths}
                    placeholder="1, 2, 3"
                    onChange={(e) => update(row.key, "depths", e.target.value)}
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn"
                disabled={rows.length === 1}
                onClick={() =>
                  setRows((old) => old.filter((r) => r.key !== row.key))
                }
              >
                {trEn("İstasyonu kaldır ·", "Remove station")} {index + 1}
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="btn"
            disabled={rows.length >= 50}
            onClick={() =>
              setRows((old) => [...old, stationRow(old.length + 1)])
            }
          >
            {trEn("İstasyon ekle", "Add station")}
          </button>
          <div className="plan-actions">
            <button type="submit" className="btn">
              {busy ? trEn("Kaydediliyor…", "Saving…") : trEn("Planı kaydet", "Save plan")}
            </button>
            <button type="button" className="btn subtle" onClick={onClose}>
              {trEn("Vazgeç", "Cancel")}
            </button>
          </div>
        </fieldset>
        {error && (
          <div role="alert" className="notice warning">
            {error} {trEn("Plan korunur; 409 durumunda pencereyi kapatıp güncel planı yeniden yükleyin.", "The plan is retained; after a 409 conflict, close this dialog and reload the current plan.")}
          </div>
        )}
      </form>
    </Dialog>
  );
}
