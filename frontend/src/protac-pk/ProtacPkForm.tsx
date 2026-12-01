import { useContext, useLayoutEffect, useState } from "react";
import { admetLimits } from "../admet/generated";
import { ReferencePicker } from "../diffsbdd/ReferencePicker";
import { useExampleTask } from "../examples/context";
import { Questionnaire } from "../guided/Questionnaire";
import { useInputTaskSubmit } from "../guided/useInputTaskSubmit";
import { TaskPresentationContext } from "../guided/TaskPresentation";
import { AssetPicker } from "../operations/AssetPicker";
import type { Asset } from "../operations/types";
import type { MoleculeRef } from "../research/types";
import { useSdfAsset } from "../research/useSdfAsset";
import type { Job, Language } from "../types";
import {
  UtilityFormImage,
  type UtilityImageValue,
} from "../utilities/UtilityImageInput";
import { useBackendRuntime } from "../utilities/backend-runtime";
import { csvColumns } from "./endpoints";

type InputKind = "molecule" | "library" | "table" | "smiles";

type Props = { language: Language; onCreated(job: Job): void };

export function ProtacPkForm(props: Props) {
  return (
    <UtilityFormImage language={props.language}>
      {(image) => <PkInputs {...props} image={image} />}
    </UtilityFormImage>
  );
}

function PkInputs({
  language,
  onCreated,
  image,
}: Props & { image: UtilityImageValue | null }) {
  const zh = language === "zh";
  const run = useInputTaskSubmit(onCreated);
  const presentation = useContext(TaskPresentationContext);
  const runtime = useBackendRuntime(
    presentation?.active !== false,
    "protac.pk",
  );
  const engine = runtime.catalogue?.engines.find(
    ({ id }) => id === "protac_pk",
  );
  const ready = runtime.readError
    ? false
    : engine && engine.ready && engine.enabled;
  const preset = useExampleTask("protac_pk_predict");
  const library = useSdfAsset(language, admetLimits.maxInputBytes);
  const [kind, setKind] = useState<InputKind>(
    preset?.table
      ? "table"
      : preset?.smiles
        ? "smiles"
        : preset?.library
          ? "library"
          : "molecule",
  );
  const [smiles, setSmiles] = useState(preset?.smiles ?? "");
  const [tableId, setTableId] = useState(preset?.table?.asset_id ?? "");
  const [tableAsset, setTableAsset] = useState<Asset | null>(null);
  const [molecule, setMolecule] = useState<MoleculeRef | null>(
    preset?.molecule ?? null,
  );
  const [name, setName] = useState("");
  useLayoutEffect(() => {
    if (image) {
      setMolecule(image.reference);
      setKind("molecule");
    }
  }, [image]);
  const selected = kind === "molecule" ? molecule : null;
  const file =
    kind === "library" && library.asset
      ? { asset_id: library.asset.id, sha256: library.asset.sha256 }
      : null;
  const table =
    kind === "table" && tableAsset && tableAsset.id === tableId
      ? { asset_id: tableAsset.id, sha256: tableAsset.sha256 }
      : undefined;
  const text = kind === "smiles" ? smiles.trim() : "";
  const title = zh ? "小鼠药代动力学" : "Mouse pharmacokinetics";
  return (
    <Questionnaire
      language={language}
      inputKey={JSON.stringify({ selected, file, table, text, name })}
      ready={ready}
      onCheckEnvironment={runtime.retry}
      busy={run.busy || (kind === "library" && library.loading)}
      error={run.error || (kind === "library" ? library.error : "")}
      unavailable={
        zh
          ? "请先配置并开启 EGFR-PROPK 后端。"
          : "Configure and enable the EGFR-PROPK backend."
      }
      submitLabel={zh ? "预测小鼠药代" : "Predict mouse PK"}
      onSubmit={() =>
        run.submit({
          operation: "protac_pk_predict",
          name: name.trim() || title,
          molecule: selected,
          library: file,
          scientific_inputs: selected ? [selected] : [],
          ...(table ? { table } : {}),
          ...(text ? { smiles: text } : {}),
        })
      }
      steps={[
        {
          title,
          inline: "input",
          valid: Boolean(
            selected ||
            (file && !library.loading) ||
            table ||
            (text && !/\s/.test(text)),
          ),
          content: (
            <>
              <p>
                {zh
                  ? "EGFR-PROPK · 小鼠 IV 清除率与稳态分布容积（1 mg/kg），PO 终末半衰期（10 mg/kg）。"
                  : "EGFR-PROPK · Mouse IV clearance and steady-state volume (1 mg/kg), and PO terminal half-life (10 mg/kg)."}
              </p>
              <label className="field">
                {zh ? "输入方式" : "Input format"}
                <select
                  value={kind}
                  onChange={(event) => setKind(event.target.value as InputKind)}
                >
                  <option value="molecule">
                    {zh ? "分子结构（单条）" : "Structure (one record)"}
                  </option>
                  <option value="library">
                    {zh ? "SDF 文件（批量）" : "SDF file (batch)"}
                  </option>
                  <option value="table">CSV</option>
                  <option value="smiles">SMILES</option>
                </select>
              </label>
              {kind === "molecule" ? (
                <ReferencePicker
                  kind="ligand"
                  allowedSuffixes={[".sdf"]}
                  value={molecule}
                  onChange={setMolecule}
                  language={language}
                  label={zh ? "研究分子" : "Research molecule"}
                  uploadKey={image?.key}
                />
              ) : kind === "library" ? (
                <AssetPicker
                  kind="ligand"
                  maxBytes={admetLimits.maxInputBytes}
                  allowedSuffixes={[".sdf"]}
                  value={library.asset?.id ?? ""}
                  onChange={(id) => void library.choose(id)}
                  language={language}
                  label={
                    zh
                      ? "候选分子 SDF（最多 50 条）"
                      : "Candidate SDF (up to 50 records)"
                  }
                />
              ) : kind === "table" ? (
                <>
                  <AssetPicker
                    kind="measurements"
                    allowedSuffixes={[".csv"]}
                    maxBytes={admetLimits.maxInputBytes}
                    value={tableId}
                    onChange={setTableId}
                    onSelectedAsset={setTableAsset}
                    language={language}
                    label={zh ? "候选分子与药代 CSV" : "Molecule and PK CSV"}
                  />
                  <a
                    download="mouse-pk-template.csv"
                    href={
                      "data:text/csv;charset=utf-8," +
                      encodeURIComponent(csvColumns.join(",") + "\n")
                    }
                  >
                    {zh ? "下载 CSV 模板" : "Download CSV template"}
                  </a>
                </>
              ) : (
                <label className="field">
                  SMILES
                  <textarea
                    rows={3}
                    maxLength={5000}
                    value={smiles}
                    onChange={(event) => setSmiles(event.target.value)}
                    placeholder={
                      zh ? "粘贴一条完整 SMILES" : "Paste one complete SMILES"
                    }
                  />
                </label>
              )}
              <label className="field">
                {zh ? "任务名称（可选）" : "Task name (optional)"}
                <input
                  value={name}
                  maxLength={80}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            </>
          ),
        },
      ]}
    />
  );
}
