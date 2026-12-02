import type { Language } from "../types";
import type { ProtacPkRow } from "./types";

export function formatPkValue(value: number, language: Language) {
  return value.toLocaleString(language === "zh" ? "zh-CN" : "en", {
    maximumSignificantDigits: 4,
  });
}

export const pkRoutes = [
  {
    id: "IV",
    dose: 1,
    color: "#235bb4",
    symbol: "circle",
  },
  {
    id: "PO",
    dose: 10,
    color: "#a53b79",
    symbol: "diamond",
  },
] as const;

export type PkRoute = (typeof pkRoutes)[number];

export const groups = [
  ["microsomes", "肝微粒体稳定性", "Microsomal stability"],
  ["iv", "静脉 · 1 mg/kg", "IV · 1 mg/kg"],
  ["po", "口服 · 10 mg/kg", "PO · 10 mg/kg"],
] as const;

export const endpoints = [
  [
    "hlm_60min_pct_remaining",
    "HLM 60 min",
    "HLM 60 min",
    "% remaining",
    "microsomes",
  ],
  [
    "mlm_60min_pct_remaining",
    "MLM 60 min",
    "MLM 60 min",
    "% remaining",
    "microsomes",
  ],
  ["iv_auc_ng_h_ml", "IV AUC", "IV AUC", "ng·h/mL", "iv"],
  ["iv_t_half_h", "IV 半衰期", "IV half-life", "h", "iv"],
  [
    "iv_vss_l_kg",
    "IV 稳态分布容积",
    "IV steady-state volume",
    "L/kg",
    "iv",
    "Vss_1",
    0.001,
  ],
  ["iv_cl_l_h_kg", "IV 清除率", "IV clearance", "L/h/kg", "iv", "CL_1", 0.06],
  ["po_auc_ng_h_ml", "PO AUC", "PO AUC", "ng·h/mL", "po"],
  [
    "po_t_half_h",
    "PO 终末半衰期",
    "PO terminal half-life",
    "h",
    "po",
    "t0.5_10",
    1,
  ],
  ["po_cmax_ng_ml", "PO Cmax", "PO Cmax", "ng/mL", "po"],
  ["po_f_pct", "PO 生物利用度 F", "PO bioavailability F", "%", "po"],
] as const;

export const csvColumns = [
  "compound_id",
  "smiles",
  ...endpoints.map(([key]) => key),
  "species",
  "matrix",
  "route",
  "dose_mg_kg",
  "time_h",
  "concentration_ng_ml",
] as const;

export function pkTimeWindow(
  row: ProtacPkRow,
  route: PkRoute["id"],
  fitted?: number,
) {
  const key = route === "IV" ? "iv_t_half_h" : "po_t_half_h";
  const endpoint = endpoints.find(([id]) => id === key);
  const model = endpoint?.[5];
  const estimate = model ? row.predictions[model + "_reference_value"] : null;
  const halfLife = [estimate, row.observations?.[key], fitted].find(
    (value): value is number =>
      typeof value === "number" && value > 0 && Number.isFinite(value * 5),
  );
  const measuredHours = row.curves?.[route]?.map(([hour]) => hour) ?? [];
  return Math.ceil(Math.max(24, (halfLife ?? 0) * 5, ...measuredHours));
}
