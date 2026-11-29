# European Cardholders dataset

Run `python -m scripts.download_dataset` from the repository root after installing the training dependencies. This fetches a SHA-256-verified public TensorFlow mirror. You can also download the dataset using Kaggle and extract `creditcard.csv` here. Kaggle may require a signed-in account and its own access token.

The source contains `Time` in seconds since the first transaction, `Amount` in EUR, anonymised `V1`–`V28` principal components, and binary `Class`. It does not provide merchant data, account identities or calendar timestamps. The CSV stays outside Git.

See the original data and licence terms. [Kaggle](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud) · [Data attribution](../deploy/DATA-NOTICE.md)
