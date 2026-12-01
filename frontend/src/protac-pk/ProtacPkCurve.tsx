import type { Data } from "plotly.js";
import type { Language } from "../types";
import { InteractivePlot } from "../presentation/plots/InteractivePlot";
import { formatPkValue, pkRoutes } from "./endpoints";
import type { ProtacPkRow } from "./types";

export function ProtacPkCurve({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const series = pkRoutes.flatMap((route) => {
    const points = row.curves?.[route.id];
    return points?.length ? [{ ...route, points }] : [];
  });
  if (!series.length) {
    return (
      <section className="protac-pk-curve-empty">
        <h3>{zh ? "暂无药时曲线" : "No concentration–time data"}</h3>
        <p>
          {zh
            ? "导入含给药途径、剂量、采样时间和小鼠血浆实测浓度的 CSV，即可查看对应曲线。"
            : "Import a CSV with route, dose, sampling time and measured mouse plasma concentration to view the curves."}
        </p>
      </section>
    );
  }
  const time = zh ? "时间 (h)" : "Time (h)";
  const concentration = zh
    ? "血浆浓度 (ng/mL)"
    : "Plasma concentration (ng/mL)";
  const data: Data[] = series.map(
    ({ id, dose, color, dash, symbol, points }) => ({
      type: "scatter",
      mode: "lines+markers",
      name: id + " · " + dose,
      x: points.map(([value]) => value),
      y: points.map(([, value]) => value),
      line: { color, dash, width: 2.8 },
      marker: { color, symbol, size: 8, line: { color: "#fff", width: 1 } },
      hovertemplate:
        "%{fullData.name}<br>" +
        time +
        ": %{x:.4g}<br>" +
        concentration +
        ": %{y:.4g}<extra></extra>",
    }),
  );
  return (
    <div className="pk-curve">
      <InteractivePlot
        title={zh ? "实测浓度–时间曲线" : "Measured concentration–time curves"}
        data={data}
        language={language}
        height={340}
        layout={{
          xaxis: {
            title: { text: time, standoff: 10 },
            gridcolor: "#e7edf5",
            automargin: true,
          },
          yaxis: {
            title: { text: concentration, standoff: 10 },
            gridcolor: "#e7edf5",
            automargin: true,
          },
          legend: { orientation: "h", x: 0, y: 1.04, yanchor: "bottom" },
          margin: { l: 68, r: 18, t: 52, b: 60 },
        }}
      />
      <details className="pk-method">
        <summary>{zh ? "查看采样数据" : "View sampled concentrations"}</summary>
        <div className="pk-sampling-tables">
          {series.map(({ id, dose, points }) => (
            <table key={id}>
              <caption>
                {id} · {dose}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{time}</th>
                  <th scope="col">{concentration}</th>
                </tr>
              </thead>
              <tbody>
                {points.map(([hour, value]) => (
                  <tr key={hour}>
                    <th scope="row">{formatPkValue(hour, language)}</th>
                    <td>{formatPkValue(value, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </details>
    </div>
  );
}
