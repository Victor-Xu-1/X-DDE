import type { Language } from "../types";
import { endpoints, formatPkValue, groups } from "./endpoints";
import type { ProtacPkRow } from "./types";

function display(value: number | null | undefined, language: Language) {
  return value == null ? "—" : formatPkValue(value, language);
}

export function ProtacPkTable({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const measured = Boolean(Object.keys(row.observations ?? {}).length);
  return (
    <>
      <div className="table-scroll pk-endpoint-table">
        <table aria-label={zh ? "小鼠药代指标" : "Mouse PK endpoints"}>
          <thead>
            <tr>
              <th scope="col">{zh ? "指标" : "Endpoint"}</th>
              <th scope="col">{zh ? "模型参考值" : "Model estimate"}</th>
              {measured && (
                <th scope="col">{zh ? "导入实测" : "Imported measurement"}</th>
              )}
            </tr>
          </thead>
          {groups.map(([group, cn, en]) => (
            <tbody key={group} data-pk-group={group}>
              <tr className="pk-table-group">
                <th scope="rowgroup" colSpan={measured ? 3 : 2}>
                  {zh ? cn : en}
                </th>
              </tr>
              {endpoints
                .filter((endpoint) => endpoint[4] === group)
                .map(([key, titleCn, titleEn, unit, , model, factor]) => {
                  const value = model
                    ? row.predictions[model + "_reference_value"]
                    : null;
                  const native = model
                    ? row.predictions[model + "_score"]
                    : null;
                  const estimated =
                    value == null ? null : value * (factor ?? 1);
                  return (
                    <tr key={key} data-pk-endpoint={key}>
                      <th scope="row">
                        {zh ? titleCn : titleEn}
                        <small>
                          {zh && unit === "% remaining" ? "剩余 %" : unit}
                        </small>
                      </th>
                      <td
                        data-present={estimated != null}
                        data-model-score={native ?? undefined}
                        title={
                          native == null
                            ? undefined
                            : `${zh ? "原始分数" : "Native score"} ${native}`
                        }
                      >
                        {display(estimated, language)}
                      </td>
                      {measured && (
                        <td data-present={row.observations?.[key] != null}>
                          {display(row.observations?.[key], language)}
                        </td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      </div>
      <details className="pk-method">
        <summary>
          {zh ? "数值来源与适用范围" : "Data sources and model scope"}
        </summary>
        <p>
          {zh
            ? "模型参考值用 99 条公开记录换算。「—」表示该来源暂无数值。F%、AUC、Cmax 和药时曲线只能显示导入的数据。STAT6 等其他靶点与分子胶的预测准确性尚未验证。"
            : "Model estimates use a scale rebuilt from 99 public records. A dash marks an unavailable value in that column. F%, AUC, Cmax and curves display imported data only. Accuracy for other targets and molecular glues is unverified."}
        </p>
      </details>
    </>
  );
}
