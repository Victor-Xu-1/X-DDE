# Hosted model gateway

Build with npm ci and npm run build in this directory. Copy dist/models.mjs to the private Site worker. Dispatch only /api/models/anewfold/ to models(request,env) behind Sites authentication. Supply RELAY_FILES (private R2) and a dedicated random 256-bit X_DDE_MODEL_VAULT secret. Replacing the secret requires clearing and reconnecting saved keys. Never use the connector token.

The hosted navigation flag enables the React entry. Each signed-in identity owns its AES-GCM encrypted credential, task receipts and cached previews. Removing the key retains receipts and cached structures. ZIP downloads require the original provider account. No sequences are stored in task metadata. Selecting a task refreshes its status every 20 seconds. Unconfirmed submissions need reconciliation on AnewFold before another submission. Preview supports up to 100 PDB/mmCIF files and a 32 MiB archive and expanded structure budget. The original ZIP streams directly.

The Site accepts AnewFold v1 and its Constraint model. Protein, DNA, RNA, ion, SMILES, CCD and uploaded ligand entities use the same validated task_info schema as the submission review. Template search requires MSA. A ternary preset describes two proteins and one intact ligand without inferring bonds or claiming degradation activity.

FASTA and JSON are parsed locally. PDB IDs and PDB/mmCIF inputs use POST parse/pdb. Ligand files use PUT upload/ligand with a private user-scoped receipt. Only submit FILE_ references uploaded by this identity. These two routes require the provider to accept API-key authentication. The gateway limits uploaded files to 5 MiB and prediction JSON to 1 MiB. Review heavy-atom accounting and file geometry at the provider. Tests use mocked network responses, not experimental evidence.
