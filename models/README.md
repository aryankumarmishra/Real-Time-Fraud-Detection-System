# Model bundles

Training writes immutable bundles to `models/bundles/<version>/`. Publishable inference bundles include the calibrated supervised model, fitted Isolation Forest, reference distributions, benchmark reports, replay, and a SHA-256 manifest.

`python -m ml.model_registry <version>` verifies the local bundle and registered run, sets the private MLflow production alias, and atomically updates `models/current.json`. Restart inference to load the new version. Only load versioned bundles and trusted model releases. Joblib deserialises Python objects.
