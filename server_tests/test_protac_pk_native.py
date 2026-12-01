"""Load the authors' native weights and verify a real, independent PROTAC inference."""

import json
import os
import subprocess
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import pytest

from opendde_workbench.models import Job, Status
from opendde_workbench.protac_pk.backend import RUNNER, environment
from opendde_workbench.protac_pk.result import validate_result
from opendde_workbench.requests import TASK_ADAPTER
from opendde_workbench.task_io import successful

FIXTURE = Path(__file__).parent / "fixtures/stat6-ternary-memory/full-R.sdf"


@pytest.mark.skipif(not os.environ.get("WB_PROTAC_PK_HOME"), reason="configure pinned PK runtime")
@pytest.mark.parametrize("source_kind", ["molecule", "library"])
def test_native_pk_weights_produce_three_validated_outputs(tmp_path, source_kind):
    home = Path(os.environ["WB_PROTAC_PK_HOME"])
    original = FIXTURE.read_bytes()
    reference = {"asset_id": str(uuid4()), "sha256": sha256(original).hexdigest()}
    value = {"operation": "protac_pk_predict"}
    if source_kind == "molecule":
        reference.update(record=0, version_id=str(uuid4()))
        value["scientific_inputs"] = [reference]
    value[source_kind] = reference
    task = TASK_ADAPTER.validate_python(value)
    (tmp_path / "assets").mkdir()
    (tmp_path / "output").mkdir()
    (tmp_path / "assets/molecule.sdf").write_bytes(original)
    (tmp_path / "request.json").write_text(task.model_dump_json(), encoding="utf-8")
    (tmp_path / "bindings.json").write_text(
        json.dumps({reference["asset_id"]: "/job/assets/molecule.sdf"}), encoding="utf-8"
    )
    subprocess.run(
        [home / "venv/bin/python", RUNNER, tmp_path],
        env=environment(home),
        check=True,
        timeout=120,
    )
    report = json.loads((tmp_path / "output/result.json").read_bytes())
    validate_result(report, task, tmp_path)
    job = Job(id=str(uuid4()), request=task, status=Status.RUNNING, created_at="2026-12-01")
    assert successful(job, tmp_path, 0)
    assert len(report["rows"]) == 1
    row = report["rows"][0]
    assert row["status"] == "predicted"
    assert len(row["predictions"]) == 6
    table = tmp_path / "output/predictions.csv"
    table.write_text("modified", encoding="utf-8")
    with pytest.raises(ValueError, match="table differs"):
        validate_result(report, task, tmp_path)
