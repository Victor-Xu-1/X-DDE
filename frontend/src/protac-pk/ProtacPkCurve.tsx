import type { Language } from "../types";
import { SimulationPlot } from "../simulations/SimulationPlot";
import type { ProtacPkRow } from "./types";

export function ProtacPkCurve({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const routes = [
    ["IV", "IV · 1 mg/kg", "#2c63ba"],
    ["PO", "PO · 10 mg/kg", "#a64b81"],
  ] as const;
  const series = routes.flatMap(([route, label, color]) => {
    const points = row.curves?.[route];
    return points?.length
      ? [{ label, color, points: points.map(([x, y]) => ({ x, y })) }]
      : [];
  });
  if (!series.length) {
    return (
      <section className="protac-pk-curve-empty">
        <h3>{zh ? "暂无药时曲线" : "No concentration–time data"}</h3>
        <p>
          {zh
            ? "导入含小鼠血浆实测浓度、给药途径、剂量和时间的 CSV 后，可在这里比较 IV 与 PO 曲线。当前模型未发布曲线权重。"
            : "Import a CSV with route, dose, time and measured mouse plasma concentration to compare IV and PO curves. The current model has no released curve weights."}
        </p>
      </section>
    );
  }
  return (
    <SimulationPlot
      title={zh ? "实测浓度–时间曲线" : "Measured concentration–time curves"}
      xLabel={zh ? "时间 (h)" : "Time (h)"}
      yLabel={zh ? "血药浓度 (ng/mL)" : "Plasma concentration (ng/mL)"}
      series={series}
      language={language}
    />
  );
}
