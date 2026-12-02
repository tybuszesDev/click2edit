// @vitest-environment node
import { mkdtempSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createEditableServer, type EditableServerOptions } from "../server/index.js";

const servers: Array<{ close: () => void }> = [];

const start = async (options: EditableServerOptions = {}) => {
  const filePath = join(mkdtempSync(join(tmpdir(), "c2e-")), "content.json");
  const { server } = createEditableServer({ filePath, password: "secret", ...options });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/__editable`;
  const request = (init: RequestInit & { password?: string } = {}) =>
    fetch(url, {
      ...init,
      headers: { "content-type": "application/json", "x-editable-password": init.password ?? "secret" },
    });
  return { request, filePath };
};

afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

describe("createEditableServer", () => {
  it("stores and returns content", async () => {
    const { request, filePath } = await start();
    expect((await request({ method: "PUT", body: '{"a":"b"}' })).status).toBe(200);
    expect(await (await request()).json()).toEqual({ a: "b" });
    expect(JSON.parse(readFileSync(filePath, "utf8"))).toEqual({ a: "b" });
  });

  it("rejects a wrong password", async () => {
    const { request } = await start();
    expect((await request({ password: "nope" })).status).toBe(401);
    expect((await request({ password: "secre" })).status).toBe(401);
  });

  it("rate-limits repeated failed attempts", async () => {
    const { request } = await start({ maxFailedAttempts: 2 });
    await request({ password: "x" });
    await request({ password: "y" });
    expect((await request()).status).toBe(429);
  });

  it("rejects bodies over maxBodySize", async () => {
    const { request } = await start({ maxBodySize: 10 });
    const res = await request({ method: "PUT", body: JSON.stringify({ a: "x".repeat(100) }) });
    expect(res.status).toBe(413);
  });

  it("rejects non-object JSON", async () => {
    const { request } = await start();
    expect((await request({ method: "PUT", body: "[1]" })).status).toBe(400);
    expect((await request({ method: "PUT", body: "{oops" })).status).toBe(400);
  });

  it("sends no CORS headers unless corsOrigin is set", async () => {
    const closed = await start();
    expect((await closed.request()).headers.get("access-control-allow-origin")).toBeNull();
    const open = await start({ corsOrigin: "https://example.com" });
    expect((await open.request()).headers.get("access-control-allow-origin")).toBe("https://example.com");
  });
});
