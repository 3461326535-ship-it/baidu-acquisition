import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadCredentials } from "../scripts/api/credentials.ts";

test("refresh uses stored app credentials and removes obsolete access expiry", async () => {
  const directory = await mkdtemp(join(tmpdir(), "baidu-credentials-test-"));
  const store = join(directory, "auth.env");
  const keys = ["BAIDU_TOKEN_STORE", "BAIDU_APP_ID", "BAIDU_SECRET_KEY", "BAIDU_ACCESS_TOKEN", "BAIDU_REFRESH_TOKEN", "BAIDU_TOKEN_EXPIRES_AT", "BAIDU_USER_ID"] as const;
  const original = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const fetchBefore = globalThis.fetch;
  try {
    for (const key of keys) delete process.env[key];
    process.env.BAIDU_TOKEN_STORE = store;
    await writeFile(store, [
      'BAIDU_APP_ID="app"', 'BAIDU_SECRET_KEY="secret"',
      'BAIDU_ACCESS_TOKEN="old"', 'BAIDU_REFRESH_TOKEN="refresh"',
      'BAIDU_AUTH_USER_ID="123"', 'BAIDU_TOKEN_EXPIRES_AT="2020-01-01T00:00:00Z"',
    ].join("\n"));
    let calls = 0;
    globalThis.fetch = async (_input, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      assert.equal(body.appId, "app");
      assert.equal(body.secretKey, "secret");
      return new Response(JSON.stringify({ code: 0, data: { accessToken: "new", refreshToken: "refresh" } }), { status: 200 });
    };
    const first = await loadCredentials();
    assert.equal(first.accessToken, "new");
    assert.equal(first.expiresAt, undefined);
    assert.equal(first.appId, "app");
    assert.equal(first.secretKey, "secret");
    assert.doesNotMatch(await readFile(store, "utf8"), /BAIDU_TOKEN_EXPIRES_AT=/);
    const second = await loadCredentials();
    assert.equal(second.accessToken, "new");
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = fetchBefore;
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
    await rm(directory, { recursive: true, force: true });
  }
});
