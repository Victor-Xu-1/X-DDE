import { normalize } from "./schema.mjs";
export type Kind =
  | "proteinChain"
  | "dnaSequence"
  | "rnaSequence"
  | "smiles"
  | "ccd"
  | "file"
  | "ion";
export type Molecule = {
  kind: Kind;
  value: string;
  count: number;
  mods: { position: number; code: string }[];
};
export type Ref = { entity: number; copy: number; position: number };
export type Pair = {
  entity1: number;
  copy1: number;
  position1: number;
  entity2: number;
  copy2: number;
  position2: number;
  atom1?: string;
  atom2?: string;
  min_distance?: number;
  max_distance?: number;
};
export type Pocket = {
  binder_chain: Omit<Ref, "position">;
  contact_residues: Ref[];
  max_distance: number;
};
export type Links = {
  covalent_bonds: Pair[];
  constraint: { contact?: Pair[]; pocket?: Pocket };
};
export type Setup = {
  model_name: string;
  use_msa: boolean;
  use_template: boolean;
  N_sample: number;
  N_cycle: number;
  N_step: number;
};
type Mod = {
  ptmType?: string;
  ptmPosition?: number;
  modificationType?: string;
  basePosition?: number;
};
type Data = {
  count: number;
  sequence?: string;
  modifications?: Mod[];
  ligand?: string;
  ion?: string;
};
export type Task = Links &
  Setup & {
    name: string;
    sequences: Record<string, Data>[];
    model_seeds: number[];
  };
export type Draft = Links &
  Setup & { name: string; items: Molecule[]; seeds: string };
export const kinds: Kind[] = [
  "proteinChain",
  "dnaSequence",
  "rnaSequence",
  "smiles",
  "ccd",
  "file",
  "ion",
];
export const molecule = (kind: Kind): Molecule => ({
  kind,
  value: "",
  count: 1,
  mods: [],
});
export function fresh(): Draft {
  return {
    name: "",
    items: [molecule("proteinChain")],
    model_name: "anewfold_v1",
    use_msa: true,
    use_template: true,
    N_sample: 5,
    N_cycle: 10,
    N_step: 200,
    seeds: "42",
    constraint: {},
    covalent_bonds: [],
  };
}
export function serialize({ items, seeds, ...rest }: Draft): Task {
  const sequences = items.map(({ kind, value, count, mods }) => {
    if (kind === "ion")
      return { ion: { ion: value, count } } as Record<string, Data>;
    if (["smiles", "ccd", "file"].includes(kind))
      return {
        ligand: {
          ligand:
            (kind === "ccd" ? "CCD_" : kind === "file" ? "FILE_" : "") + value,
          count,
        },
      } as Record<string, Data>;
    const modifications = mods.map(({ position, code }) =>
      kind === "proteinChain"
        ? { ptmPosition: position, ptmType: code }
        : { basePosition: position, modificationType: code },
    );
    return { [kind]: { sequence: value, count, modifications } };
  });
  return normalize({
    ...rest,
    sequences,
    model_seeds: seeds
      .trim()
      .split(/[\s,，]+/)
      .map(Number),
  });
}
export function imported(data: unknown): Draft {
  const raw = Array.isArray(data) && data.length === 1 ? data[0] : data;
  const obj = raw?.task_info ?? raw?.input?.task_info ?? raw;
  const { sequences, model_seeds, ...rest } = normalize({
    ...obj,
    name: obj?.name || "imported",
  });
  const items = sequences.map((row) => {
    const [[key, e]] = Object.entries(row);
    const kind =
      key === "ligand"
        ? e.ligand?.startsWith("CCD_")
          ? "ccd"
          : e.ligand?.startsWith("FILE_")
            ? "file"
            : "smiles"
        : (key as Kind);
    return {
      kind,
      value: e.sequence ?? e.ion ?? e.ligand!.replace(/^(CCD_|FILE_)/, ""),
      count: e.count,
      mods: (e.modifications ?? []).map((m) => ({
        position: (m.ptmPosition ?? m.basePosition)!,
        code: (m.ptmType ?? m.modificationType)!.slice(4),
      })),
    } as Molecule;
  });
  return { ...rest, items, seeds: model_seeds.join(", ") };
}
export function fasta(text: string): Molecule[] {
  const blocks = text.trim().split(/^>/m).filter(Boolean);
  if (!blocks.length) throw Error("Empty FASTA");
  return blocks.map((block) => {
    const lines = block.split(/\r?\n/),
      header = text.trim().startsWith(">") ? lines.shift()! : "";
    const value = lines.join("").replace(/\s/g, "").toUpperCase();
    if (!value) throw Error("Empty FASTA record");
    const kind = /\bdna\b/i.test(header)
      ? "dnaSequence"
      : /\brna\b/i.test(header)
        ? "rnaSequence"
        : "proteinChain";
    return { ...molecule(kind), value };
  });
}
