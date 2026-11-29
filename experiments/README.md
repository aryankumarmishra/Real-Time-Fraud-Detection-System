# Experiment artifacts

The default tracking and registry backend is `sqlite:///experiments/mlflow.db`. Training persists 12 model candidates, curves, confusion charts, thresholds and logged metadata. The winner is also registered using MLflow's scikit-learn flavour. Bundles contain a read-only JSON snapshot of the experiment runs.

Open a private UI from the training checkout with `mlflow ui --backend-store-uri sqlite:///experiments/mlflow.db --host 127.0.0.1`. Pass the same tracking URI used during the run. The public inference image excludes MLflow and the training datasets.
