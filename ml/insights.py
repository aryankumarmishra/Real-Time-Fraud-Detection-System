import numpy as np
from sklearn.decomposition import PCA

from ml.data_loader import FEATURES, LABEL


def distribution(values, edges):
    counts, _ = np.histogram(np.clip(values, edges[0], edges[-1]), bins=edges)
    return counts.astype(int).tolist()


def dataset_insights(frame, splits, summary):
    train = splits["train"]
    val = splits["validation"]
    features = {}
    for name in FEATURES:
        low, high = train[name].quantile([.01, .99])
        edges = np.linspace(low, high if high > low else low + 1, 21)
        features[name] = {
            "edges": edges.tolist(),
            "train": distribution(train[name], edges),
            "validation": distribution(val[name], edges),
            "fraud": distribution(frame.loc[frame[LABEL] == 1, name], edges),
            "legitimate": distribution(frame.loc[frame[LABEL] == 0, name], edges),
        }
    return {
        **summary,
        "features": features,
        "splits": {k: {"rows": len(v), "fraud": int(v[LABEL].sum()),
                        "start": float(v.Time.min()), "end": float(v.Time.max())}
                   for k, v in splits.items()},
        "correlation": frame[FEATURES + [LABEL]].corr().round(3).to_dict(orient="index"),
        "class_amount": frame.groupby(LABEL).Amount.describe().round(3).to_dict(orient="index"),
    }


def anomaly_projection(models, train, validation, seed):
    reference = train[FEATURES].sample(min(6000, len(train)), random_state=seed)
    sample = validation.sample(min(1100, len(validation)), random_state=seed)
    pipeline = models["isolation_forest"].pipeline
    transform = pipeline[:2].transform
    pca = PCA(n_components=2, random_state=seed).fit(transform(reference))
    coords = pca.transform(transform(sample[FEATURES]))
    scores = {key: value.score_fraud(sample[FEATURES]) for key, value in models.items()}
    return {
        "explained_variance": pca.explained_variance_ratio_.tolist(),
        "points": [{"x": float(x), "y": float(y), "label": int(label),
                    "scores": {k: float(v[i]) for k, v in scores.items()}}
                   for i, ((x, y), label) in enumerate(zip(coords, sample[LABEL]))],
    }
