"""Bind a prediction to its exact structural file or study CSV."""

from ..admet.bindings import admet_bindings
from .materials import MAX_BYTES, read_csv


def pk_bindings(task, assets):
    if task.smiles is not None:
        return {}
    if task.table is None:
        return admet_bindings(task, assets)
    asset = assets.get(task.table.asset_id)
    if (
        asset.kind != "measurements"
        or asset.suffix != ".csv"
        or asset.sha256 != task.table.sha256
        or asset.size > MAX_BYTES
    ):
        raise ValueError("Use an exact PK CSV input no larger than 8 MiB.")
    path = assets.path(asset)
    with path.open("rb") as stream:
        read_csv(stream.read(MAX_BYTES + 1))
    return {asset.id: asset}
