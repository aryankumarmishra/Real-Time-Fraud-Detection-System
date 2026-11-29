"""Serializable scoring objects and response classification."""
import numpy as np
from scipy.special import logit
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.linear_model import LogisticRegression


def log_odds(probability):
    return logit(np.clip(probability, 1e-7, 1 - 1e-7)).reshape(-1, 1)


class CalibratedFraudModel(ClassifierMixin, BaseEstimator):
    def __init__(self, pipeline=None, calibrator=None):
        self.pipeline = pipeline
        self.calibrator = calibrator
        self.classes_ = np.array([0, 1])

    def fit(self, X, y):
        self.calibrator = LogisticRegression(C=100, random_state=42)
        self.calibrator.fit(log_odds(self.pipeline.predict_proba(X)[:, 1]), y)
        return self

    def predict_proba(self, X):
        return self.calibrator.predict_proba(log_odds(self.pipeline.predict_proba(X)[:, 1]))

    def predict(self, X):
        return (self.predict_proba(X)[:, 1] >= .5).astype(int)

    def score_fraud(self, X):
        return self.predict_proba(X)[:, 1]


class AnomalyModel:
    def __init__(self, pipeline, reference):
        self.pipeline = pipeline
        self.reference = np.sort(-pipeline.score_samples(reference))

    def score_fraud(self, frame):
        raw = -self.pipeline.score_samples(frame)
        return np.searchsorted(self.reference, raw, side="right") / len(self.reference)


def risk_level(probability, thresholds):
    high = thresholds["high"]
    if high is not None and probability >= high:
        return "High risk"
    if probability >= thresholds["review"]:
        return "Requires review"
    return "Low risk"
