"""Load native weights for one bounded, CPU-only task."""

from importlib.metadata import version
from math import isfinite
from pathlib import Path

from features import features_for
from model_lock import GIN_FILE, VERSIONS, WEIGHTS, reference_value, verify_bundle


class Model:
    def __init__(self, root: Path):
        if any(version(name) != expected for name, expected in VERSIONS.items()):
            raise RuntimeError("PROTAC PK runtime versions do not match the model lock.")
        verify_bundle(root)
        import torch
        from catboost import CatBoostRegressor
        from dgllife.model.gnn import GIN

        torch.set_num_threads(1)
        self.gin = GIN([120, 3], [6, 3], num_layers=5, emb_dim=300, JK="last", dropout=0.5)
        checkpoint = torch.load(root / GIN_FILE, map_location="cpu", weights_only=True)
        self.gin.load_state_dict(checkpoint.get("model_state_dict", checkpoint))
        self.gin.eval()
        self.models = {}
        for endpoint in WEIGHTS:
            model = CatBoostRegressor()
            model.load_model(str(root / f"{endpoint}.cbm"), format="cbm")
            self.models[endpoint] = model

    def predict(self, smiles):
        import numpy as np

        try:
            features = features_for(smiles, self.gin)
        except (ValueError, IndexError):
            return {}
        if not np.isfinite(features).all():
            return {}
        predictions = {}
        for key, model in self.models.items():
            if features.size != len(model.feature_names_):
                raise RuntimeError("Molecular features do not match the published model.")
            score = float(model.predict(features, thread_count=1))
            if not isfinite(score):
                return {}
            predictions[key] = {"score": score, "reference_value": reference_value(key, score)}
        return predictions
