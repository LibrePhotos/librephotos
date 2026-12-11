from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING

from api.lazy_import import LazyModule

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt
else:
    np = LazyModule("numpy")

type Vectors = Sequence[Sequence[float]] | npt.NDArray[np.float64]

MIN_CLASSIFIER_EXAMPLES = 5
REGULARIZATION = 10.0
NEWTON_STEPS = 30
NEWTON_TOLERANCE = 1e-6
TEXT_WEIGHT = 0.5
GENERAL_MODEL = "openclip_vitb32"
LIKELY_MATCH = 0.5
TEXT_BOOST = 0.5
MAX_BIAS_STEP = 5.0


@dataclass(frozen=True)
class Scorer:
    direction: list[float]
    scale: float
    bias: float
    calibrated: bool
    model: str = GENERAL_MODEL

    def probability(self, cosine: float) -> float:
        return _sigmoid(self.scale * cosine + self.bias)

    def cosine_floor(self, probability: float) -> float:
        logit = math.log(probability / (1.0 - probability))
        return (logit - self.bias) / self.scale


def _sigmoid(value: float) -> float:
    if value >= 0:
        return 1.0 / (1.0 + math.exp(-value))
    exp = math.exp(value)
    return exp / (1.0 + exp)


def unit_rows(vectors: Vectors) -> npt.NDArray[np.float64]:
    matrix = np.asarray(vectors, dtype=np.float64)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return matrix / norms


def _unit(vector: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
    norm = float(np.linalg.norm(vector))
    return vector / norm if norm > 0 else vector


def prototype(examples: Vectors, text: Sequence[float] | None = None) -> Scorer:
    direction = _unit(unit_rows(examples).mean(axis=0))
    if text is not None:
        direction = _unit(
            (1.0 - TEXT_WEIGHT) * direction
            + TEXT_WEIGHT * _unit(np.asarray(text, dtype=np.float64))
        )
    return Scorer(direction=direction.tolist(), scale=1.0, bias=0.0, calibrated=False)


def logistic(
    positives: Vectors, negatives: Vectors, regularization: float = REGULARIZATION
) -> Scorer:
    features = np.vstack([unit_rows(positives), unit_rows(negatives)])
    labels = np.concatenate([np.ones(len(positives)), np.zeros(len(negatives))])
    weights = _balanced_weights(labels) * regularization
    coefficients = _newton(
        np.hstack([features, np.ones((len(labels), 1))]), labels, weights
    )
    slope, bias = coefficients[:-1], float(coefficients[-1])
    scale = float(np.linalg.norm(slope))
    if scale == 0:
        return prototype(positives)
    return Scorer(
        direction=(slope / scale).tolist(), scale=scale, bias=bias, calibrated=True
    )


def learned(
    positives: Vectors,
    rejected: Vectors,
    unlabelled: Vectors,
    text: Sequence[float] | None = None,
) -> Scorer:
    negatives = _unlikely_matches(positives, rejected, unlabelled)
    fitted = logistic(positives, negatives)
    if text is None or not fitted.calibrated:
        return fitted
    return _with_text(fitted, text, positives, negatives)


def _unlikely_matches(
    positives: Vectors, rejected: Vectors, unlabelled: Vectors
) -> list[Sequence[float]]:
    first = logistic(positives, [*rejected, *unlabelled])
    if not unlabelled or not first.calibrated:
        return [*rejected, *unlabelled]
    cosines = unit_rows(unlabelled) @ np.asarray(first.direction)
    floor = first.cosine_floor(LIKELY_MATCH)
    unlikely = [
        vector
        for vector, cosine in zip(unlabelled, cosines, strict=True)
        if cosine < floor
    ]
    if not rejected and not unlikely:
        return [*unlabelled]
    return [*rejected, *unlikely]


def _with_text(
    fitted: Scorer, text: Sequence[float], positives: Vectors, negatives: Vectors
) -> Scorer:
    slope = fitted.scale * (
        np.asarray(fitted.direction)
        + TEXT_BOOST * _unit(np.asarray(text, dtype=np.float64))
    )
    scale = float(np.linalg.norm(slope))
    direction = slope / scale
    labels = np.concatenate([np.ones(len(positives)), np.zeros(len(negatives))])
    scores = scale * (
        np.vstack([unit_rows(positives), unit_rows(negatives)]) @ direction
    )
    bias = _bias(scores, labels, _balanced_weights(labels))
    return Scorer(direction=direction.tolist(), scale=scale, bias=bias, calibrated=True)


def _bias(
    scores: npt.NDArray[np.float64],
    labels: npt.NDArray[np.float64],
    weights: npt.NDArray[np.float64],
) -> float:
    bias = 0.0
    for _ in range(NEWTON_STEPS):
        predicted = 1.0 / (1.0 + np.exp(-(scores + bias)))
        gradient = float(weights @ (predicted - labels))
        curvature = float(weights @ (predicted * (1.0 - predicted)))
        step = float(
            np.clip(gradient / max(curvature, 1e-12), -MAX_BIAS_STEP, MAX_BIAS_STEP)
        )
        bias -= step
        if abs(step) < NEWTON_TOLERANCE:
            break
    return bias


def _balanced_weights(labels: npt.NDArray[np.float64]) -> npt.NDArray[np.float64]:
    positives = float(labels.sum())
    negatives = float(len(labels)) - positives
    total = float(len(labels))
    return np.where(labels == 1, total / (2 * positives), total / (2 * negatives))


def _newton(
    design: npt.NDArray[np.float64],
    labels: npt.NDArray[np.float64],
    weights: npt.NDArray[np.float64],
) -> npt.NDArray[np.float64]:
    size = design.shape[1]
    penalty = np.eye(size)
    penalty[-1, -1] = 1e-8
    coefficients = np.zeros(size)
    for _ in range(NEWTON_STEPS):
        predicted = 1.0 / (1.0 + np.exp(-(design @ coefficients)))
        gradient = penalty @ coefficients + design.T @ (weights * (predicted - labels))
        curvature = weights * predicted * (1.0 - predicted)
        hessian = penalty + (design * curvature[:, None]).T @ design
        step = np.linalg.solve(hessian, gradient)
        coefficients = coefficients - step
        if float(np.abs(step).max()) < NEWTON_TOLERANCE:
            break
    return coefficients
