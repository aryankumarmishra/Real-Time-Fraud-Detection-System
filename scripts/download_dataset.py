"""Fetch and verify the public TensorFlow mirror of the ULB benchmark."""
from pathlib import Path
import argparse
import hashlib
import tempfile
import urllib.request

from ml.data_loader import MIRROR, MIRROR_SHA256

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output", type=Path, default=Path("datasets/creditcard.csv"))
    args = cli.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=args.output.parent) as download, urllib.request.urlopen(
        MIRROR, timeout=120
    ) as response:
        while block := response.read(1024 * 1024):
            download.write(block)
        download.flush()
        download.seek(0)
        if hashlib.file_digest(download, "sha256").hexdigest() != MIRROR_SHA256:
            raise SystemExit("Checksum mismatch. The dataset was not installed.")
        download.seek(0)
        import shutil
        with args.output.with_suffix(".part").open("wb") as target:
            shutil.copyfileobj(download, target)
        args.output.with_suffix(".part").replace(args.output)
    print(args.output)
