"""Run an exact molecular snapshot through the published PK models."""

import json
import os
import sys
from hashlib import sha256
from pathlib import Path

from inputs import text_records
from model import Model
from model_lock import CALIBRATION_SHA256, MODEL_FILES, MODEL_REVISION, VERSIONS
from native_inputs import inputs, molecular_rows
from pk_export import prediction_csv


def prediction_inputs(request, bindings, directory):
    records = text_records(request, bindings, directory)
    if records is None:
        source, rows, smiles, _ = inputs(request, bindings, directory)
        return source, rows, smiles

    from rdkit import Chem

    rows, smiles = molecular_rows(
        (
            (index, Chem.MolFromSmiles(record.smiles), record.digest, record.name)
            for index, record in enumerate(records)
        ),
        "invalid_smiles",
    )
    for row, record in zip(rows, records, strict=True):
        row["observations"] = record.observations
        row["curves"] = record.curves
    return request.get("table") or request["smiles"], rows, smiles


def run(directory, model_root):
    request = json.loads((directory / "request.json").read_bytes())
    bindings = json.loads((directory / "bindings.json").read_bytes())
    source, rows, smiles = prediction_inputs(request, bindings, directory)
    model = Model(model_root) if smiles else None
    predictions = {smile: model.predict(smile) for smile in smiles}
    for row in rows:
        if row["status"] == "pending":
            row["predictions"] = {
                f"{key}_{metric}": value
                for key, endpoint in predictions[row["smiles"]].items()
                for metric, value in endpoint.items()
            }
            row["status"] = "predicted" if row["predictions"] else "failed"
            if row["status"] == "failed":
                row["reason"] = "native_prediction_unavailable"
    output = directory / "output"
    table = prediction_csv(rows)
    report = {
        "operation": "protac_pk_predict",
        "schema_version": 1,
        "complete": True,
        "source": source,
        "model_revision": MODEL_REVISION,
        "model_weights": MODEL_FILES,
        "runtime_versions": VERSIONS,
        "reference_calibration_sha256": CALIBRATION_SHA256,
        "rows": rows,
        "csv_sha256": sha256(table).hexdigest(),
    }
    for name, content in (
        ("predictions.csv", table),
        ("result.json", json.dumps(report, allow_nan=False).encode()),
    ):
        pending = output / f"{name}.tmp"
        pending.write_bytes(content)
        pending.replace(output / name)


if __name__ == "__main__":
    root = Path(os.environ["XDDE_PROTAC_PK_HOME"]) / "weights"
    if len(sys.argv) == 2 and sys.argv[1] == "--probe":
        Model(root)
    elif len(sys.argv) == 2:
        run(Path(sys.argv[1]).resolve(), root)
    else:
        raise SystemExit("Provide exactly one job directory.")
