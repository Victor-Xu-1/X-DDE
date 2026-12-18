const base = "https://models.anewlabs.tech/anewfold/api/infer/";
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function anewfold(key) {
  async function call(route, body, method = body ? "POST" : "GET") {
    const response = await fetch(base + route, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: "Bearer " + key,
        ...(body &&
          !(body instanceof FormData) && {
            "Content-Type": "application/json",
          }),
      },
      body: body instanceof FormData ? body : body && JSON.stringify(body),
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
    parse: (form) => call("parse/pdb", form),
    upload: (form) => call("upload/ligand", form, "PUT"),
    quota: () => call("quota"),
    submit: async (input) => {
      const result = await call("submit", { task_info: input });
      const task_id =
        result.task_id ??
        result.id ??
        (typeof result === "object" ? null : result);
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
