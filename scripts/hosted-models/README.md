# Hosted model gateway

Build with npm ci and npm run build in this directory. Copy dist/models.mjs to the private Site worker. Dispatch only /api/models/anewfold/ to models(request,env) behind Sites authentication. Supply RELAY_FILES (private R2) and a dedicated random 256-bit X_DDE_MODEL_VAULT secret. Replacing the secret requires clearing and reconnecting saved keys. Never use the connector token.

The hosted navigation flag enables the React entry. Each signed-in identity owns its AES-GCM encrypted credential, task receipts and cached previews. Removing the key retains receipts and cached structures. ZIP downloads require the original provider account. No sequences are stored in task metadata. Selecting a task refreshes its status every 20 seconds. Unconfirmed submissions need reconciliation on AnewFold before another submission. Preview supports up to 100 PDB/mmCIF files and a 32 MiB archive and expanded structure budget. The original ZIP streams directly.

Only AnewFold v1 single standard protein sequences are supported. Other providers should implement their own validated payloads and result mapping. No arbitrary remote URLs are accepted.
