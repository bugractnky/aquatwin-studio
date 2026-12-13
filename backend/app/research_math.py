"""Bounded fixed-kernel spatial research, without fitted hyperparameter claims."""

import math
from datetime import datetime

import numpy as np

from .analysis import predict as idw_predict

MAX_CV_GROUPS = 32
JITTER = 1e-10


def coordinates(observations, depth_scale):
    return np.asarray(
        [[o["x_m"], o["north_m"], o["depth_m"] * depth_scale] for o in observations],
        dtype=float,
    ).reshape(-1, 3)


def rbf(a, b, length):
    delta = (a[:, None, :] - b[None, :, :]) / length
    return np.exp(-0.5 * np.einsum("ijk,ijk->ij", delta, delta))


class GaussianProcess:
    """Unit-amplitude RBF; only training values determine centering/scaling."""

    def __init__(self, observations, depth_scale, length, noise):
        if not observations:
            raise ValueError("A GP requires at least one observation")
        self.observations = observations
        self.depth_scale, self.length, self.noise = depth_scale, length, noise
        self.x = coordinates(observations, depth_scale)
        values = np.asarray([o["value"] for o in observations], dtype=float)
        magnitude = float(np.max(np.abs(values))) or 1.0
        scaled = values / magnitude
        self.mean = float(np.mean(scaled)) * magnitude
        self.scale = float(np.std(scaled)) * magnitude
        # A constant training fold has no empirically estimable amplitude. Use an
        # explicit one-unit amplitude, never the held-out values' variance.
        if self.scale < 1e-12:
            self.scale = 1.0
        normalized = (values / magnitude - self.mean / magnitude) * (magnitude / self.scale)
        kernel = rbf(self.x, self.x, length)
        self.cholesky = np.linalg.cholesky(
            kernel + np.eye(len(values)) * (noise * noise + JITTER)
        )
        self.alpha = np.linalg.solve(self.cholesky.T, np.linalg.solve(self.cholesky, normalized))

    def posterior(self, points, *, covariance=False):
        q = coordinates(points, self.depth_scale)
        cross = rbf(self.x, q, self.length)
        solved = np.linalg.solve(self.cholesky, cross)
        mean = self.mean + self.scale * (cross.T @ self.alpha)
        variance = np.maximum(0.0, 1.0 - np.einsum("ij,ij->j", solved, solved))
        if covariance:
            cov = rbf(q, q, self.length) - solved.T @ solved
            cov = (cov + cov.T) / 2
            np.fill_diagonal(cov, variance)
            return mean, variance, cov
        return mean, variance


def support(observations, point, depth_scale, radius):
    distances = [
        math.hypot(o["x_m"] - point["x_m"], o["north_m"] - point["north_m"],
                   (o["depth_m"] - point["depth_m"]) * depth_scale)
        for o in observations
    ]
    neighbors = sum(d <= radius for d in distances)
    return neighbors, min(distances) if distances else None


def gp_predictions(model, observations, points, depth_scale, radius):
    moments = model.posterior(points) if model is not None and points else None
    results = []
    for i, point in enumerate(points):
        neighbors, nearest = support(observations, point, depth_scale, radius)
        result = dict(value=None, std=None, lower95=None, upper95=None,
                      kind="no_support", neighbors=neighbors, nearest_m=nearest,
                      observation=None)
        if model is not None and neighbors:
            value = float(moments[0][i])
            sd = math.sqrt(float(moments[1][i])) * model.scale
            result.update(value=value, std=sd, lower95=value - 1.96 * sd,
                          upper95=value + 1.96 * sd, kind="gp_estimate")
            exact = [o for o in observations if math.hypot(
                o["x_m"] - point["x_m"], o["north_m"] - point["north_m"],
                (o["depth_m"] - point["depth_m"]) * depth_scale) < 1e-9]
            if exact:
                actual = max(exact, key=lambda o: (datetime.fromisoformat(
                    o["measured_at"].replace("Z", "+00:00")), o["id"]))
                result["observation"] = dict(measurement_id=actual["id"], value=actual["value"],
                                              measured_at=actual["measured_at"])
        results.append(result)
    return results


def station_groups(observations):
    """Union station IDs across missions and different IDs at the same XY."""
    parents = list(range(len(observations)))

    def find(i):
        while parents[i] != i:
            parents[i] = parents[parents[i]]
            i = parents[i]
        return i

    seen_id, seen_xy = {}, {}
    for i, o in enumerate(observations):
        xy = (round(o["x_m"], 6), round(o["north_m"], 6))
        for mapping, key in ((seen_id, o["station_id"]), (seen_xy, xy)):
            if key in mapping:
                parents[find(i)] = find(mapping[key])
            else:
                mapping[key] = i
    groups = {}
    for i in range(len(observations)):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def metrics(errors, total):
    return dict(rmse=math.hypot(*errors) / math.sqrt(len(errors)) if errors else None,
                mae=math.fsum(abs(e) for e in errors) / len(errors) if errors else None,
                evaluated=len(errors), total=total)


def cross_validation(observations, settings):
    groups = station_groups(observations)
    if len(groups) > MAX_CV_GROUPS:
        raise ValueError(f"More than {MAX_CV_GROUPS} physical station groups; narrow the selection")
    idw_errors, gp_errors, covered, anomalies = [], [], [], []
    common_idw, common_gp, common_covered = [], [], []
    for group in groups:
        excluded = set(group)
        train = [o for i, o in enumerate(observations) if i not in excluded]
        if not train:
            continue
        actual = [observations[i] for i in group]
        model = GaussianProcess(train, settings.depth_scale, settings.gp_length_m, settings.gp_noise)
        predictions = gp_predictions(model, train, actual, settings.depth_scale, settings.radius_m)
        for observation, gp in zip(actual, predictions):
            idw = idw_predict(train, observation, settings.depth_scale, settings.power, settings.radius_m)
            if idw["value"] is not None:
                idw_errors.append(idw["value"] - observation["value"])
            if gp["value"] is None:
                continue
            residual = observation["value"] - gp["value"]
            gp_errors.append(residual)
            predictive_sd = math.hypot(gp["std"], model.noise * model.scale)
            covered.append(abs(residual) <= 1.96 * predictive_sd)
            if idw["value"] is not None:
                common_idw.append(idw["value"] - observation["value"])
                common_gp.append(residual)
                common_covered.append(covered[-1])
            if predictive_sd > 0:
                z = residual / predictive_sd
                if math.isfinite(z) and abs(z) >= 3:
                    anomalies.append(dict(measurement_id=observation["id"], station_id=observation["station_id"],
                                          z_score=z, reason="Held-out station residual exceeds 3 model predictive SD; investigate model/data discrepancy, not a confirmed environmental alert."))
    gp_metrics = metrics(gp_errors, len(observations))
    gp_metrics["coverage95"] = sum(covered) / len(covered) if covered else None
    common_gp_metrics = metrics(common_gp, len(observations))
    common_gp_metrics["coverage95"] = sum(common_covered) / len(common_covered) if common_covered else None
    return dict(method="leave-one-station-out", groups=len(groups),
                grouping="Same station ID across missions and collocated XY (rounded to 1 micrometre) are withheld together at all depths.",
                interval="CV predictive interval includes declared normalized observation noise; not calibrated coverage.",
                idw=metrics(idw_errors, len(observations)), gp=gp_metrics,
                common=dict(idw=metrics(common_idw, len(observations)), gp=common_gp_metrics)), anomalies


def recommendations(model, observations, points, settings):
    if model is None or settings.recommendation_count == 0:
        return []
    candidates, seen = [], set()
    for point in points:
        key = tuple(point[k] for k in ("x_m", "north_m", "depth_m"))
        neighbors, nearest = support(observations, point, settings.depth_scale, settings.radius_m)
        if key not in seen and neighbors and nearest is not None and nearest > 1e-6:
            candidates.append(point)
            seen.add(key)
    if not candidates:
        return []
    _, variance, covariance = model.posterior(candidates, covariance=True)
    available = np.ones(len(candidates), dtype=bool)
    xyz = coordinates(candidates, settings.depth_scale)
    selected = []
    for rank in range(1, settings.recommendation_count + 1):
        denominator = np.maximum(np.diag(covariance) + model.noise ** 2 + JITTER, JITTER)
        scores = np.sum(covariance ** 2, axis=0) / denominator / len(candidates)
        scores[~available] = -1
        index = int(np.argmax(scores))
        if scores[index] <= 0:
            break
        selected.append(dict(**candidates[index], rank=rank,
                             score=float(scores[index]) * model.scale ** 2,
                             std=math.sqrt(float(variance[index])) * model.scale))
        column = covariance[:, index].copy()
        covariance -= np.outer(column, column) / denominator[index]
        covariance = (covariance + covariance.T) / 2
        np.fill_diagonal(covariance, np.maximum(0, np.diag(covariance)))
        # Avoid recommending almost identical position/depth combinations.
        spacing = max(settings.gp_length_m / 4, 1e-6)
        available &= np.linalg.norm(xyz - xyz[index], axis=1) >= spacing
        available[index] = False
    return selected
