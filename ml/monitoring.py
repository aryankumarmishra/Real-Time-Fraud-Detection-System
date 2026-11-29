import numpy as np


def population_stability(reference, current):
    expected = np.asarray(reference, dtype=float) + .5
    actual = np.asarray(current, dtype=float) + .5
    expected /= expected.sum()
    actual /= actual.sum()
    return float(np.sum((actual - expected) * np.log(actual / expected)))


def drift_report(rows, feature_histograms):
    bins = [record[0] for record in rows]
    probabilities = [record[1] for record in rows]
    features = []
    if len(rows) >= 50:
        for name, data in feature_histograms.items():
            observed = np.bincount([row[name] for row in bins], minlength=len(data["train"]))
            psi = population_stability(data["train"], observed)
            features.append({"feature": name, "psi": psi, "shift_flag": psi >= .25})
    return {"sample_size": len(rows), "features": sorted(features, key=lambda row: -row["psi"]),
            "probability_histogram": np.histogram(probabilities, bins=np.linspace(0, 1, 11))[0].tolist(),
            "note": "PSI compares recent accepted inputs with the training interval. A shift flag does not establish performance degradation."}
