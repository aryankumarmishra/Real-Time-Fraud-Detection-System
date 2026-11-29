import numpy as np
from sklearn.metrics import confusion_matrix

DEFAULT_COSTS = {"missed_fraud": 250.0, "false_alert": 15.0, "manual_review": 4.0}


def tradeoffs(y, scores, thresholds, costs):
    y = np.asarray(y, dtype=bool)
    scores = np.asarray(scores)
    order = np.argsort(scores, kind="stable")
    truth = y[order]
    positives = np.r_[0, np.cumsum(truth)]
    index = np.searchsorted(scores[order], thresholds, side="left")
    fn, tp = positives[index], positives[-1] - positives[index]
    tn = index - fn
    fp = len(y) - index - tp
    return [
        {"threshold": float(t), "tn": int(n), "fp": int(p), "fn": int(m), "tp": int(h),
         "precision": float(h / max(h + p, 1)), "recall": float(h / max(h + m, 1)),
         "cost": float(m * costs["missed_fraud"] + p * costs["false_alert"]
                       + (p + h) * costs["manual_review"])}
        for t, n, p, m, h in zip(thresholds, tn, fp, fn, tp)
    ]


def choose_thresholds(y, scores, costs, high_precision=.85):
    candidates = np.unique(np.r_[0, scores, 1])
    points = tradeoffs(y, scores, candidates, costs)
    review = min(points, key=lambda row: (row["cost"], -row["recall"], -row["threshold"]))
    eligible = [row for row in points if row["threshold"] > review["threshold"]
                and row["precision"] >= high_precision and row["tp"] >= 5]
    if eligible:
        high = max(eligible, key=lambda row: (row["recall"], row["precision"], row["threshold"]))
    else:
        # Use the most precise stricter observed operating point with five detected frauds.
        stricter = [row for row in points if row["threshold"] > review["threshold"] and row["tp"] >= 5]
        high = max(stricter, key=lambda row: (row["precision"], row["recall"])) if stricter else None
    return {"review": review["threshold"], "high": high["threshold"] if high else None,
            "review_validation": review, "high_validation": high,
            "high_precision_target": high_precision}


def matrix(y, predicted):
    return confusion_matrix(y, predicted, labels=[0, 1]).ravel().tolist()
