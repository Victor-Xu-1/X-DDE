import { useState } from "react";
import { failureReason } from "../admet/labels";
import { artifactUrl } from "../api";
import { MoleculeImage } from "../presentation/MoleculeImage";
import { ResearchTabs } from "../presentation/ResearchTabs";
import type { Job, Language } from "../types";
import { ProtacPkCurve } from "./ProtacPkCurve";
import { ProtacPkOverview } from "./ProtacPkOverview";
import { ProtacPkTable } from "./ProtacPkTable";
import type { ProtacPkResult } from "./types";
import "./protac-pk.css";

export function ProtacPkResults({
  job,
  result,
  language,
}: {
  job: Job;
  result: ProtacPkResult;
  language: Language;
}) {
  const zh = language === "zh";
  const [record, select] = useState(
    result.rows.find((item) => item.status === "predicted")?.record ??
      result.rows[0]?.record,
  );
  const row =
    result.rows.find((item) => item.record === record) ?? result.rows[0];
  if (!row) return null;
  const reason =
    row.reason === "invalid_smiles"
      ? zh
        ? "SMILES 无法解析，请核对输入。"
        : "The SMILES could not be parsed. Check the input."
      : failureReason(row.reason, zh);
  const title = zh ? "小鼠药代结果" : "Mouse PK results";
  return (
    <section className="protac-pk-result" aria-label={title}>
      <header className="protac-pk-toolbar">
        <div>
          <h3>{row.name || (zh ? "小鼠药代结果" : "Mouse PK results")}</h3>
          <span>EGFR-PROPK</span>
        </div>
        {result.rows.length > 1 && (
          <label>
            {zh ? "分子记录" : "Molecule record"}
            <select
              value={row.record}
              onChange={(event) => select(Number(event.target.value))}
            >
              {result.rows.map((item) => (
                <option key={item.record} value={item.record}>
                  #{item.record + 1} · {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <a
          className="secondary-button"
          href={artifactUrl(job.id, "predictions.csv")}
          download
        >
          {zh ? "下载 CSV" : "Download CSV"}
        </a>
      </header>
      {row.status === "failed" && (
        <p role="status" className="error-box">
          {reason}
        </p>
      )}
      <ProtacPkOverview row={row} language={language} />
      <ResearchTabs
        key={row.record}
        label={title}
        tabs={[
          {
            id: "metrics",
            label: zh ? "药代指标" : "PK endpoints",
            content: (
              <div className="protac-pk-workspace">
                <div className="protac-pk-readout">
                  <ProtacPkTable row={row} language={language} />
                </div>
              </div>
            ),
          },
          {
            id: "curves",
            label: zh ? "药时曲线" : "Concentration–time",
            content: <ProtacPkCurve row={row} language={language} />,
          },
          ...(row.smiles
            ? [
                {
                  id: "structure",
                  label: zh ? "分子结构" : "Molecular structure",
                  content: (
                    <MoleculeImage
                      source={{ smiles: row.smiles }}
                      label={row.name}
                      language={language}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
    </section>
  );
}
