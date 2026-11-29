import numpy as np
from sklearn.linear_model import LogisticRegression

from ml.feature_engineering import TransactionFeatures


class Explainer:
    """Explain the uncalibrated estimator with output units stated explicitly."""
    def __init__(self, predictor, background):
        import shap
        self.transform = predictor.pipeline[:2].transform
        estimator = predictor.pipeline.named_steps["estimator"]
        if isinstance(estimator, LogisticRegression):
            self.shap = shap.LinearExplainer(estimator, self.transform(background))
            self.unit = "raw log-odds"
        else:
            self.shap = shap.TreeExplainer(estimator)
            self.unit = "raw probability" if estimator.__class__.__name__ == "RandomForestClassifier" else "raw log-odds"

    def values(self, frame):
        explanation = self.shap(self.transform(frame), check_additivity=False) if self.shap.__class__.__name__ == "TreeExplainer" else self.shap(self.transform(frame))
        values = np.asarray(explanation.values)
        base = np.asarray(explanation.base_values)
        if values.ndim == 3:
            values = values[:, :, 1]
            base = base[:, 1]
        return values, base.reshape(-1)

    def local(self, frame):
        values, base = self.values(frame)
        contributions = sorted(
            ({"feature": name, "contribution": float(value)}
             for name, value in zip(TransactionFeatures.names, values[0])),
            key=lambda row: abs(row["contribution"]), reverse=True)
        return {"baseline": float(base[0]), "output": float(base[0] + values[0].sum()),
                "unit": self.unit, "contributions": contributions,
                "note": "Positive values increase the underlying score. V1–V28 are anonymised PCA features with unknown original meanings. Calibration follows this explanation."}

    def global_importance(self, frame):
        values, _ = self.values(frame)
        return sorted([{"feature": name, "importance": float(value)}
                       for name, value in zip(TransactionFeatures.names, np.abs(values).mean(axis=0))],
                      key=lambda row: row["importance"], reverse=True)
