"""Validate the native PK report against the exact source snapshot before indexing."""

import json
from hashlib import sha256
from math import isclose
from typing import Annotated, Literal

from pydantic import Field, FiniteFloat, model_validator

from ..admet.manifest import MAX_RECORDS
from ..admet.serialization import rows_csv
from ..artifacts import contained
from ..chemistry.screen_contract import LibraryRef
from ..chemistry.sdf_io import split_records
from ..scientific_objects import MoleculeRef, ScientificModel
from .model_lock import (
    CALIBRATION_SHA256,
    CSV_FIELDS,
    MODEL_FILES,
    MODEL_REVISION,
    VERSIONS,
    WEIGHTS,
    reference_value,
)

Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class PredictionRow(ScientificModel):
    record: int = Field(ge=0, le=499)
    source_record_sha256: Digest
    name: str = Field(min_length=1, max_length=120)
    smiles: str | None = Field(max_length=5000)
    duplicate_of_record: int | None = Field(ge=0, le=499)
    status: Literal["predicted", "failed"]
    reason: (
        Literal[
            "invalid_sdf_record",
            "heavy_atom_limit",
            "disconnected_components_require_preparation",
            "unsupported_model_representation",
            "native_prediction_unavailable",
        ]
        | None
    )
    predictions: dict[str, Annotated[FiniteFloat, Field(strict=True)] | None] = Field(
        max_length=len(CSV_FIELDS)
    )

    @model_validator(mode="after")
    def model_coverage(self):
        if self.status == "failed":
            if (
                self.reason is None
                or self.predictions
                or (self.reason == "native_prediction_unavailable") != bool(self.smiles)
            ):
                raise ValueError("A failed PK record must have a reason and no predictions.")
            return self
        if self.reason or not self.smiles or set(self.predictions) != set(CSV_FIELDS):
            raise ValueError("The published mouse PK endpoints are incomplete.")
        for key in WEIGHTS:
            score = self.predictions[f"{key}_score"]
            value = self.predictions[f"{key}_reference_value"]
            if score is None:
                raise ValueError("The native PK score is missing.")
            expected = reference_value(key, score)
            if value != expected and (
                value is None or expected is None or not isclose(value, expected, rel_tol=1e-10)
            ):
                raise ValueError("The reference value differs from the declared calibration.")
        return self


class ProtacPkResult(ScientificModel):
    operation: Literal["protac_pk_predict"]
    schema_version: Literal[1]
    complete: Literal[True]
    # MoleculeRef fills missing record and conformer indices; classify whole files first.
    source: Annotated[LibraryRef | MoleculeRef, Field(union_mode="left_to_right")]
    model_revision: str
    model_weights: dict[str, Digest]
    runtime_versions: dict[str, str]
    reference_calibration_sha256: Digest
    rows: tuple[PredictionRow, ...] = Field(min_length=1, max_length=MAX_RECORDS)
    csv_sha256: Digest


def validate_result(raw, task, directory):
    report = ProtacPkResult.model_validate(raw)
    if (
        report.source != task.source
        or report.model_revision != MODEL_REVISION
        or report.model_weights != MODEL_FILES
        or report.runtime_versions != VERSIONS
        or report.reference_calibration_sha256 != CALIBRATION_SHA256
    ):
        raise ValueError("Mouse PK report provenance does not match the requested calculation.")
    bindings = json.loads((directory / "bindings.json").read_bytes())
    relative = bindings[str(task.source.asset_id)].removeprefix("/job/assets/")
    source = contained(directory / "assets", relative).read_bytes()
    if sha256(source).hexdigest() != task.source.sha256:
        raise ValueError("The original PK input changed.")
    blocks = split_records(source)
    indices = [task.molecule.record] if task.molecule else list(range(len(blocks)))
    if len(indices) != len(report.rows) or max(indices) >= len(blocks):
        raise ValueError("The mouse PK report changed the number of requested records.")
    seen = {}
    for index, row in zip(indices, report.rows, strict=True):
        if row.record != index or row.source_record_sha256 != sha256(blocks[index]).hexdigest():
            raise ValueError("The mouse PK report changed a source record's identity.")
        if row.duplicate_of_record != seen.get(row.smiles):
            raise ValueError("The mouse PK report changed the identity of a duplicate.")
        if row.smiles:
            seen.setdefault(row.smiles, index)
    table = contained(directory / "output", "predictions.csv").read_bytes()
    if table != rows_csv(raw["rows"], CSV_FIELDS) or sha256(table).hexdigest() != report.csv_sha256:
        raise ValueError("The downloadable PK table differs from the validated report.")
