import { useState } from "react";
import {
  fresh,
  molecule,
  serialize,
  type Draft,
  type Kind,
  type Task,
} from "./draft";
import { Connections } from "./Links";
import { Entities } from "./Entities";
import { Import } from "./Import";
import type { Language } from "../types";
const presets: [string, string, Kind[]][] = [
  ["单蛋白", "Protein", ["proteinChain"]],
  ["蛋白–小分子", "Protein–ligand", ["proteinChain", "smiles"]],
  ["蛋白–蛋白", "Protein–protein", ["proteinChain", "proteinChain"]],
  [
    "PROTAC 三元复合物",
    "PROTAC ternary complex",
    ["proteinChain", "proteinChain", "smiles"],
  ],
];
export function Prediction({
  language,
  connected,
  busy,
  submit,
}: {
  language: Language;
  connected: boolean;
  busy: boolean;
  submit: (task: Task) => void;
}) {
  const zh = language === "zh",
    t = (a: string, b: string) => (zh ? a : b);
  const [pending, transfer] = useState(false);
  const [draft, set] = useState(fresh);
  const patch = (v: Partial<Draft>) => set((old) => ({ ...old, ...v }));
  const { items, constraint, covalent_bonds } = draft;
  const locked = !!(
    constraint.contact?.length ||
    constraint.pocket ||
    covalent_bonds.length
  );
  let task: Task | undefined,
    error = "";
  try {
    task = serialize(draft);
  } catch (e) {
    error = (e as Error).message;
  }
  const ready = !!task && connected && !busy && !pending;
  const residues = items.reduce(
    (s, m) =>
      s +
      (["proteinChain", "dnaSequence", "rnaSequence"].includes(m.kind)
        ? m.value.replace(/\s/g, "").length * m.count
        : 0),
    0,
  );
  const ternary =
    items.length === 3 &&
    items[0].kind === "proteinChain" &&
    items[1].kind === "proteinChain" &&
    ["smiles", "file", "ccd"].includes(items[2].kind);
  return (
    <form
      className="af-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && task) submit(task);
      }}
    >
      <fieldset disabled={busy || pending}>
        <label>
          {t("任务名称", "Task name")}
          <input
            maxLength={64}
            required
            placeholder="complex_01"
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <Import
          transfer={transfer}
          zh={zh}
          draft={draft}
          change={set}
          connected={connected}
        />
        <h3>{t("分子体系", "Molecular system")}</h3>
        <div className="af-row af-presets">
          {presets.map(([cn, en, types]) => (
            <button
              key={en}
              type="button"
              disabled={locked}
              onClick={() => {
                const next = types.map((kind, i) =>
                  items[i]?.kind === kind ||
                  (kind === "smiles" &&
                    ["file", "ccd"].includes(items[i]?.kind))
                    ? items[i]
                    : molecule(kind),
                );
                if (
                  items.some(
                    (m) => !next.includes(m) && (m.value || m.mods.length),
                  ) &&
                  !confirm(
                    t(
                      "切换预设将移除不匹配的分子，是否继续？",
                      "Remove unmatched molecules and switch preset?",
                    ),
                  )
                )
                  return;
                patch({ items: next });
              }}
            >
              {t(cn, en)}
            </button>
          ))}
        </div>
        {ternary && (
          <p>
            {t(
              "PROTAC 输入顺序：① 靶蛋白　② E3 招募蛋白　③ 完整 PROTAC（含连接子）。三者默认非共价。",
              "PROTAC order: 1 target, 2 E3 recruiter protein, 3 intact PROTAC including linker. No inter-entity bonds by default.",
            )}
          </p>
        )}
        <Entities
          transfer={transfer}
          language={language}
          items={items}
          change={(items) => patch({ items })}
          connected={connected}
          locked={locked}
        />
        <Connections zh={zh} links={draft} save={patch} />
        <h3>{t("预测设置", "Prediction settings")}</h3>
        <label>
          {t("模型", "Model")}
          <select
            value={draft.model_name}
            onChange={(e) => patch({ model_name: e.target.value })}
          >
            <option value="anewfold_v1">AnewFold v1</option>
            <option value="anewfold_v1_constraint">
              AnewFold v1 · Constraint
            </option>
          </select>
        </label>
        {(constraint.contact?.length || constraint.pocket) &&
        draft.model_name === "anewfold_v1" ? (
          <p>
            {t(
              "使用约束时建议选用 Constraint 模型。",
              "Consider the Constraint model for guided predictions.",
            )}
          </p>
        ) : null}
        <div className="af-row">
          <label>
            <input
              type="checkbox"
              checked={draft.use_msa}
              onChange={(e) =>
                patch({
                  use_msa: e.target.checked,
                  use_template: e.target.checked && draft.use_template,
                })
              }
            />{" "}
            MSA
          </label>
          <label>
            <input
              type="checkbox"
              checked={draft.use_template}
              disabled={!draft.use_msa}
              onChange={(e) => patch({ use_template: e.target.checked })}
            />
            {t("结构模板", "Templates")}
          </label>
        </div>
        <div className="af-row">
          {(
            [
              ["N_sample", t("采样", "Samples"), 10],
              ["N_cycle", t("循环", "Recycles"), 50],
              ["N_step", t("扩散步数", "Diffusion steps"), 1000],
            ] as const
          ).map(([field, title, max]) => (
            <label key={field}>
              {title}
              <input
                type="number"
                min={1}
                max={max}
                value={draft[field] || ""}
                onChange={(e) => patch({ [field]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <label>
          {t("随机种子（1–5 个，用逗号分隔）", "Seeds (1–5, comma separated)")}
          <input
            value={draft.seeds}
            onChange={(e) => patch({ seeds: e.target.value })}
          />
        </label>
        <p>
          {items.length} {t("个分子条目", "entities")} · {residues} / 2048{" "}
          {t(
            "聚合物残基，配体、离子及修饰的重原子由服务端计数。",
            "polymer residues. The server counts additional heavy atoms.",
          )}
        </p>
        {error && draft.name && <p role="status">{error}</p>}
        {task && (
          <details>
            <summary>{t("核对提交 JSON", "Review submission JSON")}</summary>
            <pre>{JSON.stringify({ task_info: task }, null, 2)}</pre>
          </details>
        )}
        <p>
          {t(
            "提交会将整个分子体系和参数发送至 AnewFold，并消耗额度。结构预览保存在私有站点。",
            "Submission sends this system and settings to AnewFold and consumes quota. Previews are stored privately.",
          )}
        </p>
        <button className="model-submit" disabled={!ready}>
          {t("提交预测", "Submit prediction")}
        </button>
      </fieldset>
    </form>
  );
}
