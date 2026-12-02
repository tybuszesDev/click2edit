import { afterEach, describe, expect, it, vi } from "vitest";
import { httpAdapter, localStorageAdapter } from "../src/index";

const respond = (status: number, body: unknown = {}) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );

afterEach(() => localStorage.clear());

describe("httpAdapter", () => {
  it("loads a JSON object", async () => {
    respond(200, { a: 1 });
    await expect(httpAdapter({ url: "/api" }).load()).resolves.toEqual({ a: 1 });
  });

  it("throws when load is not ok", async () => {
    respond(500);
    await expect(httpAdapter({ url: "/api" }).load()).rejects.toThrow("HTTP 500");
  });

  it("throws when save is not ok", async () => {
    respond(401);
    await expect(httpAdapter({ url: "/api" }).save({ a: 1 })).rejects.toThrow("HTTP 401");
  });

  it("sends PUT with JSON body and optional password header", async () => {
    respond(200);
    await httpAdapter({ url: "/api", password: "pw" }).save({ a: 1 });
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("/api");
    expect(init).toMatchObject({ method: "PUT", body: '{"a":1}' });
    expect((init!.headers as Record<string, string>)["x-editable-password"]).toBe("pw");
  });
});

describe("localStorageAdapter", () => {
  it("round-trips content and ignores corrupt JSON", () => {
    const adapter = localStorageAdapter("k");
    adapter.save({ a: "b" });
    expect(adapter.load()).toEqual({ a: "b" });
    localStorage.setItem("k", "{not json");
    expect(adapter.load()).toEqual({});
  });
});
