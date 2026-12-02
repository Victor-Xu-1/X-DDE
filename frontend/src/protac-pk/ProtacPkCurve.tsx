import { useMemo } from "react";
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
import { fitMousePk, type PkFit } from "./pk-fit";

export function ProtacPkCurve({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const hasSamples = pkRoutes.some(({ id }) => row.curves?.[id]?.length);
  const fits = useMemo(() => fitMousePk(row.curves), [row.curves]);
  const hasFit = Boolean(fits.IV || fits.PO);
  return (
    <div className="pk-curve">
      <p className="pk-curve-note">
        {hasFit
          ? zh
            ? "点为导入实测；实线为拟合，末次采样后的虚线为外推。假设单次 IV 推注、PO 一阶吸收，按同一化合物共享处置参数。"
            : "Points are imported measurements, solid lines are fits, and dashed tails extrapolate past the last sample. Assumes IV bolus, first-order oral absorption, and shared disposition."
          : hasSamples
            ? zh
              ? "目前仅显示实测点。IV 拟合需要至少 3 个有效正浓度点；PO 还需至少 4 个正浓度点，覆盖峰前与峰后。"
              : "Only observations are shown. An IV fit needs at least 3 positive concentrations. A PO fit also needs at least 4 positive samples bracketing the peak."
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
            fit={fits[route.id]}
            waitingForOralFit={
              route.id === "PO" && Boolean(fits.IV) && !fits.PO
            }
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
  fit,
  waitingForOralFit,
}: {
  row: ProtacPkRow;
  route: PkRoute;
  language: Language;
  fit?: PkFit;
  waitingForOralFit: boolean;
}) {
  const zh = language === "zh";
  const points = row.curves?.[id] ?? [];
  const title = id + " · " + dose + " mg/kg";
  const end = pkTimeWindow(row, id, fit?.halfLife);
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
    mode: "markers",
    name: title + (zh ? " · 实测" : " · Observed"),
    x: points.map(([hour]) => hour),
    y: points.map(([, value]) => value),
    customdata: points.map(([hour, value]) => [String(hour), String(value)]),
    marker: { color, symbol, size: 8, line: { color: "#fff", width: 1 } },
    hovertemplate:
      "%{fullData.name}<br>" +
      time +
      ": %{customdata[0]}<br>" +
      concentration +
      ": %{customdata[1]}<extra></extra>",
  };
  const last = Math.max(...points.map(([hour]) => hour));
  const kind =
    fit?.compartments === 2
      ? zh
        ? "双室拟合"
        : "Two-compartment fit"
      : zh
        ? "单室拟合"
        : "One-compartment fit";
  const data = fit
    ? [
        trace,
        profile(fit, 0, last, kind, color, false),
        ...(end > last
          ? [profile(fit, last, end, zh ? "外推" : "Extrapolated", color, true)]
          : []),
      ]
    : [trace];
  return (
    <section className="pk-route-chart" aria-label={title}>
      <InteractivePlot
        title={title}
        data={data}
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
      {fit && (
        <p className="pk-fit-caption">
          {zh ? "采样点拟合误差因子" : "Fit error factor on samples"}{" "}
          {formatPkValue(fit.geometricError, language)}×
          {fit.bioavailability != null && (
            <>
              {" "}
              · {zh ? "拟合 F" : "Fitted F"}{" "}
              {formatPkValue(fit.bioavailability * 100, language)}%
            </>
          )}
        </p>
      )}
      {waitingForOralFit && (
        <p className="pk-fit-caption">
          {zh
            ? "当前采样不足以约束口服峰值。"
            : "The oral samples do not constrain a peak."}
        </p>
      )}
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

function profile(
  fit: PkFit,
  start: number,
  end: number,
  name: string,
  color: string,
  extrapolated: boolean,
): Data {
  const x = Array.from(
    { length: 161 },
    (_, index) => start + (end - start) * (index / 160) ** 2,
  );
  return {
    type: "scatter",
    mode: "lines",
    name,
    x,
    y: x.map(fit.concentration),
    line: {
      color,
      shape: "linear",
      width: 2.4,
      dash: extrapolated ? "dot" : "solid",
    },
    hovertemplate:
      "%{fullData.name}<br>%{x:.4g} h · %{y:.4g} ng/mL<extra></extra>",
  };
}
