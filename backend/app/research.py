"""Read-only bounded research over explicit persistent measurement selections."""

import math
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
import numpy as np
from pydantic import AwareDatetime, Field, FiniteFloat, field_validator, model_validator

from .analysis import predict as idw_predict
from .db import connect
from .research_math import GaussianProcess, cross_validation, gp_predictions, recommendations
from .schemas import Name, ParameterName, StrictModel, UNITS

router = APIRouter(prefix="/api/v1/research", tags=["research"])
MAX_RAW = 10000
MAX_OBSERVATIONS = 1000  # A year of monthly surveys at 24 stations is about 700.
MAX_POINTS = 800
ENU_REFERENCE = "wgs84-enu-v1"
NUMERIC_LIMIT = 1e100


class Origin(StrictModel):
    latitude: Annotated[FiniteFloat, Field(ge=-90, le=90)]
    longitude: Annotated[FiniteFloat, Field(ge=-180, le=180)]


class QueryPoint(StrictModel):
    x_m: Annotated[FiniteFloat, Field(ge=-1e7, le=1e7)]
    north_m: Annotated[FiniteFloat, Field(ge=-1e7, le=1e7)]
    depth_m: Annotated[FiniteFloat, Field(ge=0, le=10000)]


class Selection(StrictModel):
    mission_ids: list[UUID] = Field(min_length=1, max_length=24)
    parameter: ParameterName
    reference_id: Name
    start: AwareDatetime | None = None
    end: AwareDatetime | None = None
    origin: Origin | None = None

    @field_validator("start", "end")
    @classmethod
    def utc(cls, value):
        return value.astimezone(timezone.utc) if value else value

    @model_validator(mode="after")
    def validate_selection(self):
        if len(set(self.mission_ids)) != len(self.mission_ids):
            raise ValueError("Select each mission only once")
        if self.start and self.end and self.start > self.end:
            raise ValueError("Start must precede end")
        if (self.reference_id == ENU_REFERENCE) != (self.origin is not None):
            raise ValueError("wgs84-enu-v1 requires an explicit origin; local references must not specify origin")
        return self


class ResearchIn(Selection):
    points: list[QueryPoint] = Field(default_factory=list, max_length=MAX_POINTS)
    depth_scale: Annotated[FiniteFloat, Field(gt=0, le=100)] = 1
    power: Annotated[FiniteFloat, Field(ge=1, le=4)] = 2
    radius_m: Annotated[FiniteFloat, Field(gt=0, le=100000)] = 20
    gp_length_m: Annotated[FiniteFloat, Field(ge=1e-6, le=100000)] = 10
    gp_noise: Annotated[FiniteFloat, Field(ge=0, le=10)] = 0.1
    recommendation_count: Annotated[int, Field(strict=True, ge=0, le=10)] = 5

    @model_validator(mode="after")
    def bounded_enu(self):
        if self.reference_id == ENU_REFERENCE and any(math.hypot(p.x_m, p.north_m) > 5000 for p in self.points):
            raise ValueError("ENU query points must be within 5 km of the explicit origin")
        return self


class TimelineIn(Selection):
    period: Literal["day", "week", "month", "season", "year"] = "month"


def ecef(latitude, longitude):
    latitude, longitude = math.radians(latitude), math.radians(longitude)
    a, e2 = 6378137.0, 6.6943799901413165e-3
    n = a / math.sqrt(1 - e2 * math.sin(latitude) ** 2)
    return (n * math.cos(latitude) * math.cos(longitude),
            n * math.cos(latitude) * math.sin(longitude),
            n * (1 - e2) * math.sin(latitude))


def gnss_to_enu(latitude, longitude, origin):
    """WGS84 ellipsoid at zero altitude, projected to the explicit tangent plane."""
    xyz, base = ecef(latitude, longitude), ecef(origin.latitude, origin.longitude)
    dx, dy, dz = (p - q for p, q in zip(xyz, base))
    # Full chord distance prevents distant/antipodal points projecting near XY=0.
    if math.hypot(dx, dy, dz) > 5000:
        raise ValueError("GNSS observation is farther than 5 km from the explicit origin")
    lat, lon = math.radians(origin.latitude), math.radians(origin.longitude)
    return (-math.sin(lon) * dx + math.cos(lon) * dy,
            -math.sin(lat) * math.cos(lon) * dx - math.sin(lat) * math.sin(lon) * dy + math.cos(lat) * dz)


def load_rows(body):
    with connect() as conn:
        missions = conn.execute("SELECT id,source FROM missions WHERE id=ANY(%s)", (body.mission_ids,)).fetchall()
        if len(missions) != len(body.mission_ids):
            raise HTTPException(404, "One or more selected missions do not exist")
        sources = {m["source"] for m in missions}
        if len(sources) != 1:
            raise HTTPException(422, "Research cannot combine simulated and device missions")
        rows = conn.execute(
            """SELECT m.payload,q.payload AS review FROM measurements m
            LEFT JOIN LATERAL (SELECT payload FROM quality_reviews WHERE measurement_id=m.id ORDER BY revision DESC LIMIT 1) q ON true
            WHERE m.mission_id=ANY(%s) AND (%s::timestamptz IS NULL OR m.measured_at>=%s)
              AND (%s::timestamptz IS NULL OR m.measured_at<=%s)
            ORDER BY m.measured_at,m.id LIMIT 10001""",
            (body.mission_ids, body.start, body.start, body.end, body.end),
        ).fetchall()
    if len(rows) > MAX_RAW:
        raise HTTPException(413, "Narrow the time/mission selection (more than 10000 raw measurements)")
    return sources.pop(), rows


def select_observations(rows, body, *, bounded=True):
    latest = {}
    for row in rows:
        p = row["payload"]
        latest[(p["mission_id"], p["station_id"], p["target_depth_m"])] = row
    excluded = dict(parameter_missing=0, quality=0, coordinate_reference=0, outside_origin=0)
    observations = []
    for row in latest.values():
        p = row["payload"]
        parameter = p["parameters"].get(body.parameter)
        if parameter is None:
            excluded["parameter_missing"] += 1
            continue
        assessment = (row["review"] or {}).get("parameters", {}).get(body.parameter)
        if (assessment["status"] if assessment else p["quality"]) != "valid":
            excluded["quality"] += 1
            continue
        pos = p["position"]
        if body.reference_id == ENU_REFERENCE:
            if pos.get("latitude") is None or pos.get("longitude") is None:
                excluded["coordinate_reference"] += 1
                continue
            try:
                x, north = gnss_to_enu(pos["latitude"], pos["longitude"], body.origin)
            except ValueError:
                excluded["outside_origin"] += 1
                continue
        elif pos.get("reference_id") == body.reference_id and pos.get("local_x_m") is not None:
            x, north = pos["local_x_m"], pos["local_north_m"]
        else:
            excluded["coordinate_reference"] += 1
            continue
        value, depth = parameter["value"], p["actual_depth_m"]
        if not all(math.isfinite(v) for v in (x, north, depth, value)) or max(abs(x), abs(north)) > 1e7 or depth > 10000 or abs(value) > NUMERIC_LIMIT:
            raise HTTPException(422, "Selected observations exceed the research numeric limits; narrow/review the selection")
        observations.append(dict(id=p["id"], mission_id=p["mission_id"], station_id=p["station_id"],
                                 measured_at=p["measured_at"], x_m=x, north_m=north,
                                 depth_m=depth, target_depth_m=p["target_depth_m"], value=value,
                                 sensor_id=parameter["sensor_id"], quality_source="review" if assessment else "ingest",
                                 calibration_id=assessment.get("calibration_id") if assessment else None,
                                 latitude=pos.get("latitude"), longitude=pos.get("longitude"),
                                 reference_id=body.reference_id))
    observations.sort(key=lambda o: (o["mission_id"], o["station_id"], o["target_depth_m"], o["id"]))
    if bounded and len(observations) > MAX_OBSERVATIONS:
        raise HTTPException(413, f"Narrow the selection (more than {MAX_OBSERVATIONS} GP observations)")
    return observations, excluded


def ensure_finite(value):
    if isinstance(value, float) and not math.isfinite(value):
        raise HTTPException(422, "Research calculation exceeded finite numeric limits; adjust the selection/settings")
    if isinstance(value, dict):
        for child in value.values():
            ensure_finite(child)
    elif isinstance(value, (list, tuple)):
        for child in value:
            ensure_finite(child)
    return value


@router.post("")
def research(body: ResearchIn):
    source, rows = load_rows(body)
    observations, excluded = select_observations(rows, body)
    points = [p.model_dump() for p in body.points]
    try:
        validation, anomalies = cross_validation(observations, body)
        model = GaussianProcess(observations, body.depth_scale, body.gp_length_m, body.gp_noise) if observations else None
        gp = gp_predictions(model, observations, points, body.depth_scale, body.radius_m)
        predictions = [dict(**point, idw=idw_predict(observations, point, body.depth_scale, body.power, body.radius_m), gp=result)
                       for point, result in zip(points, gp)]
        suggested = recommendations(model, observations, points, body)
    except (np.linalg.LinAlgError, FloatingPointError, OverflowError):
        raise HTTPException(422, "GP calculation is numerically unstable; review observations/settings") from None
    except ValueError as error:
        raise HTTPException(413, str(error)) from None
    return ensure_finite(dict(
        schema_version=1, source=source, unit=UNITS[body.parameter], parameter=body.parameter,
        reference_id=body.reference_id, settings=body.model_dump(mode="json"), observations=observations,
        excluded=excluded, predictions=predictions, validation=validation,
        recommendations=suggested, anomalies=anomalies,
        recommendation_method="Greedy expected mean posterior latent-variance reduction over the supplied supported candidate grid, conditioning on earlier suggested samples with the declared noise; spacing is length/4 in scaled 3D metres. Score unit is parameter-unit squared; returned std is the initial pre-batch GP SD.",
        limits=[
            "Fixed unit-amplitude RBF GP; train-only mean/SD normalization (one-unit amplitude for constant folds), no hyperparameter optimization. gp_noise is normalized observation-noise SD; Cholesky jitter is 1e-10.",
            "GP uses all selected observations; outputs are masked outside the nearest-support radius. IDW uses radius-local neighbors. Radius is not a pond boundary or confidence guarantee.",
            "Prediction SD and 95% intervals are conditional latent-model uncertainty, not calibrated field confidence. CV intervals include declared noise; anomalies are model/data discrepancy candidates, not environmental diagnoses.",
            "Selections may combine explicitly chosen same-source missions; station CV withholds all selected times/depths of a station, not an independent future-time validation.",
            "Recommendations concern only supplied candidates, do not assess pond boundary, bathymetry, hazards, route feasibility or physical sampling safety, and issue no device commands.",
            "WGS84 ENU requires an explicit origin, assumes ellipsoid height zero and is restricted to 5 km. Tangent-plane coordinates are not surveyed bathymetry or verified field GNSS accuracy.",
        ]))


def calendar_bin(at, period):
    if period == "day":
        start = at.replace(hour=0, minute=0, second=0, microsecond=0)
        return start, start + timedelta(days=1)
    if period == "week":
        start = at.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=at.weekday())
        return start, start + timedelta(days=7)
    month = 1 if period == "year" else ((at.month - 1) // 3) * 3 + 1 if period == "season" else at.month
    start = datetime(at.year, month, 1, tzinfo=timezone.utc)
    step = 12 if period == "year" else 3 if period == "season" else 1
    next_month = month + step
    end = datetime(at.year + (next_month - 1) // 12, (next_month - 1) % 12 + 1, 1, tzinfo=timezone.utc)
    return start, end


@router.post("/timeline")
def timeline(body: TimelineIn):
    source, rows = load_rows(body)
    try:
        exclusive_end = body.end + timedelta(microseconds=1) if body.end else None
    except OverflowError:
        raise HTTPException(422, "Request end has no representable exclusive microsecond boundary") from None
    bins = {}
    for row in rows:
        at = datetime.fromisoformat(row["payload"]["measured_at"].replace("Z", "+00:00")).astimezone(timezone.utc)
        try:
            start, end = calendar_bin(at, body.period)
        except (ValueError, OverflowError):
            raise HTTPException(422, "Observation date exceeds representable calendar boundaries") from None
        bins.setdefault((start, end), []).append(row)
    if len(bins) > 120:
        raise HTTPException(413, "More than 120 observed calendar bins; choose a coarser period or narrower dates")
    frames = []
    excluded_total = dict(parameter_missing=0, quality=0, coordinate_reference=0, outside_origin=0)
    for (start, end), members in sorted(bins.items()):
        observations, excluded = select_observations(members, body, bounded=False)
        for key, count in excluded.items():
            excluded_total[key] += count
        if not observations:
            continue
        values = [o["value"] for o in observations]
        magnitude = max(map(abs, values)) or 1
        scaled = np.asarray(values) / magnitude
        frame_start = max(start, body.start) if body.start else start
        frame_end = min(end, exclusive_end) if exclusive_end else end
        frames.append(dict(start=frame_start.isoformat(), end=frame_end.isoformat(),
                           calendar_start=start.isoformat(), calendar_end=end.isoformat(), count=len(values),
                           mean=float(np.mean(scaled)) * magnitude, min=min(values), max=max(values),
                           std=float(np.std(scaled, ddof=1)) * magnitude if len(values) > 1 else None))
    return ensure_finite(dict(frames=frames, source=source, unit=UNITS[body.parameter], parameter=body.parameter,
                              reference_id=body.reference_id, settings=body.model_dump(mode="json"), excluded=excluded_total,
                              limits=["UTC calendar bins: day; Monday-start week; month; Jan/Apr/Jul/Oct quarter (season); calendar year. Frame end is exclusive; the overall request end is inclusive.",
                                      "Only nonempty accepted-observation bins are returned. Within each bin choose the latest attempt per mission/station/target before parameter, review quality and coordinate filtering; invalid latest attempts do not resurrect earlier valid ones.",
                                      "Statistics summarize accepted observations, not a reconstructed continuous pond state, temporal interpolation or field-validated seasonal inference. SD is sample SD; one observation has no SD.",
                                      "At most 24 same-source missions, 10000 raw rows and 120 observed bins. GNSS ENU needs explicit origin within 5 km; no surveyed bathymetry is inferred."]))
