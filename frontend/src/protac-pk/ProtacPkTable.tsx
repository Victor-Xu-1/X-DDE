import type { Language } from "../types";
import { endpoints, groups } from "./endpoints";
import type { ProtacPkRow } from "./types";

function display(value: number | null | undefined, language: Language) {
  return value == null
    ? "—"
    : value.toLocaleString(language === "zh" ? "zh-CN" : "en", {
        maximumSignificantDigits: 4,
      });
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
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">{zh ? "指标" : "Endpoint"}</th>
              <th scope="col">{zh ? "模型参考值" : "Model estimate"}</th>
              {measured && <th scope="col">{zh ? "实测" : "Measured"}</th>}
            </tr>
          </thead>
          {groups.map(([group, cn, en]) => (
            <tbody key={group}>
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
                        <td>{display(row.observations?.[key], language)}</td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          ))}
        </table>
      </div>
      <p>
        {zh
          ? "模型参考值用 99 条公开记录换算。空白表示当前模型未提供该指标。STAT6 等其他靶点与分子胶的准确性尚未验证。"
          : "Model estimates use a scale rebuilt from 99 public records. Dashes indicate endpoints outside the released model. Accuracy for other targets and molecular glues is unverified."}
      </p>
    </>
  );
}
