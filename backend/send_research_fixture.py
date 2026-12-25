"""Deterministic monthly synthetic research data; never a live device or field record.

Generate locally without credentials:
    python backend/send_research_fixture.py --generate-only --output research.json
Add --layout pond for 24 invented stations spread over the outline of the METU NCC pond.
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
# Evenly spread over the satellite outline in src/shoreline.js (local metres east, north). The number
# of depths follows the demo's schematic bed. Neither the places nor the depths were surveyed.
POND_REFERENCE = "demo-pond-v1"
POND_STATIONS = (
    ("G01", -2, 45, 2), ("G02", 13, 45, 2), ("G03", -9, 33, 2), ("G04", 23, 29, 2),
    ("G05", 7, 28, 3), ("G06", -18, 21, 2), ("G07", -44, 15, 2), ("G08", -32, 15, 3),
    ("G09", -4, 14, 3), ("G10", 30, 13, 2), ("G11", 12, 11, 3), ("G12", -20, 4, 3),
    ("G13", -37, -3, 2), ("G14", -6, -3, 3), ("G15", 21, -3, 3), ("G16", 36, -3, 2),
    ("G17", 7, -8, 3), ("G18", -24, -13, 3), ("G19", -42, -20, 2), ("G20", -9, -20, 3),
    ("G21", 24, -21, 2), ("G22", 6, -25, 2), ("G23", -28, -30, 2), ("G24", -13, -37, 2),
)


def research_values(seasonal, depth, x, north):
    return {
        "temp": 22 + 4.5 * seasonal - 0.7 * depth + 0.015 * x + 0.01 * north,
        "ph": 7.8 + 0.1 * seasonal - 0.02 * depth + 0.0007 * north,
        "do": 9.4 - 0.6 * depth - 0.8 * seasonal + 0.006 * north + 0.004 * x,
        "ec": 650 + 35 * seasonal + x + 0.5 * depth,
    }


def pond_values(seasonal, depth, x, north):
    """Invented smooth pattern: the north arm and the west bay differ from the middle."""
    arm = math.exp(-((x - 8) ** 2 + (north - 45) ** 2) / (2 * 16**2))
    bay = math.exp(-((x + 38) ** 2 + (north + 18) ** 2) / (2 * 14**2))
    return {
        "temp": 22 + 4.5 * seasonal - 0.9 * depth + 1.4 * arm + 0.7 * bay,
        "ph": 7.8 + 0.1 * seasonal - 0.05 * depth + 0.35 * arm,
        "do": 9.2 - 0.8 * depth - 0.8 * seasonal + 1.4 * arm - 1.8 * bay,
        "ec": 650 + 35 * seasonal + 2 * depth + 70 * bay - 30 * arm,
    }


LAYOUTS = {
    "research": dict(
        reference=REFERENCE, version=REFERENCE, name="Sentetik araştırma", values=research_values,
        stations=tuple((name, x, north, len(DEPTHS)) for name, x, north in STATIONS), outlier=True,
    ),
    "pond": dict(
        reference=POND_REFERENCE, version="research-pond-v1", name="Sentetik gölet", values=pond_values,
        stations=POND_STATIONS, outlier=False,
    ),
}


def build_fixture(year=2026, months=12, layout="research"):
    """Return source-labelled data using a fictitious local metre frame, without GPS.

    The research layout repeats a smooth seasonal field at five sites and three depths;
    the pond layout does so at 24 invented sites inside the pond outline. In the first, one
    January DO value is deliberately displaced to exercise model outlier review;
    its raw window remains centred on that synthetic value. No calibration or
    statistical confidence is fabricated.
    """
    if not isinstance(year, int) or isinstance(year, bool) or not 1 <= year <= 9999:
        raise ValueError("year must be an integer between 1 and 9999")
    if not isinstance(months, int) or isinstance(months, bool) or not 1 <= months <= 12:
        raise ValueError("months must be an integer between 1 and 12")
    plan = LAYOUTS[layout]
    reference, version = plan["reference"], plan["version"]
    missions, measurements = [], []
    outlier_id = None
    for month in range(1, months + 1):
        mission_id = uuid5(NAMESPACE, f"{version}/{year:04d}-{month:02d}")
        mission = dict(
            id=str(mission_id),
            name=f"{plan['name']} | {year:04d}-{month:02d}",
            source="simulated",
        )
        MissionIn.model_validate(mission)
        missions.append(mission)
        seasonal = math.sin(2 * math.pi * (month - 4) / 12)
        for station_index, (station_id, x, north, depth_count) in enumerate(plan["stations"]):
            for depth_index, depth in enumerate(DEPTHS[:depth_count]):
                values = plan["values"](seasonal, depth, x, north)
                outlier = plan["outlier"] and month == 1 and station_id == "R05" and depth == 3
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
                amplitudes = {"temp": 0.1, "ph": 0.01, "do": 0.1, "ec": 1}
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
                    position=dict(local_x_m=x, local_north_m=north, reference_id=reference),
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
            fixture_version=version,
            source="simulated",
            coordinate_reference=reference,
            year=year,
            months=months,
            description="Fictitious local coordinates and monthly synthetic values; no pond survey, device telemetry or field validation.",
            model_outlier=outlier_id and dict(measurement_id=outlier_id, parameter="do", description="Deliberate synthetic model outlier; not an observed environmental event."),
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
    parser.add_argument("--layout", choices=sorted(LAYOUTS), default="research", help="research: five sites; pond: 24 invented sites inside the pond outline")
    parser.add_argument("--generate-only", action="store_true", help="Print fixture JSON without contacting the API; no token needed")
    parser.add_argument("--output", type=Path, help="Save fixture JSON; combine with --generate-only to avoid API writes")
    args = parser.parse_args()
    try:
        fixture = build_fixture(args.year, args.months, args.layout)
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
    print(json.dumps(dict(source="simulated", reference=LAYOUTS[args.layout]["reference"], **counts)))


if __name__ == "__main__":
    main()
