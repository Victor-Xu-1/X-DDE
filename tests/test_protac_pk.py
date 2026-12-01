"""Independent operation, source identity and declared prediction coverage."""

from pathlib import Path
from uuid import uuid4

import pytest
from pydantic import ValidationError

from opendde_workbench.capabilities.definitions import CAPABILITIES
from opendde_workbench.engine_registry import engine_for
from opendde_workbench.protac_pk.backend import ProtacPkBackend
from opendde_workbench.protac_pk.materials import read_csv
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


def test_pasted_smiles_is_a_distinct_snapshot_without_required_assets():
    task = TASK_ADAPTER.validate_python(
        {"operation": "protac_pk_predict", "smiles": "  c1ccccc1  "}
    )
    assert task.smiles == "c1ccccc1"
    assert input_identifiers(task) == set()
    with pytest.raises(ValidationError, match="SMILES"):
        TASK_ADAPTER.validate_python({"operation": "protac_pk_predict", "smiles": "CC CO"})


def test_csv_preserves_summary_values_and_sorted_route_specific_observations():
    csv = (
        b"compound_id,SMILES,po_f_pct,species,matrix,route,dose_mg_kg,time_h,concentration_ng_ml\n"
        b"X,c1ccccc1,5,mouse,plasma,PO,10,4,1\n"
        b"X,c1ccccc1,,mouse,plasma,IV,1,0.25,18\n"
        b"X,c1ccccc1,,mouse,plasma,PO,10,1,7\n"
    )
    (record,) = read_csv(csv)
    assert record.observations == {"po_f_pct": 5}
    assert record.curves == {"IV": [(0.25, 18)], "PO": [(1, 7), (4, 1)]}
    for changed in (
        csv.replace(b"PO,10", b"PO,1"),
        csv.replace(b"mouse,plasma", b"rat,whole blood"),
        csv.replace(b"mouse,plasma", b"mouse,"),
        csv.replace(b",4,1", b",1,1"),
        csv.replace(b",4,1", b",4,NaN"),
        csv.replace(b"X,c1ccccc1,,", b"X,C1CCCCC1,,", 1),
    ):
        with pytest.raises(ValueError, match="CSV row"):
            read_csv(changed)


def test_unconfigured_runtime_does_not_load_a_model(settings, monkeypatch):
    def unexpected(path: Path):
        raise AssertionError(f"unexpected model read at {path}")

    monkeypatch.setattr("opendde_workbench.protac_pk.backend.verify_bundle", unexpected)
    backend = ProtacPkBackend(settings)
    with pytest.raises(ValueError, match="Prepare the independent"):
        backend.check()


def test_prepared_runtime_is_discovered_at_start_and_can_be_overridden(tmp_path, monkeypatch):
    from opendde_workbench.settings import Settings

    monkeypatch.setenv("WB_HOME", str(tmp_path))
    monkeypatch.delenv("WB_STATE_DIR", raising=False)
    monkeypatch.delenv("WB_PROTAC_PK_HOME", raising=False)
    assert Settings.from_env().protac_pk_home is None

    runtime = tmp_path / "runtimes/protac-pk"
    runtime.mkdir(parents=True)
    assert Settings.from_env().protac_pk_home == runtime.resolve()
    monkeypatch.setenv("WB_PROTAC_PK_HOME", "")
    assert Settings.from_env().protac_pk_home == runtime.resolve()

    override = tmp_path / "configured-pk"
    monkeypatch.setenv("WB_PROTAC_PK_HOME", str(override))
    assert Settings.from_env().protac_pk_home == override.resolve()
