import json
import statistics
import sys
from datetime import datetime, timezone

import httpx
import pytest

from app.schemas import MeasurementIn, MissionIn
from send_research_fixture import build_fixture, main, send_fixture


def test_full_year_has_contract_valid_repeated_sites_and_no_fictitious_gps_or_calibration():
    fixture = build_fixture(2026, 12)
    assert len(fixture["missions"]) == 12
    assert len(fixture["measurements"]) == 180
    mission_ids = {str(MissionIn.model_validate(m).id) for m in fixture["missions"]}
    assert len(mission_ids) == 12
    assert all(m["source"] == "simulated" and m["name"].startswith("Sentetik araştırma | ") for m in fixture["missions"])
    measurements = [MeasurementIn.model_validate(p) for p in fixture["measurements"]]
    assert len({p.id for p in measurements}) == 180
    assert {p.measured_at.month for p in measurements} == set(range(1, 13))
    for month in range(1, 13):
        selected = [p for p in measurements if p.measured_at.month == month]
        assert len({p.station_id for p in selected}) == 5
        assert {p.actual_depth_m for p in selected} == {1, 2, 3}
    for packet in measurements:
        assert str(packet.mission_id) in mission_ids
        assert packet.source == "simulated"
        assert packet.measured_at.year == 2026 and packet.measured_at.utcoffset() == timezone.utc.utcoffset(None)
        assert packet.position.reference_id == "research-fixture-v1"
        assert packet.position.latitude is None and packet.position.longitude is None
        assert packet.calibration_id is None
        assert set(packet.parameters) == {"temp", "ph", "do", "ec"}
        for name, aggregate in packet.parameters.items():
            assert statistics.mean(raw.parameters[name].value for raw in packet.raw_samples) == pytest.approx(aggregate.value, abs=1e-6)


def test_retry_and_smaller_month_selection_preserve_identity_and_payload():
    first = build_fixture(2026, 12)
    assert first == build_fixture(2026, 12)
    subset = build_fixture(2026, 3)
    assert subset["missions"] == first["missions"][:3]
    assert subset["measurements"] == first["measurements"][:45]
    other_year = build_fixture(2027, 3)
    assert {p["id"] for p in subset["measurements"]}.isdisjoint(p["id"] for p in other_year["measurements"])
    assert all(datetime.fromisoformat(p["measured_at"].replace("Z", "+00:00")).year == 2027 for p in other_year["measurements"])


def test_seasonal_signal_and_one_declared_model_outlier_remain_explicitly_synthetic():
    fixture = build_fixture()
    records = fixture["measurements"]
    jan = records[0]["parameters"]["temp"]["value"]
    jul = records[90]["parameters"]["temp"]["value"]
    assert jul - jan > 5
    marked = [p for p in records if "model outlier" in p["quality_reason"]]
    assert len(marked) == 1
    outlier = marked[0]
    assert outlier["id"] == fixture["metadata"]["model_outlier"]["measurement_id"]
    peers = [p["parameters"]["do"]["value"] for p in records[:15] if p["id"] != outlier["id"] and p["actual_depth_m"] == 3]
    assert outlier["parameters"]["do"]["value"] - statistics.median(peers) > 5
    assert outlier["quality"] == "valid" and "not a calibration or field validation" in outlier["quality_reason"]


def test_sender_retries_same_api_payloads_without_creating_more_records():
    saved = {}

    def endpoint(request):
        packet = json.loads(request.content)
        key = (request.url.path, packet["id"])
        if key in saved:
            assert saved[key] == packet
            status = 200
        else:
            saved[key] = packet
            status = 201
        return httpx.Response(status, json=packet)

    with httpx.Client(base_url="http://fixture.invalid", transport=httpx.MockTransport(endpoint)) as client:
        first = send_fixture(client, build_fixture(months=1))
        again = send_fixture(client, build_fixture(months=1))
    assert first == dict(missions_created=1, missions_existing=0, measurements_created=15, measurements_existing=0)
    assert again == dict(missions_created=0, missions_existing=1, measurements_created=0, measurements_existing=15)
    assert len(saved) == 16


def test_generate_only_writes_data_without_credentials_or_network(monkeypatch, tmp_path, capsys):
    output = tmp_path / "fixture.json"
    secret = "must-not-be-exported-test-token"
    monkeypatch.setenv("AQUATWIN_INGEST_TOKEN", secret)
    monkeypatch.setattr(sys, "argv", ["send_research_fixture.py", "--generate-only", "--months", "1", "--output", str(output)])
    monkeypatch.setattr(httpx, "Client", lambda **kwargs: pytest.fail("Generation must not contact the network"))
    main()
    content = output.read_text(encoding="utf-8")
    assert secret not in content + capsys.readouterr().out
    assert len(json.loads(content)["measurements"]) == 15


def test_generate_only_prints_without_requiring_a_token(monkeypatch, capsys):
    monkeypatch.delenv("AQUATWIN_INGEST_TOKEN", raising=False)
    monkeypatch.setattr(sys, "argv", ["send_research_fixture.py", "--generate-only", "--months", "1"])
    main()
    fixture = json.loads(capsys.readouterr().out)
    assert len(fixture["missions"]) == 1 and len(fixture["measurements"]) == 15


def test_conflicting_server_record_stops_further_ingestion():
    calls = []

    def endpoint(request):
        calls.append(request.url.path)
        return httpx.Response(409, json={"detail": "Conflict"})

    with httpx.Client(base_url="http://fixture.invalid", transport=httpx.MockTransport(endpoint)) as client:
        with pytest.raises(RuntimeError, match="HTTP 409"):
            send_fixture(client, build_fixture(months=1))
    assert calls == ["/api/v1/missions"]


@pytest.mark.parametrize("year,months", [(0, 12), (2026, 0), (2026, 13), (2026, True)])
def test_invalid_calendar_selection_is_rejected(year, months):
    with pytest.raises(ValueError):
        build_fixture(year, months)


def test_pond_layout_covers_the_outline_without_touching_the_first_data_set():
    fixture = build_fixture(2026, 12, "pond")
    first = build_fixture(2026, 12)
    assert first["metadata"]["fixture_version"] == "research-fixture-v1"
    assert len(fixture["missions"]) == 12 and len(fixture["measurements"]) == 12 * 58
    assert {m["id"] for m in fixture["missions"]}.isdisjoint(m["id"] for m in first["missions"])
    assert all(m["source"] == "simulated" and m["name"].startswith("Sentetik gölet | ") for m in fixture["missions"])
    packets = [MeasurementIn.model_validate(p) for p in fixture["measurements"]]
    assert {p.position.reference_id for p in packets} == {"demo-pond-v1"}
    assert len({p.station_id for p in packets}) == 24
    assert all(p.position.latitude is None and p.calibration_id is None for p in packets)
    assert fixture["metadata"]["model_outlier"] is None
