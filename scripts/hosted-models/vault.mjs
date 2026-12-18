const bytes = new TextEncoder();
export async function vault(env, owner) {
  const digest = await crypto.subtle.digest("SHA-256", bytes.encode(owner));
  const scope =
    "models/anewfold/" +
    Array.from(new Uint8Array(digest), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("") +
    "/";
  const store = env.RELAY_FILES;
  const location = scope + "credential";
  const master = env.X_DDE_MODEL_VAULT;
  if (!master) throw new Error("No encryption key");
  const key = await crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", bytes.encode(master)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  const options = (iv) => ({
    name: "AES-GCM",
    iv,
    additionalData: bytes.encode(location),
  });
  return {
    scope,
    store,
    async save(value) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = await crypto.subtle.encrypt(
        options(iv),
        key,
        bytes.encode(value),
      );
      await store.put(
        location,
        new Uint8Array([...iv, ...new Uint8Array(data)]),
      );
    },
    remove: () => store.delete(location),
    async read() {
      const item = await store.get(location);
      if (!item) return null;
      const raw = new Uint8Array(await item.arrayBuffer());
      return new TextDecoder().decode(
        await crypto.subtle.decrypt(
          options(raw.slice(0, 12)),
          key,
          raw.slice(12),
        ),
      );
    },
  };
}
