const base = "https://models.anewlabs.tech/anewfold/api/infer/";
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function prediction({ name, sequence }) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 80 ||
    typeof sequence !== "string" ||
    !/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(sequence)
  )
    throw new Problem(400, "Invalid name or protein sequence");
  return {
    task_info: {
      name: name.trim(),
      model_name: "anewfold_v1",
      model_seeds: [42],
      N_sample: 1,
      sequences: [{ proteinChain: { sequence, count: 1 } }],
    },
  };
}
export function anewfold(key) {
  async function call(route, body) {
    const response = await fetch(base + route, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: "Bearer " + key,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok)
      throw new Problem(response.status, "AnewFold HTTP " + response.status);
    if (route.startsWith("detail/archive")) return response;
    const json = await response.json();
    if (json.data == null)
      throw new Problem(
        422,
        "AnewFold rejected the request. Check your key, quota and input.",
      );
    return json.data;
  }
  return {
    quota: () => call("quota"),
    submit: async (input) => {
      const { task_id } = await call("submit", prediction(input));
      if (!/^[a-zA-Z0-9_.-]{1,160}$/.test(String(task_id ?? "")))
        throw new Problem(502, "Missing task ID");
      return String(task_id);
    },
    status: async (id) => {
      const { status } = await call("detail/task?id=" + encodeURIComponent(id));
      if (typeof status !== "string" || !status)
        throw new Problem(502, "Missing task status");
      return status;
    },
    archive: (id) => call("detail/archive?id=" + encodeURIComponent(id)),
  };
}
