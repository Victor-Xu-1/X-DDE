import type { Language } from "../types";
import { formatPkValue, pkRoutes } from "./endpoints";
import type { ProtacPkRow } from "./types";

export function ProtacPkOverview({
  row,
  language,
}: {
  row: ProtacPkRow;
  language: Language;
}) {
  const zh = language === "zh";
  const bioavailability = row.observations?.po_f_pct;
  return (
    <div className="pk-overview">
      <section
        className="pk-bioavailability"
        aria-label={zh ? "口服生物利用度" : "Oral bioavailability"}
      >
        <h3>
          {zh ? "口服生物利用度" : "Oral bioavailability"} <span>F%</span>
        </h3>
        {bioavailability == null ? (
          <p className="pk-f-unavailable">
            {zh ? "暂无实测值" : "No measured value"}
          </p>
        ) : (
          <p className="pk-f-value">
            <strong title={String(bioavailability)}>
              {formatPkValue(bioavailability, language)}%
            </strong>
            <span>{zh ? "导入实测" : "Imported measurement"}</span>
          </p>
        )}
      </section>
      {pkRoutes.map(({ id, dose }) => {
        const samples = row.curves?.[id]?.length ?? 0;
        const regimen = dose + " mg/kg";
        return (
          <section
            key={id}
            className="pk-dose"
            data-route={id}
            aria-label={id + " " + regimen}
          >
            <h3>
              {id}{" "}
              <span>
                {id === "IV"
                  ? zh
                    ? "静脉"
                    : "Intravenous"
                  : zh
                    ? "口服"
                    : "Oral"}
              </span>
            </h3>
            <strong>{regimen}</strong>
            <small>
              {samples > 0
                ? zh
                  ? `${samples} 个实测时间点`
                  : `${samples} measured ${samples === 1 ? "time point" : "time points"}`
                : zh
                  ? "暂无实测浓度"
                  : "No measured concentrations"}
            </small>
          </section>
        );
      })}
    </div>
  );
}
