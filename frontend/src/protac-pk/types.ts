import type { AdmetTask } from "../admet/types";

export type ProtacPkTask = Omit<
  AdmetTask,
  "operation" | "focus" | "options"
> & {
  operation: "protac_pk_predict";
};

export interface ProtacPkRow {
  record: number;
  name: string;
  smiles: string | null;
  status: "predicted" | "failed";
  reason: string | null;
  predictions: Record<string, number | null>;
}

export interface ProtacPkResult {
  rows: ProtacPkRow[];
}
