import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const bundle = await build({
  stdin: {contents: 'export * from "./src/services/aiService.js"; export { setWorkspaceSession } from "./src/services/workspaceStorage.js";', resolveDir: new URL("..", import.meta.url).pathname},
  bundle: true, platform: "node", format: "esm", write: false,
});
const { generateContent, fetchGenerationStatus, setWorkspaceSession } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);

test("generation persists genuine successful results only and handles cancel/fallback/status", async () => {
  const store = new Map();
  const oldFetch = globalThis.fetch;
  const oldStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k),
  };
  setWorkspaceSession({mode:"account",user:{id:"test-account",username:"Test",email:"test@example.invalid"}});
  try {
    const input = { type: "LinkedIn Post", topic: "A realistic test prompt", model: "openai" };
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "internal detail" }), { status: 503 });
    let result = await generateContent(input);
    assert.equal(result.failed, true);
    assert(!result.content.includes("internal detail"));
    assert.equal(store.has("ic:account:test-account:creator_chat_history"), false);

    globalThis.fetch = async (_url, { signal }) => new Promise((_, reject) =>
      signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }));
    const controller = new AbortController();
    const request = generateContent({ ...input, signal: controller.signal });
    controller.abort();
    result = await request;
    assert.equal(result.cancelled, true);
    assert.equal(store.has("ic:account:test-account:creator_chat_history"), false);

    globalThis.fetch = async () => new Response(JSON.stringify({ content: "Test generated draft", provider: "gemini", model: "test-model", fallback: true }));
    result = await generateContent(input);
    assert.equal(result.provider, "gemini");
    assert.equal(result.fallback, true);
    assert.equal(JSON.parse(store.get("ic:account:test-account:creator_chat_history"))[0].messages.length, 2);

    const before = store.get("ic:account:test-account:creator_chat_history");
    result = await generateContent({ ...input, persist: false });
    assert.equal(result.failed, undefined);
    assert.equal(store.get("ic:account:test-account:creator_chat_history"), before);

    globalThis.fetch = async () => new Response(JSON.stringify({ content: "sample", sample: true }));
    result = await generateContent(input);
    assert.equal(result.failed, true);
    assert.equal(store.get("ic:account:test-account:creator_chat_history"), before);

    globalThis.fetch = async () => new Response(JSON.stringify({ ready: false, providers: { openai: { configured: false } } }));
    assert.equal((await fetchGenerationStatus()).ready, false);
  } finally {
    globalThis.fetch = oldFetch;
    globalThis.localStorage = oldStorage;
  }
});
