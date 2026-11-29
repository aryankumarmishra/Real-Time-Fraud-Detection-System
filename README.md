# FraudLens · Real-Time Transaction Intelligence

![FraudLens project banner](docs/banner.svg)

FraudLens is an educational fraud-screening prototype built on the European cardholder benchmark. It scores actual transactions, explains predictions, replays historical records, and compares supervised and anomaly models under explicit review costs.

[Live dashboard](https://fraudlens-production-c147dd93.up.railway.app) · [Swagger API](https://fraudlens-production-c147dd93.up.railway.app/docs) · [Trained models and benchmark artifacts](https://github.com/aryankumarmishra/Real-Time-Fraud-Detection-System/tree/model-bundles)

## Run it

```bash
docker compose up --build
# Dashboard and Swagger are served at http://localhost:8000 and http://localhost:8000/docs
```

The image uses a version-pinned, checksummed bundle from [the benchmark artifact branch](https://github.com/aryankumarmishra/Real-Time-Fraud-Detection-System/tree/model-bundles). It starts one CPU worker, uses a named SQLite volume, and serves the React build and FastAPI from one origin. The dashboard includes ten pages covering predictions, WebSocket replay, model evaluation, anomaly PCA, validation threshold simulation, MLflow runs, dataset insights, API documentation and project details.

## Dashboard

![FraudLens transaction overview showing measured historical replay results](docs/dashboard.png)

[Analyzer with local SHAP](docs/analyzer.png) · [Mobile dashboard](docs/mobile.png)

## Benchmark results

Unweighted Logistic Regression won on validation cost at a review threshold of **7.536%**, with a stricter high-risk threshold of **66.087%**. Random Forest led validation Average Precision at **0.8602** and cost **2,473** units. Logistic Regression cost **2,398** units under the same illustrative assumptions.

| Window | Precision | Recall | Average Precision | Trapezoidal PR-AUC | ROC-AUC | False alerts | Missed fraud |
|---|---:|---:|---:|---:|---:|---:|---:|
| Validation | 66.67% | 87.27% | 0.7232 | 0.7208 | 0.9795 | 24 | 7 |
| Untouched test | 62.96% | 65.38% | 0.6353 | 0.6336 | 0.9601 | 20 | 18 |

The original [ULB/Worldline dataset](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) contains 284,807 records and 492 fraud labels. Validation removed 1,081 exact duplicate rows before chronological splitting. V1–V28 are anonymised PCA features, Amount is in EUR, and Time is elapsed seconds. The raw source stays outside Git. [Dataset and licence details](datasets/README.md)

## Architecture

```mermaid
flowchart LR
    CSV[ULB benchmark CSV] --> T[Chronological training and calibration]
    T --> V[Validation cost and thresholds]
    V --> M[Private MLflow registry]
    V --> H[Frozen test report]
    M --> B[Versioned inference bundle]
    H --> B
    B --> F[FastAPI scoring and SHAP]
    F --> L[(SQLite or PostgreSQL ledger)]
    F <-->|REST and WebSocket| D[React dashboard]
```

Python, NumPy, Pandas, scikit-learn, Imbalanced-learn, XGBoost, SHAP, Matplotlib and MLflow cover the benchmark. The app uses FastAPI, Pydantic, SQLAlchemy and Alembic on the backend, and React, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts, Lucide and TanStack Query on the frontend.

## Reproduce the benchmark

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m scripts.download_dataset
OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 python -m ml.train --config configs/quick.json --activate
python -m scripts.package_bundle
```

The quick run trains 12 configurations on the real benchmark. Use `configs/full.json` for a larger search, or change the thread and iteration limits in a copy of the config. For compatible NVIDIA setups, replace `xgboost-cpu` with the same version of the GPU-capable `xgboost` wheel and use `"xgb_device": "cuda"`. The default release uses CPU inference.

The four disjoint windows are training, calibration, validation, and test. A fitted pipeline applies log1p to Amount, scales with training means and variances, and resamples training rows where configured. Time defines chronology. The classifiers exclude it from scoring. Sigmoid calibration fits on its own later interval. Validation thresholds minimise 250 units per missed fraud, 15 per false alert, and 4 per review, all illustrative. The final selected policy is evaluated once against the held-out test window during each benchmark run. [Methodology](docs/METHODOLOGY.md)

## Score an example

```bash
BASE=http://localhost:8000
curl -fsS "$BASE/api/dataset/examples" |
  jq '.[0].features' |
  curl -fsS -X POST "$BASE/api/predict" -H 'Content-Type: application/json' -d @-
```

Use `/api/explain` with the same feature payload for SHAP attributions. Batch requests accept 1–100 JSON records. The analyzer converts CSV rows into schema-validated JSON. See the in-app API reference or `/docs` for replay credentials, structured errors and rate limits.

## Development and deployment

[GitHub Actions](https://github.com/aryankumarmishra/Real-Time-Fraud-Detection-System/actions) checks the Python and React projects. The benchmark publication passed 27 Python tests, 3 frontend tests, lint, TypeScript, and the production frontend build. It also exercised all eight notebooks using real artifacts.


```bash
python -m pytest
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

For a local Python process, build the dashboard first, then run `uvicorn backend.main:app --port 8000` from the root. A model must be activated or supplied using `ARTIFACT_DIR`. See [deployment and operational limits](docs/DEPLOYMENT.md).

The historical demo stores transaction references and predictions for a configurable retention window. Only anonymous numerical features are accepted. There is no public model upload or training path. The public experiment history is a read-only MLflow export. Feature drift and replay detection rates describe the retained demonstration events. The 2013 benchmark does not establish current monetary loss, banking performance, or generalisation to other datasets. Risk decisions are advisory.

## Roadmap

- Evaluate calibration and review policies on newer, prospectively labelled transactions.
- Compare fixed alert budgets and quantify threshold uncertainty across chronological windows.
- Add a shared replay broker and shared rate limiting for multi-replica installations.

## Developer

**Aryan Kumar Mishra** · B.Tech CSE — Artificial Intelligence and Machine Learning Student

[Email](mailto:mishraavyan3@gmail.com) · [GitHub](https://github.com/aryankumarmishra) · [LinkedIn](https://www.linkedin.com/in/aryan-mishra-39739035a) · [X](https://x.com/_akm_18_)

[Resume description and interview guide](docs/PORTFOLIO.md) · [MIT source code licence](LICENSE)
