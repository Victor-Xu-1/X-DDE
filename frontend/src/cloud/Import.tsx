import { useState } from "react";
import { base } from "./api";
import { fasta, imported, type Draft } from "./draft";
export async function upload(input: File | string, ligand = false) {
  if (typeof input !== "string" && input.size > 5242880)
    throw Error("5 MiB maximum");
  const res = await fetch(base + (ligand ? "ligand" : "parse"), {
    method: "POST",
    body: input,
    headers:
      typeof input === "string"
        ? {}
        : { "X-Model-Extension": input.name.split(".").pop()!.toLowerCase() },
  });
  if (!res.ok) throw Error("AnewFold HTTP " + res.status);
  return res.json();
}
export function Import({
  zh,
  transfer,
  draft,
  change,
  connected,
}: {
  zh: boolean;
  transfer: (pending: boolean) => void;
  draft: Draft;
  change: (v: Draft) => void;
  connected: boolean;
}) {
  const [text, setText] = useState(""),
    [id, setId] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [append, setAppend] = useState(false);
  async function load(source: string | File, pdb = false) {
    setBusy(true);
    transfer(true);
    setError("");
    try {
      let next: Draft;
      if (pdb) {
        if (!connected)
          throw Error(zh ? "请先连接 API Key" : "Connect API key first");
        next = imported(await upload(source));
      } else {
        const s = typeof source === "string" ? source : await source.text();
        if (/^[\[{]/.test(s.trim())) next = imported(JSON.parse(s));
        else {
          const items = fasta(s);
          next = append
            ? { ...draft, items: [...draft.items, ...items] }
            : { ...draft, items, covalent_bonds: [], constraint: {} };
        }
      }
      change(next);
      setText("");
      setId("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      transfer(false);
    }
  }
  return (
    <details>
      <summary>
        {zh ? "导入 FASTA、JSON 或 PDB 结构" : "Import FASTA, JSON or PDB"}
      </summary>
      <fieldset disabled={busy}>
        <textarea
          aria-label="FASTA / JSON"
          placeholder="FASTA / AnewFold · Protenix JSON"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <label>
          <input
            type="checkbox"
            checked={append}
            onChange={(e) => setAppend(e.target.checked)}
          />
          {zh
            ? "FASTA 追加到现有分子，未标类型默认蛋白，请复核"
            : "Append FASTA. Check types, default protein."}
        </label>
        <button
          type="button"
          disabled={!text.trim()}
          onClick={() => load(text)}
        >
          {zh ? "导入文本" : "Import text"}
        </button>
        <p>
          {zh
            ? "JSON 和结构导入会替换草稿。PDB、mmCIF 文件或编号将发送到 AnewFold 解析。"
            : "JSON and structure imports replace this draft. PDB/mmCIF files and IDs are sent to AnewFold for parsing."}
        </p>
        <input
          type="file"
          aria-label="FASTA / JSON / PDB / mmCIF"
          accept=".fa,.faa,.fasta,.txt,.json,.pdb,.cif,.mmcif"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file, /\.(pdb|cif|mmcif)$/i.test(file.name));
            e.target.value = "";
          }}
        />
        <input
          aria-label="PDB ID"
          placeholder="PDB ID · 1UBQ"
          maxLength={4}
          value={id}
          onChange={(e) => setId(e.target.value)}
        />
        <button
          type="button"
          disabled={!connected || !/^[a-z0-9]{4}$/i.test(id)}
          onClick={() => load(id, true)}
        >
          {zh ? "解析 PDB" : "Parse PDB"}
        </button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </details>
  );
}
