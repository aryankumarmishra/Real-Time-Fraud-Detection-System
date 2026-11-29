import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin

from ml.data_loader import FEATURES


class TransactionFeatures(TransformerMixin, BaseEstimator):
    """Elapsed Time defines splits. Exclude it from inference to avoid extrapolating two days."""
    names = FEATURES[1:-1] + ["Log amount"]

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        frame = X if isinstance(X, pd.DataFrame) else pd.DataFrame(X, columns=FEATURES)
        return np.column_stack((frame[FEATURES[1:-1]].to_numpy(), np.log1p(frame["Amount"])))

    def get_feature_names_out(self, input_features=None):
        return np.asarray(self.names)
