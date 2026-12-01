#!/usr/bin/env python3
"""Stage pinned public EGFR-PROPK weights for an already prepared CPU environment."""

import argparse
from hashlib import sha256
from pathlib import Path
from pickletools import genops
from tempfile import TemporaryDirectory
from urllib.request import urlopen

from opendde_workbench.protac_pk.model_lock import (
    GIN_FILE,
    GIN_SHA256,
    GIN_SOURCE,
    MODEL_SOURCE,
    WEIGHTS,
    verify_bundle,
)

MAX_BYTES = 8 * 1024**2


def read_artifact(url, digest, source):
    if source:
        path = source / url.rsplit("/", 1)[-1]
        with path.open("rb") as stream:
            data = stream.read(MAX_BYTES + 1)
    else:
        with urlopen(url, timeout=45) as stream:
            data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES or sha256(data).hexdigest() != digest:
        raise ValueError("The published artifact did not match its pinned SHA-256.")
    return data


def provision(home, source):
    home.mkdir(parents=True, exist_ok=True)
    weights = home / "weights"
    if weights.exists():
        verify_bundle(weights)
        return
    with TemporaryDirectory(dir=home) as temporary:
        stage = Path(temporary) / "weights"
        stage.mkdir()
        for key, (published_sha, _) in WEIGHTS.items():
            data = read_artifact(f"{MODEL_SOURCE}/models/{key}.pkl", published_sha, source)
            native = [
                value
                for _, value, _ in genops(data)
                if isinstance(value, bytes) and value.startswith(b"CBM1")
            ]
            if len(native) != 1:
                raise ValueError("Could not identify one native CatBoost payload.")
            (stage / f"{key}.cbm").write_bytes(native[0])
        (stage / GIN_FILE).write_bytes(read_artifact(GIN_SOURCE, GIN_SHA256, source))
        verify_bundle(stage)
        stage.rename(weights)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("home", type=Path, help="Directory containing venv/ and weights/")
    parser.add_argument("--source-dir", type=Path, help="Previously downloaded original files")
    args = parser.parse_args()
    provision(args.home, args.source_dir)
