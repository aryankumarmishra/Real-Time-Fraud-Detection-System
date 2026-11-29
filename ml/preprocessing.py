from imblearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.feature_engineering import TransactionFeatures
from ml.imbalance import sampler_for


def pipeline_for(estimator, strategy="original", seed=42):
    return Pipeline([
        ("features", TransactionFeatures()),
        ("scale", StandardScaler()),
        ("sample", sampler_for(strategy, seed)),
        ("estimator", estimator),
    ])
