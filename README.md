# Benchmark data attribution

The replay and SHAP background contain anonymised records from **Credit Card Fraud Detection**, attributed to the Université Libre de Bruxelles (ULB) Machine Learning Group and Worldline. The experiment report contains statistics derived from those records.

- Original dataset and licensing declaration at https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud
- Verified TensorFlow mirror at https://storage.googleapis.com/download.tensorflow.org/data/creditcard.csv
- Database licence at https://opendatacommons.org/licenses/odbl/1-0/
- Database contents licence at https://opendatacommons.org/licenses/dbcl/1-0/

The bundled extraction is available under the same database and contents terms. It is stored as compressed NumPy arrays. The columns are Time, V1–V28 and Amount. Replay labels and deduplicated chronological row indices are separate arrays. The repository's MIT licence covers source code.

## Model downloads

- [Serving bundle](./fraudlens-serving.tar.gz) contains the calibrated Logistic Regression winner, fitted Isolation Forest, benchmark metadata, and replay.
- [Trained candidates and plots](./fraudlens-trained-candidates.tar.gz) contains the 12 candidates and original exported MLflow validation plots, final test plots, thresholds, and run summaries.

These Joblib objects require the versioned Python modules and dependencies from the main branch. Check the manifest and use trusted artifacts.
