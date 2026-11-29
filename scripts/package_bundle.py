"""Package and validate a trained serving bundle for an immutable model release."""
from pathlib import Path
import argparse
import tarfile

from ml.model_registry import active_directory, digest, verify_bundle


def package(destination):
    source = active_directory()
    manifest = verify_bundle(source)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(".part")
    with tarfile.open(temporary, "w:gz") as archive:
        for name in sorted([*manifest["files"], "manifest.json"]):
            archive.add(source / name, arcname=name, recursive=False)
        archive.add("deploy/DATA-NOTICE.md", arcname="DATA-NOTICE.md", recursive=False)
    temporary.replace(destination)
    print(f"{digest(destination)}  {destination}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("deploy/serving.tar.gz"))
    package(parser.parse_args().output)
