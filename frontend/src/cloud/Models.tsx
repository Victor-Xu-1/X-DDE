import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Language } from "../types";
import { call, type Job, type History } from "./api";
import { Results } from "./Results";
import "./models.css";

export default function Models({
  language,
  close,
}: {
  language: Language;
  close: () => void;
}) {
  const zh = language === "zh",
    t = (cn: string, en: string) => (zh ? cn : en);
  const dialog = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<History>({
    configured: false,
    jobs: [],
  });
  const [active, select] = useState(""),
    [key, setKey] = useState(""),
    [quota, setQuota] = useState("");
  const [name, setName] = useState(""),
    [sequence, setSequence] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const job = history.jobs.find((j) => j.id === active);
  const cleaned = sequence.replace(/\s/g, "").toUpperCase();
  const ready =
    history.configured &&
    !!name.trim() &&
    /^[ACDEFGHIKLMNPQRSTVWY]+$/.test(cleaned);
  async function reload() {
    setHistory(await call<History>("jobs"));
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    void run(reload);
    return () => d.close();
  }, []);
  useEffect(() => {
    if (
      !history.configured ||
      !job?.remote ||
      ["Failed", "Finished"].includes(job.status)
    )
      return;
    let live = true;
    async function check() {
      try {
        const updated = await call<Job>(active + "/status");
        if (live) {
          setHistory((prev) => ({
            ...prev,
            jobs: prev.jobs.map((j) => (j.id === active ? updated : j)),
          }));
          setError("");
        }
      } catch (e) {
        if (live) setError(String(e));
      }
    }
    void check();
    const timer = setInterval(check, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [
    active,
    history.configured,
    job?.remote,
    job?.status === "Finished" || job?.status === "Failed",
  ]);
  return createPortal(
    <dialog ref={dialog} className="model-api" onCancel={close}>
      <header>
        <h2>{t("模型 API", "Model APIs")}</h2>
        <button type="button" onClick={close}>
          {t("返回工作台", "Back to workspace")} ×
        </button>
      </header>
      {error && <p role="alert">{error}</p>}
      <div className="model-grid">
        <div>
          <h3>AnewFold v1</h3>
          <details open={!history.configured}>
            <summary>
              {history.configured
                ? t("已连接 · 管理密钥", "Connected · Manage key")
                : t("连接 API Key", "Connect API key")}
            </summary>
            <p>
              <a
                target="_blank"
                rel="noreferrer"
                href="https://models.anewlabs.tech/anewfold/account/api-keys"
              >
                {t("获取密钥", "Get an API key")} ↗
              </a>
            </p>
            <input
              type="password"
              autoComplete="off"
              aria-label="AnewFold API key"
              placeholder="API key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
            <button
              disabled={busy || !key.trim()}
              onClick={() =>
                run(async () => {
                  await call("key", "PUT", { key: key.trim() });
                  setKey("");
                  setQuota("");
                  await reload();
                })
              }
            >
              {t("验证并加密保存", "Verify and encrypt")}
            </button>
            {history.configured && (
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await call("key", "DELETE");
                    setQuota("");
                    await reload();
                  })
                }
              >
                {t("移除密钥", "Remove key")}
              </button>
            )}
          </details>
          {history.configured && (
            <button
              disabled={busy}
              onClick={() =>
                run(async () =>
                  setQuota(JSON.stringify(await call("quota"), null, 2)),
                )
              }
            >
              {t("查询额度", "Check quota")}
            </button>
          )}
          {quota && <pre>{quota}</pre>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!ready || busy) return;
              void run(async () => {
                try {
                  const created = await call<Job>(
                    "jobs",
                    "POST",
                    { name: name.trim(), sequence: cleaned },
                    crypto.randomUUID(),
                  );
                  select(created.id);
                  setSequence("");
                  setName("");
                } finally {
                  await reload();
                }
              });
            }}
          >
            <label>
              {t("任务名称", "Task name")}
              <input
                maxLength={80}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              {t("单链蛋白序列", "Single protein sequence")} · {cleaned.length}{" "}
              aa
              <textarea
                rows={5}
                spellCheck={false}
                placeholder="MKTAYIAKQRQISFVKSHFSRQ"
                value={sequence}
                onChange={(e) => setSequence(e.target.value)}
              />
            </label>
            {cleaned && !/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(cleaned) && (
              <p>
                {t(
                  "仅输入标准氨基酸单字母序列，去掉 FASTA 标题。",
                  "Use standard amino acids without FASTA headers.",
                )}
              </p>
            )}
            <p>
              {t(
                "提交将把名称和序列发送给 AnewFold，并消耗账户额度。结构预览会保存在私有站点。",
                "Submission sends the name and sequence to AnewFold and consumes quota. Previews are stored on this private site.",
              )}
            </p>
            <button className="model-submit" disabled={busy || !ready}>
              {t("提交预测", "Submit prediction")}
            </button>
          </form>
        </div>
        <section>
          <h3>
            {t("任务记录", "Task history")}{" "}
            <button disabled={busy} onClick={() => run(reload)}>
              {t("刷新", "Refresh")}
            </button>
          </h3>
          {!history.jobs.length && (
            <p>
              {t(
                "暂无任务。提交后可在这里追踪状态、查看结构并下载结果。",
                "No tasks yet. Track progress, inspect structures and download results here.",
              )}
            </p>
          )}
          <div className="model-history">
            {history.jobs.map((j) => (
              <button
                key={j.id}
                aria-pressed={active === j.id}
                onClick={() => select(j.id)}
              >
                <strong>{j.name}</strong>
                <small>
                  {new Date(j.created).toLocaleString()} · {j.length} aa
                </small>
                <span>{j.status}</span>
              </button>
            ))}
          </div>
          {job && (
            <>
              <h3>
                {job.name} · {job.status}
              </h3>
              {job.remote && <p>ID · {job.remote}</p>}
              {job.status === "Unconfirmed" && (
                <p>
                  {t(
                    "请先在 AnewFold 核对任务，避免重复扣费。",
                    "Check AnewFold history before resubmitting.",
                  )}
                </p>
              )}
              {job.remote &&
                !["Finished", "Failed"].includes(job.status) &&
                history.configured && (
                  <p>
                    {t(
                      "每 20 秒查询当前任务。关闭窗口后远端继续运行。",
                      "Polling this task every 20 seconds. Closing this window leaves it running.",
                    )}
                  </p>
                )}
              {job.status === "Finished" && (
                <Results key={job.id} job={job} language={language} />
              )}
            </>
          )}
        </section>
      </div>
    </dialog>,
    document.body,
  );
}
