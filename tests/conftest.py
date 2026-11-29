import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import pytest
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits

from ml.data_loader import FEATURES
from ml.inference import AnomalyModel, CalibratedFraudModel
from ml.model_registry import digest
from ml.preprocessing import pipeline_for


@pytest.fixture(scope="session", autouse=True)
def single_thread():
    with threadpool_limits(1):
        yield


@pytest.fixture(scope="session")
def test_frame():
    rng = np.random.default_rng(683)
    frame = pd.DataFrame(rng.normal(size=(240, len(FEATURES))), columns=FEATURES)
    frame["Time"] = np.arange(len(frame))
    frame["Amount"] = rng.gamma(3, 10, len(frame))
    frame["Class"] = (frame.V14 + frame.V10 > 1.3).astype(int)
    return frame


@pytest.fixture(scope="session")
def bundle(tmp_path_factory, test_frame):
    target = tmp_path_factory.mktemp("synthetic-bundle")
    frame = test_frame
    x, y = frame[FEATURES], frame.Class
    classifier = pipeline_for(LogisticRegression(random_state=42)).fit(x.iloc[:110], y.iloc[:110])
    calibrated = CalibratedFraudModel(classifier).fit(x.iloc[110:150], y.iloc[110:150])
    isolation = pipeline_for(IsolationForest(n_estimators=6, random_state=42)).fit(x.iloc[:110])
    anomaly = AnomalyModel(isolation, x.iloc[110:150])
    joblib.dump({"classifier": calibrated, "anomaly": anomaly}, target / "predictor.joblib")
    np.savez(target / "validation.npz", labels=y.iloc[150:190].to_numpy(),
             scores=calibrated.score_fraud(x.iloc[150:190]))
    np.savez(target / "replay.npz", features=x.iloc[190:].to_numpy(),
             labels=y.iloc[190:].to_numpy(), indices=np.arange(190, len(x)))
    np.savez(target / "reference.npz", features=x.iloc[:25].to_numpy())
    report = {
        "selected": "synthetic", "models": [{"id": "synthetic", "name": "Test Logistic Regression",
                                             "thresholds": {"review": .2, "high": .6}, "metrics": {}}],
        "selection_reason": "Test fixture", "costs": {"missed_fraud": 250, "false_alert": 15, "manual_review": 4},
        "dataset": {"features": {feature: {"edges": [-1., 0., 1.], "train": [55, 55]} for feature in FEATURES}},
        "version": "synthetic-test", "generated_at": "", "git_commit": "", "test": {}, "test_curves": {},
        "importance": [], "anomaly": {},
    }
    (target / "report.json").write_text(json.dumps(report))
    (target / "experiments.json").write_text('{"name":"Test fixture","runs":[]}')
    files = {file.name: digest(file) for file in Path(target).iterdir()}
    (target / "manifest.json").write_text(json.dumps({"version": "synthetic-test", "registry_version": "1",
                                                     "files": files}))
    return target
