# Portfolio and interview preparation

## Résumé entry

**FraudLens · Real-Time Transaction Intelligence** — Python, scikit-learn, MLflow, FastAPI, React, Docker

- Built a cost-sensitive fraud detection pipeline across 284,807 European cardholder transactions. Benchmarked 12 supervised and anomaly configurations with chronological splits and an independent calibration window.
- Selected calibrated Logistic Regression via minimum validation cost. On a frozen test set of 42,561 records, achieved 0.6353 Average Precision, 62.96% precision and 65.38% fraud recall, with 20 false alerts.
- Built a real-time FastAPI and React dashboard with WebSocket replay, schema-validated batch scoring, signed SHAP contributions, validation threshold simulation, and versioned MLflow artifacts.

## Technical interview guide

| Question | Points to cover |
|---|---|
| How did you prevent leakage? | Deduplicate feature-identical rows first. Group equal elapsed timestamps. Split chronologically into fitting, calibration, validation and test. Fit scalers, samplers and the anomaly reference on training data. Load the test scores only after selection. |
| Why did Logistic Regression win? | Validation cost was 2,398 units at its selected review threshold. Random Forest had stronger Average Precision at 0.8602 but cost 2,473 units. Discuss how a lower cost per miss or a capped alert budget could change the decision. |
| Why use both AP and trapezoidal PR-AUC? | AP weights each precision value by the increase in recall. Trapezoidal PR-AUC interpolates between adjacent points. Under rare events, reviewing precision at plausible recall is more informative than accuracy. |
| What went wrong with the boosting baseline? | HistGradientBoosting had weak ranking at this setting. The fixed chronological training window, extreme imbalance, and sparse fraud events make vanilla boosting sensitive to parameter choices. Examine score ties and test regularisation or weighting using the same validation protocol. |
| What does a 99th percentile anomaly score mean? | The score is relative to training reference outputs. The anomaly models fit unlabeled subsets and use feature novelty. Compare it with calibrated fraud probability, which estimates a labelled event under the calibration conditions. |
| How do explanations work? | Sum signed SHAP feature contributions from a raw model baseline. Interpret the output units. V14 is a PCA coordinate whose original financial meaning is unknown. The sigmoid calibration follows the explained model score. |
| How did you handle slow clients? | Session-scoped sockets with bounded queues, HTTP history for refill, a capped replay concurrency, and a bounded scoring executor whose slot stays occupied until inference actually ends. |
| How would you improve the service? | Start with prospective labelled data and an alert-budget policy. Quantify threshold uncertainty with chronological resampling, add independent calibration cohorts, retrain upon confirmed performance loss, use edge rate controls and separate event storage from inference. |
| How do you measure deployment performance? | Separate warmed one-row model latency, batch throughput, same-origin scoring with novelty, and end-to-end HTTP latency. Record sample sizes, hardware, software version and batch size. |
| Why is this an educational prototype? | The benchmark is anonymised, has only about two days of 2013 data, and exposes no merchant or account context. The evaluation is specific to this dataset and the prototype makes advisory decisions. |

## A two-minute walkthrough

Start the replay and show a timestamped scoring event. Select the held-out labelled example in Analyzer, score it, and explain the SHAP waterfall. In Model Comparison, show the Random Forest ranking and the Logistic Regression cost result. Adjust the review threshold in the simulator and explain the increase in false alerts. Finish on the selected MLflow run and outline the private promotion flow.
