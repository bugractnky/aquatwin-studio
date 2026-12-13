"""Deterministic monthly synthetic research data; never a live device or field record.

Generate locally without credentials:
    python backend/send_research_fixture.py --generate-only --output research.json
Send through the existing API with AQUATWIN_INGEST_TOKEN in the environment.
Re-running the same year/month selection retries the same immutable payloads.
"""

import argparse
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
from uuid import UUID, uuid5

import httpx

from app.schemas import MeasurementIn, MissionIn, UNITS

NAMESPACE = UUID("1a24ab0e-b922-4b9b-a920-3256e8986417")
REFERENCE = "research-fixture-v1"
STATIONS = (
    ("R01", -20, -12),
    ("R02", 18, -10),
    ("R03", -16, 14),
    ("R04", 20, 13),
    ("R05", 0, 0),
)
DEPTHS = (1, 2, 3)


def build_fixture(year=2026, months=12):
    """Return source-labelled data using a fictitious local metre frame, without GPS.

    A smooth seasonal field is repeated at five sites and three depths. One
    January DO value is deliberately displaced to exercise model outlier review;
    its raw window remains centred on that synthetic value. No calibration or
    statistical confidence is fabricated.
    """
    if not isinstance(year, int) or isinstance(year, bool) or not 1 <= year <= 9999:
        raise ValueError("year must be an integer between 1 and 9999")
    if not isinstance(months, int) or isinstance(months, bool) or not 1 <= months <= 12:
        raise ValueError("months must be an integer between 1 and 12")
    missions, measurements = [], []
    outlier_id = None
    for month in range(1, months + 1):
        mission_id = uuid5(NAMESPACE, f"{REFERENCE}/{year:04d}-{month:02d}")
        mission = dict(
            id=str(mission_id),
            name=f"Sentetik araştırma | {year:04d}-{month:02d}",
            source="simulated",
        )
        MissionIn.model_validate(mission)
        missions.append(mission)
        seasonal = math.sin(2 * math.pi * (month - 4) / 12)
        for station_index, (station_id, x, north) in enumerate(STATIONS):
            for depth_index, depth in enumerate(DEPTHS):
                values = {
                    "temp": 22 + 4.5 * seasonal - 0.7 * depth + 0.015 * x + 0.01 * north,
                    "ph": 7.8 + 0.1 * seasonal - 0.02 * depth + 0.0007 * north,
                    "do": 9.4 - 0.6 * depth - 0.8 * seasonal + 0.006 * north + 0.004 * x,
                    "ec": 650 + 35 * seasonal + x + 0.5 * depth,
                    "turb": 5 + 1.5 * math.cos(2 * math.pi * month / 12)
                    + 0.04 * x + 0.015 * north + 0.35 * depth,
                }
                outlier = month == 1 and station_id == "R05" and depth == 3
                if outlier:
                    values["do"] += 6
                measurement_id = str(uuid5(mission_id, f"{station_id}/depth-{depth}"))
                if outlier:
                    outlier_id = measurement_id
                parameters = {
                    key: dict(value=round(value, 6), unit=UNITS[key], sensor_id=f"SIM-RESEARCH-{key.upper()}")
                    for key, value in values.items()
                }
                # Symmetric offsets preserve the aggregate mean for every parameter.
                amplitudes = {"temp": 0.1, "ph": 0.01, "do": 0.1, "ec": 1, "turb": 0.1}
                raw = [
                    dict(
                        offset_s=index,
                        parameters={
                            key: {**reading, "value": round(reading["value"] + deviation * amplitudes[key], 6)}
                            for key, reading in parameters.items()
                        },
                    )
                    for index, deviation in enumerate((-0.2, -0.1, 0, 0, 0.1, 0.2))
                ]
                when = datetime(year, month, 15, 9, tzinfo=timezone.utc) + timedelta(
                    minutes=station_index * len(DEPTHS) + depth_index
                )
                packet = dict(
                    schema_version=1,
                    id=measurement_id,
                    mission_id=str(mission_id),
                    device_id="SIM-RESEARCH-POD",
                    station_id=station_id,
                    source="simulated",
                    measured_at=when.isoformat().replace("+00:00", "Z"),
                    target_depth_m=depth,
                    actual_depth_m=depth,
                    position=dict(local_x_m=x, local_north_m=north, reference_id=REFERENCE),
                    parameters=parameters,
                    quality="valid",
                    quality_reason="Synthetic research fixture; valid is a fixture label, not a calibration or field validation."
                    + (" Deliberate synthetic DO model outlier." if outlier else ""),
                    calibration_id=None,
                    raw_samples=raw,
                )
                MeasurementIn.model_validate(packet)
                measurements.append(packet)
    return dict(
        metadata=dict(
            fixture_version=REFERENCE,
            source="simulated",
            coordinate_reference=REFERENCE,
            year=year,
            months=months,
            description="Fictitious local coordinates and monthly synthetic values; no pond survey, device telemetry or field validation.",
            model_outlier=dict(measurement_id=outlier_id, parameter="do", description="Deliberate synthetic model outlier; not an observed environmental event."),
        ),
        missions=missions,
        measurements=measurements,
    )


def send_fixture(client, fixture):
    """Send immutable packets and return creation/retry counts without credentials."""
    counts = dict(missions_created=0, missions_existing=0, measurements_created=0, measurements_existing=0)
    for kind in ("missions", "measurements"):
        for packet in fixture[kind]:
            response = client.post(f"/api/v1/{kind}", json=packet)
            if response.status_code not in (200, 201):
                raise RuntimeError(f"{kind} ingestion failed (HTTP {response.status_code}); no conflicting record was overwritten.")
            if response.json().get("id") != packet["id"]:
                raise RuntimeError("The API did not acknowledge the submitted packet ID.")
            counts[f"{kind}_{'created' if response.status_code == 201 else 'existing'}"] += 1
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000")
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--months", type=int, choices=range(1, 13), default=12)
    parser.add_argument("--generate-only", action="store_true", help="Print fixture JSON without contacting the API; no token needed")
    parser.add_argument("--output", type=Path, help="Save fixture JSON; combine with --generate-only to avoid API writes")
    args = parser.parse_args()
    try:
        fixture = build_fixture(args.year, args.months)
    except ValueError as error:
        parser.error(str(error))
    if args.output:
        args.output.write_text(json.dumps(fixture, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.generate_only:
        if not args.output:
            print(json.dumps(fixture, ensure_ascii=False, indent=2))
        else:
            print(json.dumps(dict(source="simulated", missions=len(fixture["missions"]), measurements=len(fixture["measurements"]))))
        return
    token = os.environ.get("AQUATWIN_INGEST_TOKEN")
    if not token:
        parser.error("Set AQUATWIN_INGEST_TOKEN in the environment; never put it in fixture JSON or frontend variables")
    try:
        with httpx.Client(base_url=args.url, headers={"Authorization": f"Bearer {token}"}, timeout=15) as client:
            counts = send_fixture(client, fixture)
    except httpx.HTTPError:
        parser.exit(1, "API connection failed. Check the local API and retry; packet IDs and payloads remain unchanged.\n")
    except (RuntimeError, ValueError) as error:
        parser.exit(1, str(error) + "\n")
    print(json.dumps(dict(source="simulated", reference=REFERENCE, **counts)))


if __name__ == "__main__":
    main()
