import { unzipSync } from "fflate";
import { Problem } from "./anewfold.mjs";
const limit = 32 * 1024 * 1024;
export async function structures(response) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit)
      throw new Problem(413, "Preview exceeds 32 MiB. Download the ZIP.");
    chunks.push(chunk);
  }
  const raw = new Uint8Array(await new Blob(chunks).arrayBuffer());
  if (raw[0] !== 80 || raw[1] !== 75) throw new Problem(422, "Invalid archive");
  let expanded = 0;
  const files = unzipSync(raw, {
    filter(entry) {
      if (
        !/\.(?:mmcif|cif|pdb)$/i.test(entry.name) ||
        entry.name.startsWith("__MACOSX/")
      )
        return false;
      expanded += entry.originalSize;
      if (expanded > limit)
        throw new Problem(413, "Structures exceed 32 MiB. Download the ZIP.");
      return true;
    },
  });
  return Object.entries(files)
    .filter(([, data]) => data.length)
    .map(([name, data]) => ({
      name,
      data,
      format: /\.pdb$/i.test(name) ? "pdb" : "cif",
    }));
}
