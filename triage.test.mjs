import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { createTriageServer } from "./server.mjs";

const server = createTriageServer();
const manualReview = { status: "manual_review", topic: null, draft: null };
let apiUrl;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  apiUrl = `http://127.0.0.1:${server.address().port}/api/triage`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

function post(body) {
  return fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

for (const [text, topic] of [
  ["Когда будет доставка?", "delivery"],
  ["Какая цена?", "pricing"],
  ["Перезвоните, пожалуйста", "other"],
]) {
  test(`returns a draft for ${topic}`, async () => {
    const response = await post(JSON.stringify({ text }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "ready",
      topic,
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

for (const [name, body] of [
  ["malformed JSON", '{"text":'],
  ["missing text", "{}"],
  ["non-string text", '{"text":42}'],
  ["null payload", "null"],
  ["empty text", '{"text":""}'],
  ["whitespace-only text", JSON.stringify({ text: " \n\t" })],
]) {
  test(`rejects ${name}`, async () => {
    const response = await post(body);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { status: "invalid_input" });
  });
}

for (const marker of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`requests manual review for ${marker}`, async () => {
    const start = performance.now();
    const response = await post(JSON.stringify({ text: marker }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), manualReview);
    if (marker === "[timeout]") {
      assert.ok(performance.now() - start < 1200, "fallback must beat the mock model's delay");
    }
  });
}
