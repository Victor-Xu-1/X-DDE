import { useState } from "react";
import { failureReason } from "../admet/labels";
import { artifactUrl } from "../api";
import { MoleculeImage } from "../presentation/MoleculeImage";
import type { Job, Language } from "../types";
import type { ProtacPkResult } from "./types";
import "./protac-pk.css";

const endpoints = [
  ["CL_1", "静脉清除率", "IV clearance", "mL/min/kg", "1 mg/kg IV"],
  [
    "Vss_1",
    "稳态分布容积",
    "Steady-state volume of distribution",
    "mL/kg",
    "1 mg/kg IV",
  ],
  ["t0.5_10", "口服终末半衰期", "PO terminal half-life", "h", "10 mg/kg PO"],
] as const;

function display(value: number | null | undefined, language: Language) {
  return value == null
    ? "—"
    : value.toLocaleString(language === "zh" ? "zh-CN" : "en", {
        maximumSignificantDigits: 4,
      });
}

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
  const [record, select] = useState(result.rows[0]?.record);
  const row =
    result.rows.find((item) => item.record === record) ?? result.rows[0];
  if (!row) return null;
  return (
    <section
      className="protac-pk-result"
      aria-label={zh ? "小鼠药代结果" : "Mouse PK results"}
    >
      <div className="protac-pk-toolbar">
        <strong>EGFR-PROPK</strong>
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
        <a href={artifactUrl(job.id, "predictions.csv")} download>
          {zh ? "下载 CSV" : "Download CSV"}
        </a>
      </div>
      <div className="protac-pk-workspace">
        {row.smiles && (
          <MoleculeImage
            source={{ smiles: row.smiles }}
            label={row.name}
            language={language}
          />
        )}
        <div className="protac-pk-readout">
          {row.status === "failed" ? (
            <p role="status">{failureReason(row.reason, zh)}</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{zh ? "指标" : "Endpoint"}</th>
                    <th scope="col">
                      {zh ? "参考换算值" : "Reference estimate"}
                    </th>
                    <th scope="col">{zh ? "原始分数" : "Native score"}</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map(([key, cn, en, unit, dose]) => {
                    const estimate = row.predictions[key + "_reference_value"];
                    return (
                      <tr key={key}>
                        <th scope="row">
                          {zh ? cn : en}
                          <small>{dose}</small>
                        </th>
                        <td>
                          {display(estimate, language)}
                          {estimate != null && <small>{unit}</small>}
                        </td>
                        <td>
                          {display(row.predictions[key + "_score"], language)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p>
            {zh
              ? "参考值用 99 条公开记录重建尺度。作者未发布原始标准化参数，其他靶点与分子胶也未在此模型上验证。"
              : "Reference estimates use a scale reconstructed from 99 public records. The fitted scaler is unpublished, and the model is unvalidated for other targets and molecular glues."}
          </p>
          <p>
            {zh
              ? "公开权重暂未覆盖 F%、AUC、Cmax、Tmax 或 IV／PO 浓度–时间曲线。"
              : "The released weights do not cover F%, AUC, Cmax, Tmax, or IV/PO concentration–time curves."}
          </p>
        </div>
      </div>
    </section>
  );
}
