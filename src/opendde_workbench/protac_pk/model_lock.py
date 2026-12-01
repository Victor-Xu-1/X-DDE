"""Pinned author artifacts and the scope of the released CatBoost checkpoints."""

from hashlib import sha256
from pathlib import Path

MODEL_REVISION = "6940cb90c449e6c6d0678508fc2f228da796e028"
MODEL_SOURCE = f"https://raw.githubusercontent.com/Zhang-Ran-0119/EGFR-PROPK/{MODEL_REVISION}"
GIN_SOURCE = (
    "https://dgl-data.s3-accelerate.amazonaws.com/dgllife/pre_trained/gin_supervised_masking.pth"
)
GIN_FILE = "gin_supervised_masking.pth"
GIN_SHA256 = "a43274c29be5a8cf38f990794d0dc3fcc0572dfa5524240e77ed1c6aa1b54fb8"
CALIBRATION_SHA256 = "e63a54a54159d7f85f6b1a45b7bab60027e563e26be33bfb81fe0400a7b3523d"
VERSIONS = {
    "catboost": "1.2.8",
    "dgl": "1.1.3",
    "dgllife": "0.3.2",
    "numpy": "1.26.4",
    "rdkit": "2025.9.5",
    "torch": "2.8.0+cpu",
}
# IDs preserve the authors' dose and endpoint names. Each pair records the published
# pickle hash and its embedded native CatBoost bytes. Installation never unpickles it.
WEIGHTS = {
    "CL_1": (
        "91ce5d29b04d6124dbe904ed25e5f3d13cea6e33e6af8d4ef9193c518dfe4301",
        "1c4ceba1ec7b908c73938d46d60ec0570002048ef9f936adcc4590a5d9f61f81",
    ),
    "Vss_1": (
        "dfc529bc658e8fba38495fb54a80fc438649f33ce2ae13bb7756e10d1be04f1a",
        "a93463f2e87598a18386dfa72024e4de284ff8c0760fe792e1a424336ddfda33",
    ),
    "t0.5_10": (
        "bec19d8a4a6766ef65a9968360c452cd91a82248a04d026233b162911c0d6376",
        "c689521f25683a5cc91d5c29b58bbc0e02bcaae3562a70a5c03936b6e616a194",
    ),
}
CSV_FIELDS = tuple(f"{key}_{metric}" for key in WEIGHTS for metric in ("score", "reference_value"))
MODEL_FILES = {
    **{f"{endpoint}.cbm": identity[1] for endpoint, identity in WEIGHTS.items()},
    GIN_FILE: GIN_SHA256,
}
# Mean and population SD of log10(y+1) over 99 complete public labels. The fitted
# training scaler is absent upstream, so this is a reconstruction, not its identity.
REFERENCE_CALIBRATION = {
    "CL_1": (0.8028902516969971, 0.4227173003288215),
    "Vss_1": (2.911400563638643, 0.38698653108622494),
    "t0.5_10": (0.6117282783516167, 0.22231751154012028),
}


def verify_bundle(root: Path):
    for name, digest in MODEL_FILES.items():
        file = root / name
        if file.is_symlink() or file.stat().st_size > 8 * 1024**2:
            raise ValueError("Unexpected PROTAC PK model file.")
        if sha256(file.read_bytes()).hexdigest() != digest:
            raise ValueError("PROTAC PK model file did not match its published digest.")


def reference_value(key, score):
    mean, deviation = REFERENCE_CALIBRATION[key]
    exponent = mean + score * deviation
    return 10**exponent - 1 if 0 <= exponent < 300 else None
