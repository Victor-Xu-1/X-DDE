"""Independent operation, source identity and declared prediction coverage."""

from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import ValidationError

from opendde_workbench.capabilities.definitions import CAPABILITIES
from opendde_workbench.engine_registry import engine_for
from opendde_workbench.protac_pk.backend import ProtacPkBackend
from opendde_workbench.protac_pk.model_lock import WEIGHTS, reference_value
from opendde_workbench.protac_pk.result import PredictionRow
from opendde_workbench.requests import TASK_ADAPTER, input_identifiers


def test_mouse_pk_is_a_distinct_typed_operation():
    ref = {"asset_id": str(uuid4()), "sha256": "a" * 64, "record": 3, "version_id": str(uuid4())}
    raw = {"operation": "protac_pk_predict", "molecule": ref, "scientific_inputs": [ref]}
    task = TASK_ADAPTER.validate_python(raw)
    assert task.name == "Mouse pharmacokinetics"
    assert input_identifiers(task) == {ref["asset_id"]}
    assert engine_for(task.operation).id == CAPABILITIES["protac.pk"].environment == "protac_pk"
    for changes in (
        {"scientific_inputs": []},
        {"library": {"asset_id": ref["asset_id"], "sha256": ref["sha256"]}},
        {"name": "x" * 81},
        {"options": {"dose": 20}},
    ):
        with pytest.raises(ValidationError):
            TASK_ADAPTER.validate_python({**raw, **changes})


def test_mouse_pk_report_verifies_exact_endpoint_coverage_and_calibration():
    predictions = {
        column: value
        for key in WEIGHTS
        for column, value in (
            (f"{key}_score", 0.0),
            (f"{key}_reference_value", reference_value(key, 0)),
        )
    }
    row = {
        "record": 3,
        "source_record_sha256": "a" * 64,
        "name": "Contract check",
        "smiles": "c1ccncc1",
        "status": "predicted",
        "duplicate_of_record": None,
        "reason": None,
        "predictions": predictions,
    }
    assert PredictionRow.model_validate(row).predictions["CL_1_score"] == 0.0
    for change in ({"F_pct": 20}, {"CL_1_reference_value": 10}, {"CL_1_score": "0.0"}):
        with pytest.raises(ValidationError):
            PredictionRow.model_validate({**row, "predictions": {**predictions, **change}})


def test_unconfigured_runtime_does_not_load_a_model(settings, monkeypatch):
    def unexpected(path: Path):
        raise AssertionError(f"unexpected model read at {path}")

    monkeypatch.setattr("opendde_workbench.protac_pk.backend.verify_bundle", unexpected)
    backend = ProtacPkBackend(settings)
    with pytest.raises(ValueError, match="Prepare the independent"):
        backend.check()
