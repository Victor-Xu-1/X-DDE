import { useState } from "react";
import type { Language } from "../types";
import { PredictionEntityCard } from "../presentation/PredictionEntityCard";
import { kinds, molecule, type Kind, type Molecule } from "./draft";
import { upload } from "./Import";

const names: Record<Kind, [string, string]> = {
  proteinChain: ["蛋白质", "Protein"],
  dnaSequence: ["DNA", "DNA"],
  rnaSequence: ["RNA", "RNA"],
  ion: ["离子 · CCD", "Ion · CCD"],
  smiles: ["配体 · SMILES", "Ligand · SMILES"],
  ccd: ["配体 · CCD", "Ligand · CCD"],
  file: ["配体 · 3D 文件", "Ligand · 3D file"],
};
const hints = {
  proteinChain: "MKTAYIAKQRQISFVKSHFSRQ",
  dnaSequence: "ATGC",
  rnaSequence: "AUGC",
  ion: "ZN",
  smiles: "CC(=O)Oc1ccccc1C(=O)O",
  ccd: "ATP",
  file: "",
};
function LigandFile({
  zh,
  connected,
  transfer,
  value,
  save,
}: {
  zh: boolean;
  connected: boolean;
  transfer: (pending: boolean) => void;
  value: string;
  save: (value: string) => void;
}) {
  const [status, setStatus] = useState("");
  return (
    <>
      <p>
        {zh
          ? "选择即上传至 AnewFold。请使用单分子三维坐标，最大 5 MiB。"
          : "Selecting uploads to AnewFold. One 3D molecule, up to 5 MiB."}
      </p>
      <input
        type="file"
        disabled={!connected || status === "…"}
        accept=".mol,.mol2,.pdb,.sdf"
        aria-label="SDF / MOL / MOL2 / PDB"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          transfer(true);
          save("");
          setStatus("…");
          try {
            const { path } = await upload(file, true);
            save(path);
            setStatus("");
          } catch (err) {
            setStatus(String(err));
          } finally {
            transfer(false);
          }
        }}
      />
      <p role="status">{status || value.split("/").pop()}</p>
    </>
  );
}
export function Entities({
  language,
  items,
  change,
  connected,
  transfer,
  locked,
}: {
  language: Language;
  items: Molecule[];
  change: (v: Molecule[]) => void;
  connected: boolean;
  transfer: (pending: boolean) => void;
  locked: boolean;
}) {
  const zh = language === "zh",
    t = (cn: string, en: string) => (zh ? cn : en);
  const [adding, setAdding] = useState<Kind>("proteinChain");
  const options = kinds.map((k) => (
    <option key={k} value={k}>
      {names[k][zh ? 0 : 1]}
    </option>
  ));
  return (
    <div className="molecular-inputs">
      {items.map((item, i) => {
        const { kind, value, count, mods } = item;
        const polymer = ["proteinChain", "dnaSequence", "rnaSequence"].includes(
          kind,
        );
        const patch = (p: Partial<Molecule>) =>
          change(items.map((v, n) => (i === n ? { ...v, ...p } : v)));
        const title = names[kind][zh ? 0 : 1] + " " + (i + 1);
        return (
          <PredictionEntityCard
            key={i + "-" + kind}
            kind={
              polymer
                ? kind === "proteinChain"
                  ? "protein"
                  : kind.slice(0, 3)
                : kind === "ion"
                  ? "ion"
                  : "ligand"
            }
            language={language}
            index={i}
            title={title}
            summary={
              polymer
                ? value.replace(/\s/g, "").length + " × " + count
                : "× " + count
            }
            controls={
              <button
                type="button"
                aria-label={t("移除 ", "Remove ") + title}
                disabled={locked || items.length === 1}
                onClick={() => change(items.filter((_, n) => n !== i))}
              >
                ×
              </button>
            }
          >
            <div className="af-row">
              <label>
                {t("分子类型", "Type")}
                <select
                  value={kind}
                  disabled={locked}
                  onChange={(e) => {
                    const next = e.target.value as Kind;
                    patch({
                      ...molecule(next),
                      count,
                      value:
                        polymer &&
                        ["proteinChain", "dnaSequence", "rnaSequence"].includes(
                          next,
                        )
                          ? value
                          : "",
                    });
                  }}
                >
                  {options}
                </select>
              </label>
              <label>
                {t("拷贝数", "Copies")}
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={count || ""}
                  onChange={(e) => patch({ count: Number(e.target.value) })}
                />
              </label>
            </div>
            {kind === "file" ? (
              <LigandFile
                transfer={transfer}
                zh={zh}
                connected={connected}
                value={value}
                save={(v) => patch({ value: v })}
              />
            ) : (
              <label>
                {title}
                <textarea
                  aria-label={title}
                  spellCheck={false}
                  rows={polymer ? 3 : 2}
                  placeholder={hints[kind]}
                  value={value}
                  onChange={(e) =>
                    patch({
                      value: polymer
                        ? e.target.value.replace(/^>[^\n]*\n/, "")
                        : e.target.value,
                    })
                  }
                />
              </label>
            )}
            {polymer && (
              <details open={mods.length > 0 || undefined}>
                <summary>
                  {t("残基修饰", "Modifications")} · {mods.length}
                </summary>
                {mods.map((m, n) => (
                  <div className="af-row" key={n}>
                    <label>
                      {t("位置", "Position")}
                      <input
                        type="number"
                        min={1}
                        value={m.position || ""}
                        onChange={(e) =>
                          patch({
                            mods: mods.map((v, j) =>
                              n === j
                                ? { ...v, position: Number(e.target.value) }
                                : v,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      CCD
                      <input
                        value={m.code}
                        onChange={(e) =>
                          patch({
                            mods: mods.map((v, j) =>
                              n === j ? { ...v, code: e.target.value } : v,
                            ),
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        patch({ mods: mods.filter((_, j) => j !== n) })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    patch({ mods: [...mods, { position: 1, code: "" }] })
                  }
                >
                  + CCD
                </button>
              </details>
            )}
          </PredictionEntityCard>
        );
      })}
      <div className="af-row">
        <select
          aria-label={t("新增分子类型", "New entity type")}
          value={adding}
          onChange={(e) => setAdding(e.target.value as Kind)}
        >
          {options}
        </select>
        <button
          type="button"
          onClick={() => change([...items, molecule(adding)])}
        >
          + {t("添加分子", "Add entity")}
        </button>
      </div>
      {locked && (
        <p>
          {t(
            "请先移除键与约束，再删除或更换分子类型，以免引用错位。",
            "Remove bonds and constraints before deleting or changing entity types.",
          )}
        </p>
      )}
    </div>
  );
}
