import { Problem } from "./anewfold.mjs";
const max = 5 * 1024 * 1024;
async function receipt(scope, path) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(path),
  );
  return (
    scope +
    "uploads/" +
    Array.from(new Uint8Array(hash), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("")
  );
}
export async function verifyFiles(account, task) {
  for (const row of task.sequences) {
    const value = row.ligand?.ligand;
    if (
      value?.startsWith("FILE_") &&
      !(await account.store.head(await receipt(account.scope, value.slice(5))))
    )
      throw new Problem(400, "Upload the ligand file in this workspace first.");
  }
}
export async function importStructure(request, api, account, ligand) {
  const form = new FormData();
  const fileName = request.headers.get("x-model-extension")?.toLowerCase();
  if (!fileName && !ligand) {
    const id = (await request.text()).trim();
    if (!/^[a-zA-Z0-9]{4}$/.test(id)) throw new Problem(400, "Invalid PDB ID");
    form.append("pdb_id", id);
  } else {
    const allowed = ligand
      ? ["sdf", "mol", "mol2", "pdb"]
      : ["pdb", "cif", "mmcif"];
    if (!allowed.includes(fileName))
      throw new Problem(400, "Unsupported file type");
    if (Number(request.headers.get("content-length")) > max)
      throw new Problem(413, "5 MiB maximum");
    const blob = await request.blob();
    if (!blob.size || blob.size > max)
      throw new Problem(400, "Empty file or larger than 5 MiB");
    form.append(
      ligand ? "file" : fileName === "pdb" ? "pdb_file" : "cif_file",
      blob,
      "input." + fileName,
    );
  }
  if (!ligand) return api.parse(form);
  const data = await api.upload(form);
  const path =
    typeof data === "string" ? data : data.path || data.file_path || data.url;
  if (typeof path !== "string" || !/\.(sdf|mol2?|pdb)$/i.test(path))
    throw new Problem(502, "No ligand path returned");
  await account.store.put(await receipt(account.scope, path), "1");
  return { path };
}
