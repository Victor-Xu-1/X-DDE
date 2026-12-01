"""Parse bounded PK CSV records without inferring measurements or sampling times."""

import csv
import json
from dataclasses import dataclass, field
from hashlib import sha256
from io import StringIO
from math import isfinite

MEASUREMENTS = (
    "hlm_60min_pct_remaining",
    "mlm_60min_pct_remaining",
    "iv_auc_ng_h_ml",
    "iv_t_half_h",
    "iv_vss_l_kg",
    "iv_cl_l_h_kg",
    "po_auc_ng_h_ml",
    "po_t_half_h",
    "po_cmax_ng_ml",
    "po_f_pct",
)
DOSES = {"IV": 1.0, "PO": 10.0}
CURVE_COLUMNS = ("route", "dose_mg_kg", "time_h", "concentration_ng_ml")
MAX_BYTES = 8 * 1024**2
MAX_COMPOUNDS = 50
MAX_POINTS = 200
MAX_CSV_ROWS = MAX_COMPOUNDS * (2 * MAX_POINTS + 1)


@dataclass
class TextRecord:
    name: str
    smiles: str
    observations: dict[str, float] = field(default_factory=dict)
    curves: dict[str, list[tuple[float, float]]] = field(default_factory=dict)

    @property
    def digest(self):
        return sha256(
            json.dumps(
                [self.name, self.smiles, self.observations, self.curves],
                sort_keys=True,
                allow_nan=False,
            ).encode()
        ).hexdigest()


def verify_smiles(value):
    if not value or len(value) > 5000 or any(char.isspace() or ord(char) < 32 for char in value):
        raise ValueError("Provide one nonempty SMILES of at most 5,000 characters.")
    return value


def numeric(value, column, line):
    try:
        number = float(value)
    except ValueError as exc:
        raise ValueError(f"CSV row {line}: {column} must be a number.") from exc
    if not isfinite(number) or number < 0:
        raise ValueError(f"CSV row {line}: {column} must be finite and nonnegative.")
    return number


def read_csv(raw):
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("Provide a nonempty PK CSV file up to 8 MiB.")
    try:
        reader = csv.DictReader(StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
        headers = [name.strip().lower() for name in (reader.fieldnames or [])]
        if "smiles" not in headers or len(headers) > 64 or len(headers) != len(set(headers)):
            raise ValueError("PK CSV requires a SMILES column and unique column names.")
        reader.fieldnames = headers
        groups = {}
        for index, row in enumerate(reader, start=1):
            line = reader.line_num
            if index > MAX_CSV_ROWS or None in row or None in row.values():
                raise ValueError(f"CSV row {line}: check the file size and column count.")
            record_csv_row(groups, {key: value.strip() for key, value in row.items()}, line)
    except (UnicodeDecodeError, csv.Error) as exc:
        raise ValueError("The PK file must be a valid UTF-8 CSV.") from exc
    if not groups:
        raise ValueError("The PK CSV does not contain any molecules.")
    for record in groups.values():
        for points in record.curves.values():
            points.sort()
    return list(groups.values())


def record_csv_row(groups, row, line):
    smiles = verify_smiles(row["smiles"])
    identifier = row.get("compound_id") or smiles
    if len(groups) >= MAX_COMPOUNDS and identifier not in groups:
        raise ValueError("A PK CSV can contain up to 50 compounds.")
    label = row.get("compound_id") or f"Compound {len(groups) + 1}"
    if len(label) > 120 or any(ord(char) < 32 for char in label):
        raise ValueError(f"CSV row {line}: provide a compound ID up to 120 characters.")
    record = groups.setdefault(identifier, TextRecord(label, smiles))
    if record.smiles != smiles:
        raise ValueError(f"CSV row {line}: one compound ID refers to multiple structures.")
    has_curve = any(row.get(key) for key in CURVE_COLUMNS)
    has_pk = any(row.get(key) for key in MEASUREMENTS if key.startswith(("iv_", "po_")))
    if has_curve or has_pk:
        species = row.get("species", "").casefold()
        matrix = row.get("matrix", "").casefold()
        if species not in {"mouse", "mus musculus"} or matrix != "plasma":
            raise ValueError(
                f"CSV row {line}: in-vivo measurements require species=mouse and matrix=plasma."
            )
    for key in MEASUREMENTS:
        if row.get(key):
            value = numeric(row[key], key, line)
            if record.observations.setdefault(key, value) != value:
                raise ValueError(f"CSV row {line}: conflicting values for {key}.")
    if not has_curve:
        return
    if not all(row.get(key) for key in CURVE_COLUMNS):
        raise ValueError(
            f"CSV row {line}: a curve point requires route, dose, time and concentration."
        )
    route = row["route"].upper()
    if route not in DOSES or numeric(row["dose_mg_kg"], "dose_mg_kg", line) != DOSES[route]:
        raise ValueError(f"CSV row {line}: required doses are IV 1 mg/kg and PO 10 mg/kg.")
    time = numeric(row["time_h"], "time_h", line)
    concentration = numeric(row["concentration_ng_ml"], "concentration_ng_ml", line)
    series = record.curves.setdefault(route, [])
    if len(series) >= MAX_POINTS or any(point[0] == time for point in series):
        raise ValueError(f"CSV row {line}: maximum 200 distinct times per route and compound.")
    series.append((time, concentration))
