import { trEn, isEnglish, decimal } from "./language.js";
import React from "react";
import { PARAMS } from "./model.js";
import { formatReading, localTime, supportedParameters } from "./api.js";
import { recordNote } from "./serverMessages.js";
import { Badge, Dialog } from "./components.jsx";
import QualityReview from "./QualityReview.jsx";

const time = (value) =>
  value ? `${localTime(value)} TRT` : trEn("Belirtilmedi", "Not specified");

function positionText(position) {
  if (Number.isFinite(position?.local_x_m))
    return `${trEn("doğu", "east")} ${decimal(position.local_x_m)} m · ${trEn("kuzey", "north")} ${decimal(position.local_north_m)} m · ${position.reference_id}`;
  if (Number.isFinite(position?.latitude))
    return `${position.latitude}, ${position.longitude} · WGS84${
      Number.isFinite(position.accuracy_m) ? ` · ±${decimal(position.accuracy_m)} m` : ""
    }`;
  return trEn("Belirtilmedi", "Not specified");
}

export default function MeasurementDetail({ record, operator, onClose }) {
  const { packet } = record;
  return (
    <Dialog
      title={(isEnglish() ? `${record.station} · ${decimal(record.depth)} m measurement` : `${record.station} · ${decimal(record.depth)} m ölçümü`)}
      onClose={onClose}
      className="record-dialog"
    >
      <div className="detail-body">
        <div className="detail-top">
          <Badge quality={record.quality} />
          <span className="chip">
            {packet.source === "device" ? trEn("Cihaz ölçümü", "Device measurement") : trEn("Sentetik ölçüm", "Synthetic measurement")}
          </span>
        </div>
        {record.reason && <p className="detail-reason">{recordNote(record.reason)}</p>}
        <div className="sensor-grid">
          {Object.entries(PARAMS).map(([key, p]) => (
            <div key={key}>
              <span>{p.label}</span>
              <strong>{formatReading(record[key], p.digits, p.unit)}</strong>
              {packet.parameters[key] && <small>{packet.parameters[key].sensor_id}</small>}
            </div>
          ))}
        </div>
        <dl className="detail-grid">
          <div>
            <dt>{trEn("Ölçüm zamanı", "Measurement time")}</dt>
            <dd>{time(record.time)}</dd>
          </div>
          <div>
            <dt>{trEn("Sunucuya geliş", "Received by the server")}</dt>
            <dd>{time(packet.received_at)}</dd>
          </div>
          <div>
            <dt>{trEn("Hedef / gerçek derinlik", "Target / actual depth")}</dt>
            <dd>
              {decimal(packet.target_depth_m)} / {decimal(record.depth)} m
            </dd>
          </div>
          <div>
            <dt>{trEn("Konum", "Position")}</dt>
            <dd>{positionText(packet.position)}</dd>
          </div>
          <div>
            <dt>{trEn("Kalibrasyon", "Calibration")}</dt>
            <dd>{packet.calibration_id || trEn("Belirtilmedi", "Not specified")}</dd>
          </div>
          <div>
            <dt>{trEn("Ham örnek sayısı", "Raw sample count")}</dt>
            <dd>{packet.raw_samples.length}</dd>
          </div>
        </dl>
        {supportedParameters(packet).length > 0 && (
          <QualityReview key={record.id} record={record} operator={operator} />
        )}
        <details>
          <summary>{trEn("Orijinal API kaydı ve ham örnekler", "Original API record and raw samples")}</summary>
          <p className="record-id">{record.id}</p>
          <pre className="api-json">{JSON.stringify(packet, null, 2)}</pre>
        </details>
      </div>
    </Dialog>
  );
}
