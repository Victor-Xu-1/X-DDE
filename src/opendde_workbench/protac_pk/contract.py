"""An independent task contract for the published mouse PROTAC model."""

from typing import Literal

from ..admet.contract import MolecularPredictionInput, MolecularTaskName


class ProtacPkTask(MolecularPredictionInput):
    operation: Literal["protac_pk_predict"] = "protac_pk_predict"
    name: MolecularTaskName = "Mouse pharmacokinetics"
