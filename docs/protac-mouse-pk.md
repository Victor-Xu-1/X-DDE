# PROTAC mouse pharmacokinetics

In **Small tools**, open **Mouse pharmacokinetics**. Paste or drop a structure image, paste one SMILES, or select SDF or CSV. A candidate set can contain up to 50 compounds. Enable EGFR-PROPK and select **Predict mouse PK**. The result opens on the IV, PO and microsomal endpoints. The summary shows the doses and the imported F% when available. **Concentration–time** has independent IV 1 mg/kg and PO 10 mg/kg charts and source tables. The initial time window covers at least 24 h, five route-specific half-lives when available, and all observed time points. It uses the reference half-life, then the measured half-life, then the fitted terminal half-life. **Molecular structure** shows the submitted 2D drawing. The download contains the full endpoint table and the same task is available in **Properties and safety**.

Raw sample times and concentrations are retained. With at least three positive IV samples, the chart fits a single-bolus exponential. For at least seven positive IV samples it also compares a positive two-exponential model by AICc on log concentrations. The PO fit uses the matching IV disposition, first-order absorption and a fitted bioavailability between 0 and 1. It requires at least four positive PO samples with observations on both sides of the highest measured concentration. The solid curve is an exploratory fit, and the dotted tail is model extrapolation after the final sample. The fit error shown is the exponential of the RMSE of the log concentrations against the fitted data. The oral fit's F is separate from an imported experimental F%. The fit assumes linear disposition between the two doses and an IV bolus. The current release has no validated structure-only concentration–time predictor.

The model runs on CPU for the lifetime of a task. The platform starts with the backend disabled. Turning the backend on permits submissions without preloading weights.

## Released endpoints

| Endpoint | Route and dose in source study | Units |
| --- | --- | --- |
| Clearance | IV, 1 mg/kg | mL/min/kg |
| Steady-state volume of distribution | IV, 1 mg/kg | mL/kg |
| Terminal half-life | PO, 10 mg/kg | h |

Scores are the outputs of the [published EGFR-PROPK weights](https://github.com/Zhang-Ran-0119/EGFR-PROPK/tree/6940cb90c449e6c6d0678508fc2f228da796e028). The authors did not publish the fitted target scaler. Reference estimates apply the authors' transform with a scale reconstructed from 99 complete public measurements. The download distinguishes the scores and reference estimates. The [study](https://doi.org/10.1038/s42004-026-01938-3) used CD-1 mice and EGFR-targeting PROTACs. Other targets, molecular glues, and other dosing conditions need independent validation. F%, AUC, Cmax, Tmax, and concentration–time curves require separately trained endpoints.

## CSV input and measured concentration–time profiles

Use the downloadable header template. The only required column for structure prediction is `smiles`. Add `compound_id` to distinguish entries that share a structure. Summary columns use the units in their names. HLM and MLM represent percentage remaining at 60 minutes. Enter IV and PO summary data using the labeled 1 mg/kg IV and 10 mg/kg PO regimens.

For every row with in-vivo summary measurements or curve points, declare `species=mouse` and `matrix=plasma`. For each measured curve point add `route`, `dose_mg_kg`, `time_h` and `concentration_ng_ml`. Repeat the same compound ID and SMILES across time points. The accepted routes and doses are `IV,1` and `PO,10`. One series per compound and route can contain up to 200 distinct times. Blank measurements stay blank. Imported measurements are shown separately from model estimates and retain the original CSV identity.

## Prepare the optional runtime

Use a Linux host with cgroup v2 and a user systemd session. Set `PK_HOME` to the chosen component directory, create an isolated Python 3.11 environment, and install the reviewed CPU dependencies:

```sh
uv venv --python 3.11 "$PK_HOME/venv"
uv pip install --python "$PK_HOME/venv/bin/python" \
  --index-url https://download.pytorch.org/whl/cpu 'torch==2.8.0+cpu'
uv pip install --python "$PK_HOME/venv/bin/python" \
  'numpy==1.26.4' 'rdkit==2025.9.5' 'catboost==1.2.8' 'dgl==1.1.3' 'dgllife==0.3.2'
```

With X-DDE installed in its usual Python environment, run the provisioner from the source checkout:

```sh
python scripts/provision-protac-pk.py "$PK_HOME"
```

The provisioner verifies the published artifacts, extracts native CatBoost model bytes without executing pickle and stages the DGL weights. The three original checkpoints and public calibration data match the [authors' CC BY 4.0 archive](https://doi.org/10.5281/zenodo.18276159). The GIN encoder is from [DGL-LifeSci](https://github.com/awslabs/dgl-lifesci). A prepared directory can be moved with the service stopped, provided the venv is recreated at its final path. Place the prepared runtime at `$WB_HOME/runtimes/protac-pk` for discovery on each X-DDE start. A local installation can link that path to its prepared runtime. Set `WB_PROTAC_PK_HOME` in the service environment to override the default. Task execution uses the existing resource controller and does not fetch files.
