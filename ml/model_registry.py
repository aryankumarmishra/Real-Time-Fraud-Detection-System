"""Promote a locally trusted bundle with a private MLflow production alias."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import tempfile

REGISTRY_NAME = "FraudLens"
DEFAULT_TRACKING = "sqlite:///experiments/mlflow.db"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def verify_bundle(directory):
    manifest = json.loads((directory / "manifest.json").read_text())
    required = {"predictor.joblib", "report.json", "reference.npz", "validation.npz", "replay.npz", "experiments.json"}
    if not required.issubset(manifest["files"]):
        raise ValueError("Bundle manifest omits required files.")
    for name, sha in manifest["files"].items():
        if Path(name).name != name or digest(directory / name) != sha:
            raise ValueError(f"Invalid artifact checksum: {name}")
    return manifest


def active_directory():
    if path := os.environ.get("ARTIFACT_DIR"):
        return Path(path)
    pointer = Path("models/current.json")
    return Path("models/bundles") / json.loads(pointer.read_text())["version"]


def promote(version, tracking_uri=DEFAULT_TRACKING):
    from mlflow.tracking import MlflowClient

    if Path(version).name != version:
        raise ValueError("Expected a local bundle version.")
    root = Path("models")
    path = root / "bundles" / version
    manifest = verify_bundle(path)
    client = MlflowClient(tracking_uri=tracking_uri)
    registered = manifest["registry_version"]
    run = client.get_model_version(REGISTRY_NAME, registered)
    if run.run_id != manifest["run_id"]:
        raise ValueError("Registry and bundle run IDs differ.")
    client.set_registered_model_alias(REGISTRY_NAME, "production", registered)
    with tempfile.NamedTemporaryFile(mode="w", dir=root, delete=False) as file:
        json.dump({"version": version}, file)
    os.replace(file.name, root / "current.json")
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version")
    parser.add_argument("--tracking", default=os.getenv("MLFLOW_TRACKING_URI", DEFAULT_TRACKING))
    args = parser.parse_args()
    print(json.dumps(promote(args.version, args.tracking), indent=2))
