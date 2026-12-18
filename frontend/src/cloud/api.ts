export const base = "/api/models/anewfold/";
export type Job = {
  id: string;
  name: string;
  length: number;
  entities?: number;
  model?: string;
  created: number;
  status: string;
  remote?: string;
};
export type History = { jobs: Job[]; configured: boolean };
export async function call<T>(
  path: string,
  method = "GET",
  body?: unknown,
  id?: string,
): Promise<T> {
  const res = await fetch(base + path, {
    method,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(id ? { "Idempotency-Key": id } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw new Error("Model service unavailable (HTTP " + res.status + ").");
  const value = await res.json();
  if (!res.ok) throw new Error(value.error || "HTTP " + res.status);
  return value;
}
