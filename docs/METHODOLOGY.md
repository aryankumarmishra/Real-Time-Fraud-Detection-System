# Evaluation methodology

## Dataset and splits

The TensorFlow mirror of the ULB and Worldline European cardholder dataset has SHA-256 `76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89`. It includes 284,807 rows and 492 fraud labels. There were zero missing values, 1,081 exact duplicates and zero feature-identical conflicting labels. Deduplication leaves 283,726 rows and 473 frauds.

| Window | Rows | Fraud labels | Elapsed time in seconds |
|---|---:|---:|---:|
| Train | 170,235 | 342 | 0–120,392 |
| Calibration | 28,372 | 24 | 120,393–132,905 |
| Validation | 42,558 | 55 | 132,906–151,319 |
| Test | 42,561 | 52 | 151,320–172,792 |

Equal timestamps stay in one window. The publisher provides V1–V28 as precomputed PCA features. Its original fitting procedure is undisclosed, so the leakage checks cover the transforms fitted by FraudLens. Amount becomes log1p(Amount), and the classifier uses it alongside V1–V28. Time is retained for chronology and assigned as part of the input contract. All scaling, sampling and learned transforms used for training are fitted inside a train-only pipeline. K-fold alternatives can leak chronological patterns, so the optional bounded search uses growing time-series splits. The calibrated supervised models each fit a sigmoid on their independent calibration predictions.

## Benchmark comparison

The table reports validation metrics at each candidate's cost-minimised review threshold. Anomaly models fit unlabeled subsets with a separate training reference for empirical percentile scoring. The original, weighted, and resampled variants share the validation set and cost assumptions.

| Candidate | Average Precision | PR-AUC | False alerts | Missed fraud | Cost |
|---|---:|---:|---:|---:|---:|
| Logistic Regression | 0.7232 | 0.7208 | 24 | 7 | 2,398 |
| Logistic Regression, class weight | 0.8383 | 0.8379 | 38 | 8 | 2,910 |
| Logistic Regression, undersampling | 0.4681 | 0.6068 | 43 | 11 | 3,743 |
| Logistic Regression, oversampling | 0.8165 | 0.8157 | 15 | 9 | 2,719 |
| Logistic Regression, SMOTE | 0.8030 | 0.8021 | 16 | 9 | 2,738 |
| Random Forest | 0.8602 | 0.8600 | 15 | 8 | 2,473 |
| HistGradientBoosting | 0.0202 | 0.2087 | 0 | 55 | 13,750 |
| XGBoost | 0.7446 | 0.7441 | 20 | 14 | 4,044 |
| XGBoost, scale_pos_weight | 0.8439 | 0.8435 | 7 | 11 | 3,059 |
| Isolation Forest | 0.0335 | 0.0324 | 14 | 55 | 14,016 |
| Local Outlier Factor, novelty | 0.0954 | 0.0820 | 235 | 23 | 10,343 |
| One-Class SVM | 0.0483 | 0.0461 | 444 | 19 | 13,330 |

Trapezoidal PR-AUC interpolates curve points. Average Precision integrates the stepwise precision values weighted by recall increments. The gap for tied or nearly tied scores can be large. Model selection sorts by minimum validation cost among calibrated supervised configurations, then by Average Precision. The cost is `250 × FN + 15 × FP + 4 × (TP + FP)`. The units are illustrative and user-adjustable in the simulator. The high-risk threshold targets 85% validation precision with at least five detected frauds. There is a documented stricter precision-maximising fallback when the target is unavailable.

On test, the selected policy yielded TN 42,489, FP 20, FN 18 and TP 34. F1 was 0.6415, ROC-AUC 0.9601 and Brier loss 0.0006825. Calibration is based on just 24 positive labels. Calibration and threshold quality can change with time and population. ROC-AUC alone hides the effect of false alerts at this low prevalence.

## Replay, explanations and monitoring

The shipped replay uses the first 3,000 post-deduplication test records in time order. On an empty ledger the default boot configuration scores that slice once as a batch. User replay uses one-row scoring and records time of inference. This replay sample is narrower than the test window, and repeated replays repeat labels. Dashboard replay fraud detection describes retained events. The test metrics remain separate.

Local SHAP shows signed contributions in the underlying explainer output units, raw log-odds for the selected Logistic Regression. Calibration runs after this score. Global SHAP uses mean absolute attribution on 160 validation rows. The 2D anomaly projection uses PCA fitted to training data and applied to a fixed validation sample. Detectors score in the full transformed space. PSI compares recent accepted events with training histogram bins and marks a distribution shift at 0.25 given at least 50 retained rows. A shift flag alone gives no evidence of confirmed performance loss.

Model benchmark latency times 25 warmed single-row scores. Throughput times a batch of up to 1,024 rows. Serving latency measures the calibrated model and Isolation Forest together. Batch records report batch elapsed scoring time divided by batch size. Network, API validation, SHAP and database writes are outside that measurement.
