import type { Data } from "plotly.js";
import type { Language } from "../types";
import { InteractivePlot } from "../presentation/plots/InteractivePlot";
import {
  formatPkValue,
  pkRoutes,
  pkTimeWindow,
  type PkRoute,
} from "./endpoints";
import type { ProtacPkRow } from "./types";

export function ProtacPkCurve({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const hasSamples = pkRoutes.some(({ id }) => row.curves?.[id]?.length);
  return (
    <div className="pk-curve">
      <p className="pk-curve-note">
        {hasSamples
          ? zh
            ? "标记为导入的实测采样点。虚线仅连接相邻采样点。"
            : "Markers are imported measurements. Dotted lines only connect consecutive samples."
          : zh
            ? "导入含给药途径、剂量、采样时间和小鼠血浆浓度的 CSV 后可查看实测点。"
            : "Import a CSV with route, dose, sample time and mouse plasma concentration to display observations."}
      </p>
      <div className="pk-curve-grid">
        {pkRoutes.map((route) => (
          <PkRoutePlot
            key={route.id}
            route={route}
            row={row}
            language={language}
          />
        ))}
      </div>
    </div>
  );
}

function PkRoutePlot({
  row,
  route: { id, dose, color, symbol },
  language,
}: {
  row: ProtacPkRow;
  route: PkRoute;
  language: Language;
}) {
  const zh = language === "zh";
  const points = row.curves?.[id] ?? [];
  const title = id + " · " + dose;
  const end = pkTimeWindow(row, id);
  const time = zh ? "时间 (h)" : "Time (h)";
  const concentration = zh
    ? "血浆浓度 (ng/mL)"
    : "Plasma concentration (ng/mL)";
  if (!points.length) {
    return (
      <section className="protac-pk-curve-empty" aria-label={title}>
        <h3>{title}</h3>
        <p>
          {zh
            ? "暂无该途径实测浓度"
            : "No observed concentrations for this route"}
        </p>
        <p className="pk-curve-note">
          {zh ? "时间轴" : "Time window"} 0–
          {end.toLocaleString(zh ? "zh-CN" : "en")} h
        </p>
      </section>
    );
  }
  const trace: Data = {
    type: "scatter",
    mode: points.length > 1 ? "lines+markers" : "markers",
    name: title + (zh ? " · 实测" : " · Observed"),
    x: points.map(([hour]) => hour),
    y: points.map(([, value]) => value),
    customdata: points.map(([hour, value]) => [String(hour), String(value)]),
    line: { shape: "linear", color, dash: "dot", width: 1.6 },
    marker: { color, symbol, size: 8, line: { color: "#fff", width: 1 } },
    hovertemplate:
      "%{fullData.name}<br>" +
      time +
      ": %{customdata[0]}<br>" +
      concentration +
      ": %{customdata[1]}<extra></extra>",
  };
  return (
    <section className="pk-route-chart" aria-label={title}>
      <InteractivePlot
        title={title}
        data={[trace]}
        language={language}
        height={325}
        layout={{
          xaxis: {
            title: { text: time },
            range: [0, end],
            gridcolor: "#e7edf5",
            automargin: true,
          },
          yaxis: {
            title: { text: concentration },
            gridcolor: "#e7edf5",
            rangemode: "tozero",
            automargin: true,
          },
          legend: { orientation: "h", x: 0, y: 1.04, yanchor: "bottom" },
          showlegend: true,
          margin: { l: 65, r: 15, t: 46, b: 54 },
        }}
      />
      <details className="pk-method">
        <summary>{zh ? "查看采样数据" : "View sampled concentrations"}</summary>
        <table className="pk-route-samples" aria-label={title}>
          <thead>
            <tr>
              <th scope="col">{time}</th>
              <th scope="col">{concentration}</th>
            </tr>
          </thead>
          <tbody>
            {points.map(([hour, value]) => (
              <tr key={hour}>
                <th scope="row" title={String(hour)}>
                  {formatPkValue(hour, language)}
                </th>
                <td title={String(value)}>{formatPkValue(value, language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
