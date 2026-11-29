from pathlib import Path
import json
import time
import uuid

import joblib
import numpy as np
import pandas as pd

from backend.database.store import now
from ml.data_loader import FEATURES
from ml.explainability import Explainer
from ml.inference import risk_level
from ml.model_registry import verify_bundle


class ModelService:
    def __init__(self, directory: Path):
        self.manifest = verify_bundle(directory)
        self.report = json.loads((directory / "report.json").read_text())
        self.experiments = json.loads((directory / "experiments.json").read_text())
        self.active = next(row for row in self.report["models"] if row["id"] == self.report["selected"])
        self.thresholds = {key: self.active["thresholds"][key] for key in ("review", "high")}
        models = joblib.load(directory / "predictor.joblib")
        self.classifier, self.anomaly = models["classifier"], models["anomaly"]
        for name in ("reference", "validation", "replay"):
            with np.load(directory / f"{name}.npz", allow_pickle=False) as data:
                setattr(self, name, dict(data))
        background = pd.DataFrame(self.reference["features"][:72], columns=FEATURES)
        self.explainer = Explainer(self.classifier, background)
        self.edges = {name: np.asarray(hist["edges"][1:-1])
                      for name, hist in self.report["dataset"]["features"].items()}
        self.classifier.score_fraud(background.iloc[:1])
        self.anomaly.score_fraud(background.iloc[:1])

    @property
    def version(self):
        return self.manifest["version"]

    def replay_items(self, start, end):
        selected = slice(start, end)
        return (pd.DataFrame(self.replay["features"][selected], columns=FEATURES),
                self.replay["labels"][selected], self.replay["indices"][selected])

    def example(self, index):
        if index < 0 or index >= len(self.replay["features"]):
            raise IndexError("Replay example unavailable.")
        return dict(zip(FEATURES, self.replay["features"][index].tolist()))

    def examples(self):
        labels = self.replay["labels"]
        candidates = [(0, "Held-out replay example")]
        fraud = np.flatnonzero(labels == 1)
        legitimate = np.flatnonzero(labels == 0)
        if fraud.size:
            candidates.append((int(fraud[0]), "Known fraud · held-out example"))
        if legitimate.size:
            candidates.append((int(legitimate[-1]), "Known legitimate · held-out example"))
        return [{"name": name, "index": index, "features": self.example(index)}
                for index, name in candidates]

    def records(self, frame, source="manual", session_id=None, labels=None, references=None):
        start = time.perf_counter_ns()
        probabilities = self.classifier.score_fraud(frame)
        anomalies = self.anomaly.score_fraud(frame)
        elapsed = (time.perf_counter_ns() - start) / 1e6 / len(frame)
        bins = {name: np.searchsorted(edges, frame[name], side="right")
                for name, edges in self.edges.items()}
        timestamp = now()
        return [
            {"id": f"TX-{uuid.uuid4().hex[:12].upper()}", "amount": float(amount),
             "probability": float(probability), "anomaly_score": float(anomaly),
             "risk": risk_level(probability, self.thresholds), "model_version": self.version,
             "latency_ms": elapsed, "predicted_at": timestamp, "source": source,
             "thresholds": self.thresholds, "session_id": session_id,
             "bins": {name: int(values[i]) for name, values in bins.items()},
             "label": int(labels[i]) if labels is not None else None,
             "reference": int(references[i]) if references is not None else None}
            for i, (amount, probability, anomaly) in enumerate(zip(frame.Amount, probabilities, anomalies))
        ]

    def explain(self, features):
        frame = pd.DataFrame([features], columns=FEATURES)
        explanation = self.explainer.local(frame)
        probability = float(self.classifier.score_fraud(frame)[0])
        return {**explanation, "probability": probability,
                "risk": risk_level(probability, self.thresholds), "model_version": self.version}
