import type { AdmetTask } from "../admet/types";

export type ProtacPkTask = Omit<
  AdmetTask,
  "operation" | "focus" | "options"
> & {
  operation: "protac_pk_predict";
  smiles?: string;
  table?: { asset_id: string; sha256: string };
};

export interface ProtacPkRow {
  record: number;
  name: string;
  smiles: string | null;
  status: "predicted" | "failed";
  reason: string | null;
  predictions: Record<string, number | null>;
  observations?: Record<string, number>;
  curves?: Partial<Record<"IV" | "PO", [number, number][]>>;
}

export interface ProtacPkResult {
  rows: ProtacPkRow[];
}
