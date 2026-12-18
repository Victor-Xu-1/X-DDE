// The same contract is used for JSON import, browser review and Worker admission.
const alphabets = {
  proteinChain: /^[ACDEFGHIKLMNPQRSTVWYX]+$/,
  dnaSequence: /^[ACGTN]+$/,
  rnaSequence: /^[ACGUN]+$/,
};
const ccd = /^[A-Z0-9]+(?:_[A-Z0-9]+)*$/;
const atom = /^[A-Za-z0-9][A-Za-z0-9'*]{0,3}$/;
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function fields(obj, allowed) {
  check(
    obj && typeof obj === "object" && !Array.isArray(obj),
    "Expected object",
  );
  const extra = Object.keys(obj).find((k) => !allowed.split(" ").includes(k));
  check(!extra, "Unsupported field: " + extra);
}
function range(value, limit, label) {
  check(
    Number.isInteger(value) && value >= 1 && value <= limit,
    label + " (1–" + limit + ")",
  );
  return value;
}
function distance(value, label) {
  check(Number.isFinite(value) && value >= 0, label + " ≥ 0 Å");
  return value;
}
function code(value) {
  check(typeof value === "string", "CCD code");
  return value.trim().toUpperCase().replace(/^CCD_/, "");
}
function entity(row, index) {
  fields(row, "proteinChain dnaSequence rnaSequence ion ligand");
  const label = "Entity " + (index + 1);
  check(Object.keys(row).length === 1, label);
  const [[kind, data]] = Object.entries(row);
  const polymer = Object.hasOwn(alphabets, kind);
  fields(data, polymer ? "sequence count modifications" : kind + " count");
  const count = range(data.count ?? 1, 99, label + " copies");
  if (polymer) {
    check(typeof data.sequence === "string", label + " sequence");
    const sequence = data.sequence.replace(/\s/g, "").toUpperCase();
    check(alphabets[kind].test(sequence), label + " · " + kind);
    const protein = kind === "proteinChain";
    const loc = protein ? "ptmPosition" : "basePosition",
      type = protein ? "ptmType" : "modificationType";
    const modifications = (data.modifications ?? []).map((m) => {
      fields(m, loc + " " + type);
      const id = code(m[type]);
      check(/^[A-Z0-9]+$/.test(id), label + " · CCD");
      return {
        [loc]: range(m[loc], sequence.length, label + " modification"),
        [type]: "CCD_" + id,
      };
    });
    return {
      [kind]: {
        sequence,
        count,
        ...(modifications.length ? { modifications } : {}),
      },
    };
  }
  if (kind === "ion") {
    const ion = code(data.ion);
    check(/^[A-Z0-9]{1,5}$/.test(ion), label + " · ion CCD");
    return { ion: { ion, count } };
  }
  check(typeof data.ligand === "string", label + " ligand");
  let ligand = data.ligand.trim();
  if (ligand.startsWith("CCD_")) {
    const id = code(ligand);
    check(ccd.test(id), label + " · CCD");
    ligand = "CCD_" + id;
  } else if (ligand.startsWith("FILE_")) {
    check(/^FILE_.+\.(sdf|mol2?|pdb)$/i.test(ligand), label + " · 3D file");
  } else {
    check(
      /^[A-Za-z0-9@+\-[\]()=#$:./\\%*]+$/.test(ligand) &&
        /[A-Za-z*]/.test(ligand),
      label + " · SMILES",
    );
    let depth = 0;
    const rings = new Set();
    for (const token of ligand
      .replace(/\[[^\]]+\]/g, "C")
      .match(/%\d\d|[0-9()]/g) ?? []) {
      if (token === "(") depth++;
      else if (token === ")") depth--;
      else if (rings.has(token)) rings.delete(token);
      else rings.add(token);
      check(depth >= 0, label + " · SMILES ()");
    }
    check(
      !depth &&
        !rings.size &&
        !/[\[\]]/.test(ligand.replace(/\[[^\]]+\]/g, "")),
      label + " · SMILES ring / brackets",
    );
  }
  return { ligand: { ligand, count } };
}
function references(sequences, bonds, constraint) {
  function ref(r, suffix = "", binder = false) {
    const id = range(r["entity" + suffix], sequences.length, "Entity");
    const entry = sequences[id - 1],
      data = Object.values(entry)[0];
    range(r["copy" + suffix] ?? 1, data.count, "Copy");
    if (binder) {
      check(
        entry.proteinChain || entry.ligand,
        "Pocket binder · protein / ligand",
      );
      return;
    }
    const size =
      data.sequence?.length ??
      (data.ligand?.startsWith("CCD_") ? data.ligand.split("_").length - 1 : 1);
    range(r["position" + suffix], size, "Entity " + id + " · position");
  }
  function pair(r, bond) {
    fields(
      r,
      "entity1 copy1 position1 entity2 copy2 position2 " +
        (bond ? "atom1 atom2" : "min_distance max_distance"),
    );
    const out = { copy1: 1, copy2: 1, ...r };
    for (const n of [1, 2]) {
      ref(out, n);
      if (bond)
        check(
          typeof out["atom" + n] === "string" && atom.test(out["atom" + n]),
          "Atom " + n + " · CA, SG, C1 …",
        );
    }
    if (!bond)
      check(
        distance(out.min_distance, "Min") <= distance(out.max_distance, "Max"),
        "Min ≤ Max",
      );
    return out;
  }
  fields(constraint, "contact pocket");
  const contact = (constraint.contact ?? []).map((r) => pair(r, false));
  const p = constraint.pocket;
  let pocket;
  if (p) {
    fields(p, "binder_chain contact_residues max_distance");
    fields(p.binder_chain, "entity copy");
    const binder_chain = { copy: 1, ...p.binder_chain };
    ref(binder_chain, "", true);
    check(p.contact_residues?.length, "Pocket contact residues");
    const contact_residues = p.contact_residues.map((r) => {
      fields(r, "entity copy position");
      const a = { copy: 1, ...r };
      ref(a);
      return a;
    });
    pocket = {
      binder_chain,
      contact_residues,
      max_distance: distance(p.max_distance, "Pocket distance"),
    };
  }
  return {
    covalent_bonds: bonds.map((r) => pair(r, true)),
    constraint: {
      ...(contact.length ? { contact } : {}),
      ...(pocket ? { pocket } : {}),
    },
  };
}
export function normalize(input) {
  const s = Array.isArray(input) && input.length === 1 ? input[0] : input;
  const v = s?.task_info ?? s?.input?.task_info ?? s;
  fields(
    v,
    "name model_name use_msa use_template sequences covalent_bonds constraint N_sample N_cycle N_step model_seeds modelSeeds _anewfold_input_provenance",
  );
  const {
    name,
    model_name = "anewfold_v1",
    use_msa = true,
    use_template = use_msa,
  } = v;
  check(
    typeof name === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(name),
    "Task name · A–Z a–z 0–9 _ . - (1–64)",
  );
  check(
    ["anewfold_v1", "anewfold_v1_constraint"].includes(model_name),
    "Model",
  );
  check(
    typeof use_msa === "boolean" &&
      typeof use_template === "boolean" &&
      (use_msa || !use_template),
    "Templates require MSA",
  );
  check(Array.isArray(v.sequences) && v.sequences.length, "Add an entity");
  const sequences = v.sequences.map(entity);
  const size = sequences.reduce((sum, row) => {
    const e = Object.values(row)[0];
    return sum + (e.sequence?.length ?? 0) * e.count;
  }, 0);
  check(size <= 2048, "Polymer residues ≤ 2048");
  check(
    !v.modelSeeds ||
      !v.model_seeds ||
      JSON.stringify(v.modelSeeds) === JSON.stringify(v.model_seeds),
    "Conflicting seeds",
  );
  const model_seeds = v.model_seeds ?? v.modelSeeds ?? [42];
  check(
    Array.isArray(model_seeds) &&
      model_seeds.length >= 1 &&
      model_seeds.length <= 5 &&
      new Set(model_seeds).size === model_seeds.length,
    "1–5 unique seeds",
  );
  model_seeds.forEach((x) => range(x, 100000, "Seed"));
  return {
    name,
    model_name,
    use_msa,
    use_template,
    sequences,
    ...references(sequences, v.covalent_bonds ?? [], v.constraint ?? {}),
    N_sample: range(v.N_sample ?? 5, 10, "Samples"),
    N_cycle: range(v.N_cycle ?? 10, 50, "Recycles"),
    N_step: range(v.N_step ?? 200, 1000, "Steps"),
    model_seeds,
  };
}
