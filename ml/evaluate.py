import time

import numpy as np
from sklearn.calibration import calibration_curve
from sklearn.metrics import (auc, average_precision_score, brier_score_loss, f1_score,
                             precision_recall_curve, roc_auc_score, roc_curve)

from ml.threshold_optimization import tradeoffs


def benchmark(score, frame, trials=25):
    score(frame.iloc[:1])
    elapsed = []
    for i in range(min(trials, len(frame))):
        start = time.perf_counter()
        score(frame.iloc[i:i + 1])
        elapsed.append((time.perf_counter() - start) * 1000)
    sample = frame.iloc[:min(1024, len(frame))]
    start = time.perf_counter()
    score(sample)
    return {"latency_ms": float(np.mean(elapsed)), "p95_ms": float(np.percentile(elapsed, 95)),
            "throughput": len(sample) / max(time.perf_counter() - start, 1e-9)}


def thin(x, y, limit=220):
    ids = np.unique(np.linspace(0, len(x) - 1, min(limit, len(x))).astype(int))
    return [{"x": float(x[i]), "y": float(y[i])} for i in ids]


def evaluate(y, scores, threshold, costs, calibrated=True):
    p, r, _ = precision_recall_curve(y, scores)
    fpr, tpr, _ = roc_curve(y, scores)
    operating = tradeoffs(y, scores, [threshold], costs)[0]
    metrics = {
        **operating,
        "f1": float(f1_score(y, scores >= threshold)),
        "pr_auc": float(auc(r, p)),
        "average_precision": float(average_precision_score(y, scores)),
        "roc_auc": float(roc_auc_score(y, scores)),
        "false_positive_rate": operating["fp"] / max(operating["fp"] + operating["tn"], 1),
        "false_negative_rate": operating["fn"] / max(operating["fn"] + operating["tp"], 1),
    }
    curves = {"pr": thin(r, p), "roc": thin(fpr, tpr)}
    if calibrated:
        observed, predicted = calibration_curve(y, scores, n_bins=10, strategy="quantile")
        curves["calibration"] = thin(predicted, observed)
        metrics["brier"] = float(brier_score_loss(y, scores))
    return metrics, curves
