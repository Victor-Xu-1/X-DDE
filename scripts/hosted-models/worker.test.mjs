import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { models } from "./worker.mjs";

test("private submission, recovery, preview and key removal", async (t) => {
  const objects = new Map();
  const env = {
    X_DDE_MODEL_VAULT: crypto.randomUUID(),
    RELAY_FILES: {
      async put(k, v, opts = {}) {
        if (opts.onlyIf?.etagDoesNotMatch && objects.has(k)) return null;
        const entry = {
          key: k,
          etag: "etag",
          body: v,
          customMetadata: opts.customMetadata,
          arrayBuffer: async () => v.buffer,
          json: async () => JSON.parse(v),
        };
        objects.set(k, entry);
        return entry;
      },
      get: (k) => objects.get(k),
      head: (k) => objects.get(k),
      delete: (k) => objects.delete(k),
      list: ({ prefix }) => ({
        objects: [...objects.values()].filter((o) => o.key.startsWith(prefix)),
      }),
    },
  };
  const secret = crypto.randomUUID(),
    id = crypto.randomUUID();
  let submitted = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer " + secret);
    assert.equal(init.redirect, "error");
    if (url.endsWith("quota")) return Response.json({ data: { remaining: 2 } });
    if (url.endsWith("submit")) {
      submitted++;
      assert.equal(
        JSON.parse(init.body).task_info.sequences[0].proteinChain.sequence,
        "ACD",
      );
      return Response.json({ data: { task_id: "task-1" } });
    }
    if (url.endsWith("task?id=task-1"))
      return Response.json({ data: { status: "Finished" } });
    assert.ok(url.endsWith("archive?id=task-1"));
    return new Response(
      zipSync({
        "folder/a.cif": strToU8("data_test"),
        "ignore.txt": strToU8("metadata"),
      }),
    );
  });
  const origin = "https://example.test";
  const send = (path, method = "GET", data, owner = "alice", from = origin) =>
    models(
      new Request(origin + "/api/models/anewfold/" + path, {
        method,
        headers: {
          "content-type": "application/json",
          origin: from,
          "oai-authenticated-user-id": owner,
          "idempotency-key": id,
        },
        body: data && JSON.stringify(data),
      }),
      env,
    );
  const input = {
    name: "fold",
    sequences: [{ proteinChain: { sequence: "ACD" } }],
  };
  assert.equal((await send("jobs", "POST", input)).status, 401);
  assert.equal(
    (await send("key", "PUT", { key: secret }, "alice", "https://bad.test"))
      .status,
    403,
  );
  assert.equal((await send("key", "PUT", { key: secret })).status, 200);
  assert.ok(
    !new TextDecoder().decode([...objects.values()][0].body).includes(secret),
  );
  assert.equal(
    (
      await send("jobs", "POST", {
        ...input,
        sequences: [{ proteinChain: { sequence: "!" } }],
      })
    ).status,
    400,
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await (await send("jobs", "POST", input)).json()).remote,
      "task-1",
    );
  assert.equal(submitted, 1);
  assert.equal((await send(id + "/archive")).status, 409);
  assert.equal((await send(id + "/status", "GET", null, "bob")).status, 404);
  assert.equal((await (await send(id + "/status")).json()).status, "Finished");
  assert.deepEqual(await (await send(id + "/preview")).json(), [
    "folder/a.cif",
  ]);
  assert.equal(
    await (await send(id + "/structure?index=0")).text(),
    "data_test",
  );
  assert.equal(
    (await send(id + "/archive")).headers.get("content-type"),
    "application/zip",
  );
  assert.equal((await send("key", "DELETE")).status, 200);
  assert.equal((await send("quota")).status, 401);
});

import { normalize } from "../../frontend/src/cloud/schema.mjs";
import { importStructure, verifyFiles } from "./imports.mjs";
import { anewfold } from "./anewfold.mjs";
const proteinChain = {
  sequence: "acdx",
  count: 2,
  modifications: [{ ptmPosition: 2, ptmType: "CCD_SEP" }],
};
const ligand = { ligand: "C[C@H](N)C(=O)O", count: 1 };
test("protein pairs, ligand stereochemistry, ternary references and sampling", () => {
  const pair = {
    entity1: 1,
    copy1: 2,
    position1: 2,
    entity2: 3,
    copy2: 1,
    position2: 1,
  };
  const data = {
    name: "ternary",
    sequences: [
      { proteinChain },
      { proteinChain: { sequence: "GHL" } },
      { ligand },
    ],
    model_name: "anewfold_v1_constraint",
    model_seeds: [42, 77],
    N_sample: 10,
    N_cycle: 50,
    N_step: 1000,
    covalent_bonds: [{ ...pair, atom1: "SG", atom2: "C1" }],
    constraint: {
      contact: [{ ...pair, min_distance: 2, max_distance: 6 }],
      pocket: {
        binder_chain: { entity: 3, copy: 1 },
        contact_residues: [{ entity: 2, copy: 1, position: 2 }],
        max_distance: 8,
      },
    },
  };
  const result = normalize(data);
  assert.deepEqual(result.constraint, data.constraint);
  assert.deepEqual(result.sequences[2], { ligand });
  assert.equal(result.sequences[0].proteinChain.sequence, "ACDX");
  assert.deepEqual(normalize(result), result);
  for (const invalid of [
    { N_cycle: 51 },
    { N_sample: 0 },
    { N_step: 1001 },
    { model_seeds: [1, 1] },
    { use_template: true, use_msa: false },
    { sequences: [{ proteinChain: { sequence: "A".repeat(1025), count: 2 } }] },
    {
      constraint: {
        contact: [{ ...pair, copy1: 3, min_distance: 2, max_distance: 5 }],
      },
    },
    {
      constraint: { contact: [{ ...pair, min_distance: 8, max_distance: 5 }] },
    },
    {
      constraint: {
        pocket: {
          ...data.constraint.pocket,
          binder_chain: { entity: 4, copy: 1 },
        },
      },
    },
  ])
    assert.throws(() => normalize({ ...data, ...invalid }));
});
test("mixed polymers, ion, CCD, template dependency and invalid references", () => {
  const data = {
    name: "mixed",
    use_msa: false,
    sequences: [
      { dnaSequence: { sequence: "ATGN" } },
      {
        rnaSequence: {
          sequence: "AUGC",
          modifications: [{ basePosition: 3, modificationType: "PSU" }],
        },
      },
      { ion: { ion: "zn" } },
      { ligand: { ligand: "CCD_ATP_ADP" } },
    ],
  };
  const out = normalize([data]);
  assert.equal(out.use_template, false);
  assert.equal(out.sequences[2].ion.ion, "ZN");
  assert.equal(
    out.sequences[1].rnaSequence.modifications[0].modificationType,
    "CCD_PSU",
  );
  assert.throws(() =>
    normalize({ ...data, sequences: [{ ligand: { ligand: "CC1" } }] }),
  );
  assert.throws(() => normalize([data, data]));
});
test("multipart parser fields and isolated ligand receipts", async (t) => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer demo");
    assert.ok(init.body instanceof FormData);
    seen.push([init.method, ...init.body.keys()]);
    return Response.json({ data: { path: "uploads/sample.sdf" } });
  });
  const keys = new Set(),
    account = {
      scope: "a/",
      store: { put: (key) => keys.add(key), head: (key) => keys.has(key) },
    };
  const task = {
    sequences: [{ ligand: { ligand: "FILE_uploads/sample.sdf" } }],
  };
  await assert.rejects(verifyFiles(account, task));
  for (const ext of ["", "cif", "pdb", "sdf"]) {
    const req = new Request("https://example.test/", {
      method: "POST",
      headers: { "x-model-extension": ext },
      body: "1UBQ",
    });
    await importStructure(req, anewfold("demo"), account, ext === "sdf");
  }
  await verifyFiles(account, task);
  await assert.rejects(verifyFiles({ ...account, scope: "b/" }, task));
  assert.deepEqual(seen, [
    ["POST", "pdb_id"],
    ["POST", "cif_file"],
    ["POST", "pdb_file"],
    ["PUT", "file"],
  ]);
});
