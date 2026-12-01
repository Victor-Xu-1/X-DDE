"""Keep the released scores and measured source values distinct in CSV exports."""

if __package__:
    from ..admet.serialization import rows_csv
    from .materials import MEASUREMENTS
    from .model_lock import CSV_FIELDS
else:
    from materials import MEASUREMENTS
    from model_lock import CSV_FIELDS
    from serialization import rows_csv


def prediction_csv(rows):
    columns = (*CSV_FIELDS, *(f"observed_{key}" for key in MEASUREMENTS))
    combined = [
        {
            **row,
            "predictions": {
                **row["predictions"],
                **{f"observed_{key}": value for key, value in row.get("observations", {}).items()},
            },
        }
        for row in rows
    ]
    return rows_csv(combined, columns)
