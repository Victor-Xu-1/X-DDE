import type { Links, Pair, Pocket } from "./draft";
const ref = () => ({ entity: 1, copy: 1, position: 1 });
const pair = (bond: boolean): Pair => ({
  entity1: 1,
  copy1: 1,
  position1: 1,
  entity2: 2,
  copy2: 1,
  position2: 1,
  ...(bond ? { atom1: "", atom2: "" } : { min_distance: 0, max_distance: 8 }),
});
const titles: Record<string, [string, string]> = {
  entity: ["分子", "Entity"],
  copy: ["拷贝", "Copy"],
  position: ["位点", "Position"],
  atom: ["原子", "Atom"],
  min_distance: ["最小 Å", "Min Å"],
  max_distance: ["最大 Å", "Max Å"],
};
function Fields<T extends object>({
  data,
  save,
  zh,
}: {
  data: T;
  save: (v: T) => void;
  zh: boolean;
}) {
  return (
    <div className="af-row">
      {Object.entries(data).map(([key, v]) => {
        const num = typeof v === "number",
          dist = key.endsWith("distance");
        return (
          <label key={key}>
            {titles[key.replace(/\d$/, "")][zh ? 0 : 1]} {key.match(/\d$/)?.[0]}
            <input
              type={num ? "number" : "text"}
              min={num ? (dist ? 0 : 1) : undefined}
              step={dist ? "any" : undefined}
              required
              value={v}
              onChange={(e) =>
                save({
                  ...data,
                  [key]: num ? Number(e.target.value) : e.target.value,
                })
              }
            />
          </label>
        );
      })}
    </div>
  );
}
export function Connections({
  zh,
  links,
  save,
}: {
  zh: boolean;
  links: Links;
  save: (links: Partial<Links>) => void;
}) {
  const { covalent_bonds: bonds, constraint } = links,
    { contact = [], pocket: p } = constraint;
  const pocket = (v?: Pocket) =>
    save({ constraint: { ...constraint, pocket: v } });
  const t = (a: string, b: string) => (zh ? a : b);
  return (
    <details>
      <summary>
        {t("共价键与结构约束", "Covalent bonds and constraints")} ·{" "}
        {bonds.length + contact.length + Number(!!p)}
      </summary>
      <p>
        {t(
          "分子、拷贝和位点编号从 1 开始。距离单位为 Å。只有实际共价连接才添加键。",
          "Entity, copy and position start at 1. Use Å. Add bonds only for covalent links.",
        )}
      </p>
      {[true, false].map((bond) => {
        const rows = bond ? bonds : contact,
          update = (v: Pair[]) =>
            bond
              ? save({ covalent_bonds: v })
              : save({ constraint: { ...constraint, contact: v } });
        return (
          <section key={String(bond)}>
            {rows.map((r, i) => (
              <fieldset key={i}>
                <legend>
                  {bond ? t("共价键", "Bond") : t("接触", "Contact")} {i + 1}
                </legend>
                <Fields
                  zh={zh}
                  data={r}
                  save={(next) =>
                    update(rows.map((v, n) => (n === i ? next : v)))
                  }
                />
                <button
                  type="button"
                  onClick={() => update(rows.filter((_, n) => i !== n))}
                >
                  {t("移除", "Remove")}
                </button>
              </fieldset>
            ))}
            <button type="button" onClick={() => update([...rows, pair(bond)])}>
              +{" "}
              {bond
                ? t("共价键", "Covalent bond")
                : t("接触约束", "Contact restraint")}
            </button>
          </section>
        );
      })}
      <label>
        <input
          type="checkbox"
          checked={!!p}
          onChange={(e) =>
            pocket(
              e.target.checked
                ? {
                    binder_chain: { entity: 1, copy: 1 },
                    contact_residues: [ref()],
                    max_distance: 8,
                  }
                : undefined,
            )
          }
        />
        {t("口袋约束", "Pocket restraint")}
      </label>
      {p && (
        <fieldset>
          <legend>{t("结合分子", "Binder")}</legend>
          <Fields
            zh={zh}
            data={{ ...p.binder_chain, max_distance: p.max_distance }}
            save={({ max_distance, ...binder_chain }) =>
              pocket({ ...p, max_distance, binder_chain })
            }
          />
          {p.contact_residues.map((r, i) => (
            <div key={i}>
              <strong>
                {t("接触残基", "Contact residue")} {i + 1}
              </strong>
              <Fields
                zh={zh}
                data={r}
                save={(next) =>
                  pocket({
                    ...p,
                    contact_residues: p.contact_residues.map((v, n) =>
                      i === n ? next : v,
                    ),
                  })
                }
              />
              <button
                type="button"
                disabled={p.contact_residues.length === 1}
                onClick={() =>
                  pocket({
                    ...p,
                    contact_residues: p.contact_residues.filter(
                      (_, n) => n !== i,
                    ),
                  })
                }
              >
                {t("移除", "Remove")}
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              pocket({ ...p, contact_residues: [...p.contact_residues, ref()] })
            }
          >
            + {t("接触残基", "Contact residue")}
          </button>
        </fieldset>
      )}
    </details>
  );
}
