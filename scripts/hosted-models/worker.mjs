import { normalize } from "../../frontend/src/cloud/schema.mjs";
import { importStructure, verifyFiles } from "./imports.mjs";
import { anewfold, Problem } from "./anewfold.mjs";
import { vault } from "./vault.mjs";
import { structures } from "./archive.mjs";

const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function payload(request) {
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length")) > 1048576
  )
    throw new Problem(400, "Invalid input");
  const text = await request.text();
  if (text.length > 1048576) throw new Problem(413, "Input too large");
  return JSON.parse(text);
}
async function route(request, env) {
  const owner = request.headers.get("oai-authenticated-user-id");
  const url = new URL(request.url);
  const { method } = request;
  if (
    !owner ||
    (method !== "GET" && request.headers.get("origin") !== url.origin)
  )
    throw new Problem(403, "Sign in to X-DDE.");
  const account = await vault(env, owner);
  const { store, scope } = account;
  const path = url.pathname.slice("/api/models/anewfold/".length);
  if (path === "key" && method === "DELETE") {
    await account.remove();
    return json({ configured: false });
  }
  if (path === "key" && method === "PUT") {
    const { key } = await payload(request);
    if (typeof key !== "string" || !/^[!-~]{1,2048}$/.test(key))
      throw new Problem(400, "Invalid API key");
    await anewfold(key).quota();
    await account.save(key);
    return json({ configured: true });
  }
  const key = await account.read();
  const prefix = scope + "jobs/";
  if (path === "jobs" && method === "GET") {
    const jobs = [];
    let cursor;
    do {
      const page = await store.list({
        prefix,
        cursor,
        include: ["customMetadata"],
      });
      for (const item of page.objects)
        jobs.push(JSON.parse(item.customMetadata.job));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return json({
      configured: !!key,
      jobs: jobs.sort((a, b) => b.created - a.created),
    });
  }
  const api = anewfold(key);
  function authorized() {
    if (!key) throw new Problem(401, "Connect AnewFold first.");
    return api;
  }
  if (method === "POST" && ["parse", "ligand"].includes(path))
    return json(
      await importStructure(request, authorized(), account, path === "ligand"),
    );
  if (path === "quota" && method === "GET")
    return json(await authorized().quota());
  const save = (job, options = {}) =>
    store.put(prefix + job.id, "1", {
      customMetadata: { job: JSON.stringify(job) },
      ...options,
    });
  if (path === "jobs" && method === "POST") {
    authorized();
    let input;
    try {
      input = normalize(await payload(request));
    } catch (e) {
      throw new Problem(400, e.message);
    }
    await verifyFiles(account, input);
    const id = request.headers.get("idempotency-key");
    if (!uuid.test(id)) throw new Problem(400, "Missing submission ID");
    const job = {
      id,
      created: Date.now(),
      name: input.name,
      status: "Unconfirmed",
      length: input.sequences.reduce((sum, row) => {
        const e = Object.values(row)[0];
        return sum + (e.sequence?.length ?? 0) * e.count;
      }, 0),
      entities: input.sequences.length,
      model: input.model_name,
    };
    if (!(await save(job, { onlyIf: { etagDoesNotMatch: "*" } })))
      return json(
        JSON.parse((await store.head(prefix + id)).customMetadata.job),
      );
    try {
      job.remote = await api.submit(input);
    } catch (error) {
      if (error instanceof Problem && error.status < 500) {
        job.status = "Rejected";
        await save(job);
      }
      throw error;
    }
    job.status = "Submitted";
    await save(job);
    return json(job);
  }
  const [id, action, extra] = path.split("/");
  if (method !== "GET" || !uuid.test(id) || extra)
    throw new Problem(404, "Unknown operation");
  const record = await store.head(prefix + id);
  if (!record) throw new Problem(404, "Unknown task");
  const job = JSON.parse(record.customMetadata.job);
  if (!job.remote)
    throw new Problem(409, "Check AnewFold history before resubmitting.");
  if (action === "status") {
    if (!["Failed", "Finished"].includes(job.status)) {
      job.status = await authorized().status(job.remote);
      await save(job, { onlyIf: { etagMatches: record.etag } });
    }
    return json(job);
  }
  if (job.status !== "Finished") throw new Problem(409, "Task is not finished");
  if (action === "archive") {
    const zip = await authorized().archive(job.remote);
    return new Response(zip.body, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="anewfold-' + id + '.zip"',
        "Cache-Control": "private, no-store",
      },
    });
  }
  const root = scope + "preview/" + id + "/";
  if (action === "preview") {
    const manifest = await store.get(root + "index");
    if (manifest) return json(await manifest.json());
    const files = await structures(await authorized().archive(job.remote));
    if (!files.length || files.length > 100)
      throw new Problem(422, "Download the ZIP to inspect the results.");
    const names = [];
    for (const { name, data, format } of files) {
      await store.put(root + names.length, data, {
        customMetadata: { format },
      });
      names.push(name);
    }
    await store.put(root + "index", JSON.stringify(names));
    return json(names);
  }
  if (
    action === "structure" &&
    /^\d{1,2}$/.test(url.searchParams.get("index"))
  ) {
    const file = await store.get(root + url.searchParams.get("index"));
    if (file)
      return new Response(file.body, {
        headers: {
          "X-Structure-Format": file.customMetadata.format,
          "Content-Type": "text/plain",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
  }
  throw new Problem(404, "Unknown structure");
}
export async function models(request, env) {
  try {
    return await route(request, env);
  } catch (error) {
    return error instanceof Problem
      ? json({ error: error.message }, error.status)
      : json(
          {
            error:
              "Service unavailable. Check task history before resubmitting.",
          },
          502,
        );
  }
}
