"""Numerical research checks and persistent PostgreSQL contract checks."""

import math
from uuid import UUID, uuid4

import numpy as np
import pytest
from pydantic import ValidationError

from psycopg.types.json import Jsonb
from app.db import connect
from app.research import Origin, ResearchIn, calendar_bin, gnss_to_enu
from app.research_math import GaussianProcess, cross_validation, gp_predictions, recommendations, station_groups
from send_sample import sample
from test_api import client, headers, mission
from test_plans import operator_settings, login
from test_quality import assessment


def observation(name, x, value, *, station=None, depth=1, north=0):
    return dict(id=name, mission_id="numeric-fixture", station_id=station or name,
                measured_at="2026-01-01T00:00:00Z", x_m=x, north_m=north,
                depth_m=depth, target_depth_m=depth, value=value)


def settings(**changes):
    return ResearchIn(mission_ids=[uuid4()], parameter="temp", reference_id="test-local",
                      **changes)


def query(*missions, **changes):
    return dict(mission_ids=[m["id"] for m in missions], parameter="temp",
                reference_id="test-local", radius_m=100, gp_length_m=10,
                points=[dict(x_m=5, north_m=0, depth_m=1)], **changes)


def add(client, headers, mission, station, x, value, at="2026-01-01T00:00:00Z", *, depth=1,
        quality="valid", position=None):
    p = sample(UUID(mission["id"]))
    p.update(id=str(uuid4()), station_id=station, measured_at=at, actual_depth_m=depth,
             target_depth_m=depth, quality=quality, source=mission["source"])
    p["position"] = position or dict(local_x_m=x, local_north_m=0, reference_id="test-local")
    p["parameters"]["temp"]["value"] = value
    result = client.post("/api/v1/measurements", json=p, headers=headers)
    assert result.status_code == 201, result.text
    return p


def test_gp_matches_closed_form_and_preserves_measured_value_separately():
    obs = [observation("left", -1, 10), observation("right", 1, 20)]
    model = GaussianProcess(obs, 1, 1, 0.2)
    point = dict(x_m=0, north_m=0, depth_m=1)
    result = gp_predictions(model, obs, [point], 1, 10)[0]
    expected_variance = 1 - 2 * math.exp(-1) / (1 + math.exp(-2) + 0.2 ** 2 + 1e-10)
    assert result["value"] == pytest.approx(15)
    assert result["std"] == pytest.approx(5 * math.sqrt(expected_variance))
    exact = gp_predictions(model, obs, [obs[0]], 1, 10)[0]
    assert exact["kind"] == "gp_estimate"
    assert exact["observation"]["value"] == 10
    assert exact["value"] != exact["observation"]["value"]  # Noise causes GP smoothing.
    outside = gp_predictions(model, obs, [dict(point, x_m=100)], 1, 10)[0]
    assert outside["value"] is None and outside["std"] is None
    assert outside["lower95"] is None and outside["kind"] == "no_support"


def test_gp_density_reduces_variance_and_collocated_zero_noise_is_finite():
    point = dict(x_m=2, north_m=0, depth_m=1)
    sparse = [observation("A", 0, 7)]
    dense = sparse + [observation("B", 2, 7)]
    sd_sparse = gp_predictions(GaussianProcess(sparse, 1, 2, 0.1), sparse, [point], 1, 10)[0]["std"]
    sd_dense = gp_predictions(GaussianProcess(dense, 1, 2, 0.1), dense, [point], 1, 10)[0]["std"]
    assert 0 < sd_dense < sd_sparse
    repeated = [observation("A", 0, 10), observation("B", 0, 20)]
    result = gp_predictions(GaussianProcess(repeated, 1, 2, 0), repeated, [repeated[0]], 1, 10)[0]
    assert result["value"] == pytest.approx(15, abs=1e-3)
    assert math.isfinite(result["std"]) and result["std"] >= 0


def test_station_cv_groups_repeated_times_depths_and_collocated_names_without_leakage():
    obs = [observation("A", 0, 100), observation("B", 1, 10), observation("C", 2, 10)]
    validation, candidates = cross_validation(obs, settings(radius_m=100, gp_length_m=1))
    assert validation["gp"]["evaluated"] == 3
    assert candidates[0]["measurement_id"] == "A"
    assert abs(candidates[0]["z_score"]) > 50  # Train-only constant-fold amplitude, not outlier-inflated SD.
    assert "not a confirmed environmental alert" in candidates[0]["reason"]
    aliases = [observation("one", 0, 1, station="S", depth=1),
               observation("two", 10, 2, station="S", depth=2),
               observation("three", 10, 3, station="alias", depth=3)]
    assert len(station_groups(aliases)) == 1
    too_many = [observation(str(i), i, i) for i in range(33)]
    with pytest.raises(ValueError, match="32"):
        cross_validation(too_many, settings())


def test_recommendations_reduce_integrated_variance_instead_of_ranking_farthest_distance():
    obs = [observation("origin", 0, 10)]
    points = [dict(x_m=x, north_m=0, depth_m=1) for x in (0, 1, 3, 3.2, 8)]
    config = settings(radius_m=10, gp_length_m=2, recommendation_count=3)
    suggestions = recommendations(GaussianProcess(obs, 1, 2, 0.1), obs, points, config)
    assert suggestions[0]["x_m"] in (3, 3.2)  # Nearby uncertain grid cluster beats the isolated farthest point.
    assert all(s["x_m"] != 0 and s["score"] > 0 and s["std"] > 0 for s in suggestions)
    assert [s["rank"] for s in suggestions] == list(range(1, len(suggestions) + 1))
    assert len({s["x_m"] for s in suggestions}) == len(suggestions)
    assert abs(suggestions[0]["x_m"] - suggestions[1]["x_m"]) >= 0.5


def test_explicit_wgs84_origin_gives_metre_coordinates_and_rejects_distant_projection():
    origin = Origin(latitude=0, longitude=0)
    assert gnss_to_enu(0, 0, origin) == (0, 0)
    east, north = gnss_to_enu(0, 0.001, origin)
    assert east == pytest.approx(111.3194908, abs=1e-6) and north == 0
    with pytest.raises(ValueError, match="5 km"):
        gnss_to_enu(0, 180, origin)  # Antipodal XY looks close, full ECEF chord does not.
    with pytest.raises(ValidationError, match="explicit origin"):
        ResearchIn(mission_ids=[uuid4()], parameter="temp", reference_id="wgs84-enu-v1")
    with pytest.raises(ValidationError, match="within 5 km"):
        ResearchIn(mission_ids=[uuid4()], parameter="temp", reference_id="wgs84-enu-v1",
                   origin=origin, points=[dict(x_m=5001, north_m=0, depth_m=1)])


def test_research_reads_persistent_data_without_writes_and_retry_is_idempotent(client, headers):
    m = mission(client, headers)
    first = add(client, headers, m, "A", 0, 10)
    add(client, headers, m, "B", 10, 20)
    add(client, headers, m, "C", 20, 15)
    request = query(m)
    request["points"].append(dict(x_m=0, north_m=0, depth_m=1))
    before = client.get(f"/api/v1/measurements?mission_id={m['id']}").json()["total"]
    response = client.post("/api/v1/research", json=request)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["source"] == "simulated" and result["schema_version"] == 1
    assert result["predictions"][0]["idw"]["value"] == 15
    assert result["predictions"][1]["idw"]["kind"] == "measured"
    assert result["predictions"][1]["gp"]["observation"]["measurement_id"] == first["id"]
    assert result["validation"]["gp"]["evaluated"] == 3
    assert client.post("/api/v1/research", json=request).json() == result
    assert client.post("/api/v1/measurements", json=first, headers=headers).status_code == 200
    assert client.get(f"/api/v1/measurements?mission_id={m['id']}").json()["total"] == before


def test_latest_selection_quality_reviews_and_explicit_mission_source(client, headers, operator_settings):
    a, b = mission(client, headers), mission(client, headers)
    old = add(client, headers, a, "A", 0, 10)
    add(client, headers, a, "A", 0, 999, "2026-01-01T01:00:00Z", quality="invalid")
    reviewed = add(client, headers, a, "B", 10, 20, quality="unreviewed")
    review = assessment(reviewed)
    review["parameters"]["temp"]["status"] = "valid"
    assert client.put(f"/api/v1/measurements/{reviewed['id']}/quality", json=review, headers=login(client)).status_code == 200
    add(client, headers, b, "B", 10, 30)  # Same station/target, separate mission must remain separate.
    result = client.post("/api/v1/research", json=query(a, b)).json()
    assert len(result["observations"]) == 2 and result["excluded"]["quality"] == 1
    assert old["id"] not in {o["id"] for o in result["observations"]}
    assert any(o["quality_source"] == "review" for o in result["observations"])
    assert len({o["mission_id"] for o in result["observations"]}) == 2
    device = mission(client, headers, source="device")
    assert client.post("/api/v1/research", json=query(a, device)).status_code == 422
    assert client.post("/api/v1/research", json=query(dict(id=str(uuid4())))).status_code == 404


def test_gnss_api_preserves_original_coordinates_and_explicit_reference_exclusions(client, headers):
    m = mission(client, headers)
    p = add(client, headers, m, "geo", 0, 10, position=dict(latitude=35, longitude=33))
    add(client, headers, m, "distant", 0, 20, position=dict(latitude=36, longitude=33))
    add(client, headers, m, "local", 2, 30)
    request = query(m)
    request.update(reference_id="wgs84-enu-v1", origin=dict(latitude=35, longitude=33))
    result = client.post("/api/v1/research", json=request).json()
    assert len(result["observations"]) == 1
    o = result["observations"][0]
    assert o["id"] == p["id"] and o["latitude"] == 35 and o["longitude"] == 33
    assert o["x_m"] == 0 and o["north_m"] == 0
    assert result["excluded"]["outside_origin"] == 1 and result["excluded"]["coordinate_reference"] == 1


def test_timeline_bucket_boundaries_invalid_latest_and_earlier_bin_preservation(client, headers):
    m = mission(client, headers)
    add(client, headers, m, "A", 0, 10, "2026-01-01T10:00:00Z")
    add(client, headers, m, "A", 0, 999, "2026-01-01T11:00:00Z", quality="invalid")
    add(client, headers, m, "B", 10, 20, "2026-01-01T12:00:00Z")
    add(client, headers, m, "A", 0, 30, "2026-01-02T00:00:00Z")
    add(client, headers, m, "A", 0, 999, "2026-01-03T00:00:00Z", quality="invalid")
    request = {k: v for k, v in query(m).items() if k not in {"points", "radius_m", "gp_length_m"}}
    request.update(period="day")
    response = client.post("/api/v1/research/timeline", json=request)
    assert response.status_code == 200, response.text
    frames = response.json()["frames"]
    assert [f["mean"] for f in frames] == [20, 30]
    assert [f["count"] for f in frames] == [1, 1] and frames[0]["std"] is None
    assert frames[0]["end"] == frames[1]["start"] == "2026-01-02T00:00:00+00:00"
    request.update(end="2026-01-02T00:00:00Z")  # Inclusive request end still includes exact midnight only once.
    assert len(client.post("/api/v1/research/timeline", json=request).json()["frames"]) == 2


def test_timeline_clips_frame_replay_to_requested_submonth_and_handles_max_timestamp(client, headers):
    m = mission(client, headers)
    add(client, headers, m, "A", 0, 10, "2026-01-02T10:00:00Z")
    add(client, headers, m, "B", 10, 20, "2026-01-10T10:00:00Z")
    add(client, headers, m, "C", 20, 30, "2026-01-25T10:00:00Z")
    request = dict(mission_ids=[m["id"]], parameter="temp", reference_id="test-local", period="month",
                   start="2026-01-10T00:00:00Z", end="2026-01-20T23:59:59Z")
    response = client.post("/api/v1/research/timeline", json=request)
    assert response.status_code == 200, response.text
    frame = response.json()["frames"][0]
    assert frame["count"] == 1 and frame["mean"] == 20
    assert frame["start"] == "2026-01-10T00:00:00+00:00"
    assert frame["end"] == "2026-01-20T23:59:59.000001+00:00"
    from datetime import datetime, timedelta
    replay_end = datetime.fromisoformat(frame["end"]) - timedelta(microseconds=1)
    replay = {**query(m), "start": frame["start"], "end": replay_end.isoformat()}
    assert len(client.post("/api/v1/research", json=replay).json()["observations"]) == 1
    request["end"] = "9999-12-31T23:59:59.999999Z"
    assert client.post("/api/v1/research/timeline", json=request).status_code == 422


def test_calendar_bins_handle_year_week_and_quarter_boundaries():
    from datetime import datetime, timezone
    at = datetime(2026, 12, 31, 23, 59, tzinfo=timezone.utc)
    for period, expected_start, expected_end in [
        ("week", "2026-12-28", "2027-01-04"),
        ("month", "2026-12-01", "2027-01-01"),
        ("season", "2026-10-01", "2027-01-01"),
        ("year", "2026-01-01", "2027-01-01"),
    ]:
        start, end = calendar_bin(at, period)
        assert start.date().isoformat() == expected_start and end.date().isoformat() == expected_end


def test_empty_data_limits_missing_parameters_and_numeric_guards(client, headers):
    m = mission(client, headers)
    request = query(m)
    result = client.post("/api/v1/research", json=request).json()
    assert result["observations"] == [] and result["recommendations"] == [] and result["anomalies"] == []
    assert result["predictions"][0]["gp"]["std"] is None and result["validation"]["gp"]["rmse"] is None
    timeline = {k: v for k, v in request.items() if k not in {"points", "radius_m", "gp_length_m"}}
    assert client.post("/api/v1/research/timeline", json=timeline).json()["frames"] == []
    assert client.post("/api/v1/research", json={**request, "points": request["points"] * 801}).status_code == 422
    assert client.post("/api/v1/research", json={**request, "mission_ids": request["mission_ids"] * 25}).status_code == 422
    assert client.post("/api/v1/research", json={**request, "gp_length_m": 0}).status_code == 422
    assert client.post("/api/v1/research", json={**request, "origin": dict(latitude=0, longitude=0)}).status_code == 422
    # Ingestion rejects such a value now; an older stored record must still be handled.
    stored = add(client, headers, m, "A", 0, 20)
    stored["parameters"]["temp"]["value"] = 1e101
    with connect() as conn:
        conn.execute("UPDATE measurements SET payload=%s WHERE id=%s", (Jsonb(stored), stored["id"]))
    assert client.post("/api/v1/research", json=request).status_code == 422
    request["parameter"] = "ec"
    missing = client.post("/api/v1/research", json=request).json()
    assert missing["observations"] == [] and missing["excluded"]["parameter_missing"] == 1


def test_observation_and_timeline_bin_resource_limits_are_explicit(client, headers, monkeypatch):
    from datetime import datetime, timedelta, timezone
    m = mission(client, headers)
    monkeypatch.setattr("app.research.MAX_OBSERVATIONS", 200)
    for i in range(201):
        add(client, headers, m, "A", 0, i % 40, depth=i)
    assert client.post("/api/v1/research", json=query(m)).status_code == 413
    history = mission(client, headers)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for i in range(121):
        add(client, headers, history, "A", 0, i % 40, (start + timedelta(days=i)).isoformat())
    request = dict(mission_ids=[history["id"]], parameter="temp", reference_id="test-local", period="day")
    assert client.post("/api/v1/research/timeline", json=request).status_code == 413


def test_numerical_factorization_failure_is_422_not_a_resource_limit(client, headers, monkeypatch):
    import importlib
    research_module = importlib.import_module("app.research")
    m = mission(client, headers)
    add(client, headers, m, "A", 0, 10)

    def failed_factorization(*args):
        raise np.linalg.LinAlgError("Synthetic factorization failure")

    monkeypatch.setattr(research_module, "GaussianProcess", failed_factorization)
    result = client.post("/api/v1/research", json=query(m))
    assert result.status_code == 422 and "numerically unstable" in result.json()["detail"]
