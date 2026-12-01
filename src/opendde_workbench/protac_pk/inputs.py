"""Keep SDF snapshots and pasted molecular text under the same task authority."""

from hashlib import sha256
from pathlib import Path

if __package__:
    from .materials import MAX_BYTES, TextRecord, read_csv
else:
    from materials import MAX_BYTES, TextRecord, read_csv


def snapshot_bytes(source, bindings, directory, suffix):
    relative = bindings[str(source["asset_id"])].removeprefix("/job/")
    path = directory / relative
    if (
        path.is_symlink()
        or path.suffix != suffix
        or not path.resolve().is_relative_to((directory / "assets").resolve())
        or path.stat().st_size > MAX_BYTES
    ):
        raise ValueError("PK input escapes its exact bounded snapshot.")
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != source["sha256"]:
        raise ValueError("The exact PK input changed.")
    return raw


def text_records(request, bindings, directory: Path):
    if request.get("smiles") is not None:
        return [TextRecord("SMILES", request["smiles"])]
    if request.get("table") is not None:
        return read_csv(snapshot_bytes(request["table"], bindings, directory, ".csv"))
    return None
