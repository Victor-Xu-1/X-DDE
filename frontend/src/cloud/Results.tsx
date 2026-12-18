import { useEffect, useState } from "react";
import { StructureViewer } from "../viewer/StructureViewer";
import type { Language } from "../types";
import { base, call, type Job } from "./api";

export function Results({ job, language }: { job: Job; language: Language }) {
  const zh = language === "zh";
  const [names, setNames] = useState<string[]>([]),
    [index, setIndex] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    call<string[]>(job.id + "/preview")
      .then((list) => {
        if (live) setNames(list);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [job.id]);
  return (
    <section className="model-results">
      <a href={base + job.id + "/archive"} download>
        {zh ? "下载原始 ZIP" : "Download original ZIP"}
      </a>
      {error ? (
        <p role="alert">{error}</p>
      ) : names.length ? (
        <>
          <select
            aria-label={zh ? "结构文件" : "Structure"}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {names.map((n, i) => (
              <option key={i} value={i}>
                {n}
              </option>
            ))}
          </select>
          <StructureViewer
            key={index}
            sourceSnapshot
            language={language}
            urls={[base + job.id + "/structure?index=" + index]}
          />
        </>
      ) : (
        <p>{zh ? "正在读取结构…" : "Loading structures…"}</p>
      )}
    </section>
  );
}
