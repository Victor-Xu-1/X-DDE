"""An independent task contract for the published mouse PROTAC model."""

from typing import Literal

from pydantic import Field, field_validator, model_validator

from ..admet.contract import MolecularPredictionInput, MolecularTaskName
from ..chemistry.screen_contract import LibraryRef
from .materials import verify_smiles


class ProtacPkTask(MolecularPredictionInput):
    operation: Literal["protac_pk_predict"] = "protac_pk_predict"
    name: MolecularTaskName = "Mouse pharmacokinetics"
    smiles: str | None = Field(
        default=None, max_length=5000, exclude_if=lambda value: value is None
    )
    table: LibraryRef | None = Field(default=None, exclude_if=lambda value: value is None)

    @field_validator("smiles")
    @classmethod
    def standard_smiles(cls, value):
        return verify_smiles(value.strip()) if value is not None else None

    @model_validator(mode="after")
    def one_source(self):
        if (
            sum(
                value is not None
                for value in (self.molecule, self.library, self.smiles, self.table)
            )
            != 1
        ):
            raise ValueError("Choose one molecular record, SDF, CSV, or SMILES.")
        return self

    @property
    def source(self):
        return self.molecule or self.library or self.table
