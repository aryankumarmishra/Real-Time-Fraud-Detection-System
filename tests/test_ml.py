import shutil

import numpy as np
import pandas as pd
import pytest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix

from backend.services.model import ModelService
from ml.data_loader import FEATURES, chronological_split, load_dataset
from ml.evaluate import evaluate
from ml.inference import risk_level
from ml.model_registry import verify_bundle
from ml.monitoring import population_stability
from ml.preprocessing import pipeline_for
from ml.threshold_optimization import DEFAULT_COSTS, choose_thresholds, tradeoffs


def test_duplicate_removal_and_chronological_boundaries(test_frame, tmp_path):
    frame = test_frame.copy()
    frame.loc[80:84, "Time"] = 80
    dataset = pd.concat([frame, frame.iloc[[10]]]).sample(frac=1, random_state=42)
    path = tmp_path / "data.csv"
    dataset.to_csv(path, index=False)
    result, stats = load_dataset(path)
    assert stats["duplicates"] == 1
    assert stats["usable_rows"] == len(test_frame)
    windows = tuple(chronological_split(result).values())
    for left, right in zip(windows, windows[1:]):
        assert left.Time.max() < right.Time.min()
        assert set(left.index).isdisjoint(right.index)


@pytest.mark.parametrize("field,replacement", [("V2", np.nan), ("V5", np.inf), ("Amount", -1), ("Class", 3)])
def test_invalid_dataset(test_frame, tmp_path, field, replacement):
    frame = test_frame.copy()
    frame.loc[0, field] = replacement
    path = tmp_path / "data.csv"
    frame.to_csv(path, index=False)
    with pytest.raises(ValueError):
        load_dataset(path)


def test_missing_schema_field(test_frame, tmp_path):
    path = tmp_path / "data.csv"
    test_frame.drop(columns="V28").to_csv(path, index=False)
    with pytest.raises(ValueError, match="Expected"):
        load_dataset(path)


def test_preprocessing_does_not_fit_holdout(test_frame):
    train, test = test_frame.iloc[:150].copy(), test_frame.iloc[150:].copy()
    test["V1"] += 15000
    pipe = pipeline_for(LogisticRegression()).fit(train[FEATURES], train.Class)
    assert pipe.named_steps["scale"].mean_[0] == pytest.approx(train.V1.mean())
    assert pipe.named_steps["scale"].mean_[-1] == pytest.approx(np.log1p(train.Amount).mean())
    result = pipe.predict_proba(test[FEATURES])
    assert result.shape == (len(test), 2)
    assert np.allclose(result.sum(axis=1), 1)


@pytest.mark.parametrize("strategy", ["undersampling", "oversampling", "smote"])
def test_resampling_occurs_only_on_fit(test_frame, strategy):
    # A deliberately imbalanced training window allows each sampler's configured ratio.
    positives = test_frame[test_frame.Class == 1].iloc[:10]
    negatives = test_frame[test_frame.Class == 0].iloc[:100]
    training = pd.concat([positives, negatives])
    pipe = pipeline_for(LogisticRegression(), strategy).fit(training[FEATURES], training.Class)
    assert pipe.predict_proba(test_frame.iloc[115:][FEATURES]).shape == (125, 2)
    assert hasattr(pipe.named_steps["sample"], "sampling_strategy_")


def test_thresholds_and_inclusive_boundary():
    truth = np.array([0, 0, 0, 1, 1, 1, 1, 1])
    scores = np.array([.05, .2, .4, .4, .7, .8, .9, 1])
    stats = tradeoffs(truth, scores, [.4], DEFAULT_COSTS)[0]
    assert (stats["tn"], stats["fp"], stats["fn"], stats["tp"]) == (2, 1, 0, 5)
    assert stats["cost"] == 39
    thresholds = choose_thresholds(truth, scores, DEFAULT_COSTS)
    assert thresholds["review"] == .4
    assert risk_level(.4, {"review": .4, "high": .8}) == "Requires review"
    assert risk_level(.8, {"review": .4, "high": .8}) == "High risk"


def test_average_precision_and_pr_area_are_distinct():
    truth, scores = np.array([1, 0, 1, 0]), np.array([.9, .8, .7, .1])
    results, curves = evaluate(truth, scores, .8, DEFAULT_COSTS)
    assert results["average_precision"] == pytest.approx(average_precision_score(truth, scores))
    assert results["pr_auc"] != results["average_precision"]
    assert [results[k] for k in ("tn", "fp", "fn", "tp")] == confusion_matrix(truth, scores >= .8).ravel().tolist()
    assert set(curves) == {"pr", "roc", "calibration"}


def test_drift():
    assert population_stability([2, 5, 9], [2, 5, 9]) == 0
    assert population_stability([50, 10, 1], [1, 10, 50]) > .25


def test_model_load_and_additive_shap(bundle):
    model = ModelService(bundle)
    frame, _, _ = model.replay_items(0, 1)
    row = model.records(frame)[0]
    explanation = model.explain(model.example(0))
    assert row["probability"] == pytest.approx(explanation["probability"])
    assert 0 <= row["anomaly_score"] <= 1
    assert explanation["output"] == pytest.approx(explanation["baseline"] + sum(x["contribution"] for x in explanation["contributions"]))
    assert len(explanation["contributions"]) == 29


def test_bundle_tampering_is_rejected(bundle, tmp_path):
    path = tmp_path / "copy"
    shutil.copytree(bundle, path)
    (path / "report.json").write_text("{}")
    with pytest.raises(ValueError, match="checksum"):
        verify_bundle(path)
