"""Train, evaluate, register and optionally activate a new FraudLens model."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import joblib
import mlflow
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import RandomizedSearchCV, TimeSeriesSplit
from threadpoolctl import threadpool_limits
from xgboost import XGBClassifier

from ml.anomaly_detection import anomaly_specs
from ml.data_loader import FEATURES, LABEL, chronological_split, load_dataset
from ml.evaluate import benchmark, evaluate
from ml.explainability import Explainer
from ml.inference import AnomalyModel, CalibratedFraudModel
from ml.insights import anomaly_projection, dataset_insights
from ml.model_registry import DEFAULT_TRACKING, REGISTRY_NAME, digest, promote
from ml.plots import comparison_artifacts, save_model_plots
from ml.preprocessing import pipeline_for
from ml.threshold_optimization import DEFAULT_COSTS, choose_thresholds, tradeoffs


def supervised_specs(config, y):
    seed, threads = config["seed"], config["threads"]
    lr = lambda weight=None: LogisticRegression(max_iter=350, class_weight=weight, random_state=seed)
    xgb = lambda weight: XGBClassifier(
        n_estimators=config["boost_trees"], max_depth=4, learning_rate=.12, subsample=.9,
        colsample_bytree=.85, tree_method="hist", scale_pos_weight=weight, n_jobs=threads,
        eval_metric="logloss", random_state=seed, device=config.get("xgb_device", "cpu"))
    ratio = (len(y) - y.sum()) / y.sum()
    return [
        ("logistic", "Logistic Regression", "original", lr(), {"estimator__C": [.03, .1, .3, 1, 3, 10]}),
        ("logistic_weighted", "Logistic Regression", "class weighting", lr("balanced"), {}),
        ("logistic_under", "Logistic Regression", "undersampling", lr(), {}),
        ("logistic_over", "Logistic Regression", "oversampling", lr(), {}),
        ("logistic_smote", "Logistic Regression", "smote", lr(), {}),
        ("random_forest", "Random Forest", "original",
         RandomForestClassifier(n_estimators=config["forest_trees"], max_depth=14, min_samples_leaf=2,
                                n_jobs=threads, random_state=seed),
         {"estimator__max_depth": [8, 11, 14, 18], "estimator__min_samples_leaf": [1, 2, 4, 7]}),
        ("hist_gradient", "HistGradientBoosting", "original",
         HistGradientBoostingClassifier(max_iter=config["boost_trees"], max_leaf_nodes=15,
                                        random_state=seed, early_stopping=False),
         {"estimator__max_leaf_nodes": [7, 11, 15, 23, 31], "estimator__l2_regularization": [1, 3, 10]}),
        ("xgboost", "XGBoost", "original", xgb(1), {"estimator__max_depth": [3, 4, 5],
                                                   "estimator__learning_rate": [.05, .1, .15]}),
        ("xgboost_weighted", "XGBoost", "scale_pos_weight", xgb(float(ratio)), {}),
    ]


def json_write(path, data):
    path.write_text(json.dumps(data, allow_nan=False, separators=(",", ":"), default=str))


def run_training(dataset, config, tracking, activate=False):
    timestamp = datetime.now(timezone.utc)
    commit = subprocess.run(["git", "rev-parse", "HEAD"], text=True, capture_output=True).stdout.strip() or "unversioned"
    frame, summary = load_dataset(dataset)
    splits = chronological_split(frame)
    train, cal, val, test = (splits[name] for name in ("train", "calibration", "validation", "test"))
    seed = config["seed"]
    costs = {key: config.get(key, value) for key, value in DEFAULT_COSTS.items()}
    version = timestamp.strftime("%Y%m%d-%H%M%S") + "-" + summary["sha256"][:8]
    bundle = Path("models/bundles") / version
    bundle.mkdir(parents=True)
    Path("experiments").mkdir(exist_ok=True)
    mlflow.set_tracking_uri(tracking)
    experiment = mlflow.set_experiment("FraudLens · ULB chronological benchmark")
    x_train, y_train = train[FEATURES], train[LABEL]
    x_val, y_val = val[FEATURES], val[LABEL].to_numpy()
    reference = x_train.sample(min(4096, len(train)), random_state=seed)
    # A disjoint train-only reference avoids novelty detectors scoring fitted points.
    novelty_pool = x_train.drop(index=reference.index)
    models, results, anomalies = {}, [], {}
    specs = supervised_specs(config, y_train)
    novelty_specs = anomaly_specs(config)
    candidates = [(key, name, strategy, estimator, params, None)
                  for key, name, strategy, estimator, params in specs]
    candidates += [(key, name, "unlabeled subset", pipeline, {}, count)
                   for key, name, pipeline, count in novelty_specs]
    with threadpool_limits(limits=config["threads"]), tempfile.TemporaryDirectory() as tmp:
        scratch = Path(tmp)
        for key, name, strategy, estimator, search_space, subset in candidates:
            print(f"Training {name} · {strategy}", flush=True)
            with mlflow.start_run(run_name=key) as run:
                start = time.perf_counter()
                if subset is not None:
                    fit_rows = novelty_pool.sample(min(subset, len(novelty_pool)), random_state=seed)
                    estimator.fit(fit_rows)
                    model = AnomalyModel(estimator, reference)
                    anomalies[key] = model
                else:
                    fit_rows = x_train
                    pipeline = pipeline_for(estimator, strategy, seed)
                    if config["tuning_iterations"] and search_space:
                        pipeline = RandomizedSearchCV(
                            pipeline, search_space, n_iter=config["tuning_iterations"],
                            scoring="average_precision", cv=TimeSeriesSplit(n_splits=3),
                            n_jobs=1, random_state=seed, error_score="raise").fit(x_train, y_train).best_estimator_
                    else:
                        pipeline.fit(x_train, y_train)
                    model = CalibratedFraudModel(pipeline).fit(cal[FEATURES], cal[LABEL])
                    models[key] = model
                duration = time.perf_counter() - start
                scores = model.score_fraud(x_val)
                bounds = choose_thresholds(y_val, scores, costs, config["high_precision"])
                metrics, curves = evaluate(y_val, scores, bounds["review"], costs, subset is None)
                metrics.update(benchmark(model.score_fraud, x_val))
                default = .5 if subset is None else .99
                comparison = tradeoffs(y_val, scores, [default], costs)[0]
                metrics.update({"training_seconds": duration})
                params = model.pipeline.named_steps["estimator"].get_params()
                logged = {k: v for k, v in params.items() if v is not None}
                mlflow.log_params({**logged, "model": name, "strategy": strategy,
                                   "dataset_sha256": summary["sha256"], "seed": seed,
                                   "preprocessing": "V1–V28 + log1p(Amount), train-only scaling",
                                   "split": "chronological 60/10/15/15", "fit_rows": len(fit_rows),
                                   "tuning_iterations": config["tuning_iterations"], "git_commit": commit,
                                   "model_version": version, "review_threshold": bounds["review"],
                                   "high_threshold": bounds["high"]})
                mlflow.log_metrics(metrics)
                results.append({"id": key, "name": name, "kind": "Anomaly" if subset is not None else "Supervised",
                                "strategy": strategy, "metrics": metrics, "curves": curves,
                                "thresholds": bounds, "default_operating_point": comparison,
                                "run_id": run.info.run_id})
                plot_dest = scratch / key
                plot_dest.mkdir()
                grid = np.unique(np.r_[np.linspace(0, 1, 201), bounds["review"]])
                save_model_plots(plot_dest, metrics, curves, tradeoffs(y_val, scores, grid, costs))
                json_write(plot_dest / "thresholds.json", bounds)
                joblib.dump(model, plot_dest / "candidate.joblib", compress=3)
                mlflow.log_artifacts(str(plot_dest), artifact_path="validation")
                print(f"  AP {metrics['average_precision']:.4f} · cost {metrics['cost']:.0f}", flush=True)
        supervised = [r for r in results if r["kind"] == "Supervised"]
        selected = min(supervised, key=lambda r: (r["metrics"]["cost"], -r["metrics"]["average_precision"]))
        winner = models[selected["id"]]
        validation_scores = winner.score_fraud(x_val)
        # Access the test scores only after the model and policy have been frozen.
        test_metrics, test_curves = evaluate(test[LABEL], winner.score_fraud(test[FEATURES]),
                                             selected["thresholds"]["review"], costs)
        explainer = Explainer(winner, reference.iloc[:72])
        explanation_sample = x_val.sample(min(160, len(val)), random_state=seed)
        importance = explainer.global_importance(explanation_sample)
        explanation = explainer.local(x_val.iloc[[int(np.argmax(validation_scores))]])
        insights = dataset_insights(frame, splits, summary)
        anomaly_data = anomaly_projection(anomalies, train, val, seed)
        comparison_artifacts(scratch, results, importance, insights)
        test_charts = scratch / "selected_test"
        test_charts.mkdir()
        save_model_plots(test_charts, test_metrics, test_curves, [])
        with mlflow.start_run(run_id=selected["run_id"]):
            mlflow.log_metrics({f"test_{k}": v for k, v in test_metrics.items()})
            mlflow.set_tag("production_candidate", "true")
            for name in ("model_comparison.png", "feature_importance.png", "dataset.png"):
                mlflow.log_artifact(str(scratch / name), artifact_path="overview")
            mlflow.log_artifacts(str(test_charts), artifact_path="selected_test")
            shutil_copy = __import__("shutil").copyfile
            for name in ("model_comparison.png", "feature_importance.png", "dataset.png"):
                shutil_copy(scratch / name, bundle / name)
            model_info = mlflow.sklearn.log_model(winner, name="serving-model",
                                                  input_example=x_train.iloc[:3],
                                                  pip_requirements=["scikit-learn==1.8.0", "imbalanced-learn==0.14.1",
                                                                    "xgboost-cpu==3.1.3", "pandas==2.3.3"],
                                                  code_paths=["ml"])
            registered = mlflow.register_model(model_info.model_uri, REGISTRY_NAME,
                                               tags={"bundle_version": version})
        joblib.dump({"classifier": winner, "anomaly": anomalies["isolation_forest"]},
                    bundle / "predictor.joblib", compress=3)
        export = Path("experiments") / version
        export.mkdir()
        for key, anomaly in anomalies.items():
            joblib.dump(anomaly, export / f"{key}.joblib", compress=3)
        np.savez_compressed(bundle / "validation.npz", scores=validation_scores, labels=y_val)
        np.savez_compressed(bundle / "reference.npz", features=reference.to_numpy(dtype=np.float64))
        # Chronologically ordered, regularly spaced held-out records with no label-based filtering.
        indices = np.unique(np.linspace(0, len(test) - 1, min(3000, len(test))).astype(int))
        replay = test.iloc[indices]
        np.savez_compressed(bundle / "replay.npz", features=replay[FEATURES].to_numpy(dtype=np.float64),
                            labels=replay[LABEL].to_numpy(dtype=np.int8), indices=replay.index.to_numpy())
        reason = "Lowest illustrative review cost among calibrated supervised candidates on validation data, with Average Precision as the tiebreaker."
        report = {"version": version, "generated_at": timestamp.isoformat(), "git_commit": commit,
                  "selected": selected["id"], "selection_reason": reason, "models": results,
                  "test": test_metrics, "test_curves": test_curves, "importance": importance,
                  "shap_example": explanation, "dataset": insights, "anomaly": anomaly_data, "costs": costs}
        json_write(bundle / "report.json", report)
        client = mlflow.MlflowClient()
        run_rows = [{"id": r.info.run_id, "name": r.info.run_name, "start": r.info.start_time,
                     "end": r.info.end_time, "status": r.info.status, "params": r.data.params,
                     "metrics": r.data.metrics, "selected": r.info.run_id == selected["run_id"]}
                    for r in client.search_runs([experiment.experiment_id], max_results=500)]
        json_write(bundle / "experiments.json", {"name": experiment.name, "runs": run_rows})
        json_write(bundle / "manifest.json", {
            "version": version, "run_id": selected["run_id"], "registry_version": registered.version,
            "files": {path.name: digest(path) for path in bundle.iterdir()},
        })
    if activate:
        promote(version, tracking)
    print(json.dumps({"version": version, "selected": selected["id"], "test": test_metrics}, indent=2))
    return bundle


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--dataset", type=Path, default=Path("datasets/creditcard.csv"))
    cli.add_argument("--config", type=Path, default=Path("configs/quick.json"))
    cli.add_argument("--tracking", default=os.getenv("MLFLOW_TRACKING_URI", DEFAULT_TRACKING))
    cli.add_argument("--activate", action="store_true")
    args = cli.parse_args()
    run_training(args.dataset, json.loads(args.config.read_text()), args.tracking, args.activate)


if __name__ == "__main__":
    main()
