"""Validate the ULB European cardholder schema and keep chronological splits disjoint."""
from pathlib import Path
import hashlib

import numpy as np
import pandas as pd

FEATURES = ["Time", *[f"V{i}" for i in range(1, 29)], "Amount"]
LABEL = "Class"
MIRROR = "https://storage.googleapis.com/download.tensorflow.org/data/creditcard.csv"
MIRROR_SHA256 = "76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89"


def load_dataset(path: Path):
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    frame = pd.read_csv(path)
    if set(frame.columns) != set(FEATURES + [LABEL]) or frame.empty:
        raise ValueError("Expected Time, V1–V28, Amount and Class")
    frame = frame[FEATURES + [LABEL]].apply(pd.to_numeric, errors="raise")
    missing = frame.isna().sum().astype(int).to_dict()
    if not np.isfinite(frame.to_numpy()).all():
        raise ValueError(f"Missing or non-finite values. Missing by field: {missing}")
    if set(frame[LABEL]) != {0, 1} or (frame[["Time", "Amount"]] < 0).any().any():
        raise ValueError("Class requires both 0 and 1. Time and Amount must be nonnegative.")
    duplicate_count = int(frame.duplicated(FEATURES + [LABEL]).sum())
    conflicting = frame.groupby(FEATURES, sort=False)[LABEL].transform("nunique").gt(1)
    unique = frame.loc[~conflicting].drop_duplicates(FEATURES, keep="first")
    unique = unique.sort_values("Time", kind="stable").reset_index(drop=True)
    return unique, {
        "sha256": digest, "rows": len(frame), "fraud": int(frame[LABEL].sum()),
        "missing": missing, "duplicates": duplicate_count,
        "conflicting_rows": int(conflicting.sum()), "usable_rows": len(unique),
    }


def chronological_split(frame):
    """Never split transactions that share the same elapsed timestamp."""
    times = frame["Time"].to_numpy()
    edges = [0, *[int(np.searchsorted(times, times[int(len(frame) * p)]))
                  for p in (.60, .70, .85)], len(frame)]
    splits = {name: frame.iloc[start:end].copy()
              for name, start, end in zip(("train", "calibration", "validation", "test"),
                                          edges[:-1], edges[1:])}
    if any(part[LABEL].nunique() != 2 for part in splits.values()):
        raise ValueError("Each chronological interval needs at least one example of each class.")
    return splits
