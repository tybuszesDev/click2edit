import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

// Minimal shapes of Vercel's Node.js request/response helpers.
type Request = IncomingMessage & { body?: unknown };
type Response = ServerResponse & { status: (code: number) => Response };

import { list, put } from "@vercel/blob";

const PATHNAME = "click2edit/editable-content.json";
const MAX_BODY_BYTES = 100 * 1024;
const resolveBlobToken = () => process.env.BLOB_READ_WRITE_TOKEN || process.env.click2edit_READ_WRITE_TOKEN || "";

// Hashing first makes the comparison constant-time regardless of input length.
const safeEqual = (a: string, b: string) => {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
};

// Best effort only: serverless instances do not share memory, so this slows
// down brute force per warm instance. Use a shared store (e.g. KV) for more.
const MAX_FAILED_ATTEMPTS = 10;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; reset: number }>();
const clientKey = (req: Request) =>
  String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim();
const isBlocked = (key: string) => {
  const entry = failures.get(key);
  return !!entry && entry.reset > Date.now() && entry.count >= MAX_FAILED_ATTEMPTS;
};
const recordFailure = (key: string) => {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || entry.reset < now) failures.set(key, { count: 1, reset: now + FAILED_WINDOW_MS });
  else entry.count += 1;
};

const parseObject = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
};

const parseBody = (req: Request): unknown => {
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body ?? {};
};

const parseCookies = (cookieHeader: string | undefined) =>
  Object.fromEntries(
    (cookieHeader || "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const eq = part.indexOf("=");
        if (eq < 0) return [part, ""];
        return [part.slice(0, eq), decodeURIComponent(part.slice(eq + 1))];
      }),
  );

const sign = (input: string, secret: string) => createHmac("sha256", secret).update(input).digest("base64url");

const issueSessionToken = (secret: string) => {
  const payload = JSON.stringify({ exp: Date.now() + 1000 * 60 * 60 * 24 });
  const encoded = Buffer.from(payload).toString("base64url");
  const signature = sign(encoded, secret);
  return `${encoded}.${signature}`;
};

const verifySessionToken = (token: string | undefined, secret: string) => {
  if (!token || !secret) return false;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return false;
  const expected = sign(encoded, secret);
  const a = new TextEncoder().encode(sig);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  if (!timingSafeEqual(a, b)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as { exp?: number };
    return typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
};

// Throws on storage errors instead of returning {}: an empty response would
// let the client save a single field over all existing content.
const getBlobJson = async (): Promise<Record<string, unknown>> => {
  const token = resolveBlobToken();
  if (!token) return {};
  const { blobs } = await list({ prefix: PATHNAME, limit: 1, token });
  const blob = blobs.find((item) => item.pathname === PATHNAME);
  if (!blob) return {};
  const response = await fetch(blob.url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Blob fetch failed with HTTP ${response.status}`);
  return parseObject(await response.json());
};

const getRequestBody = (req: Request): Record<string, unknown> => {
  return parseObject(parseBody(req));
};

export default async function handler(req: Request, res: Response) {
  try {
    // Same-origin only: no CORS headers are sent on purpose.
    res.setHeader("content-type", "application/json; charset=utf-8");

    const password = process.env.EDITABLE_PASSWORD || "";
    const sessionSecret = process.env.EDITABLE_SESSION_SECRET || "";
    const blobToken = resolveBlobToken();
    const client = clientKey(req);

    if ((req.method === "POST" || req.method === "PUT") && isBlocked(client)) {
      res.status(429).end(JSON.stringify({ error: "Too Many Requests" }));
      return;
    }

    if (req.method === "POST") {
      if (!sessionSecret) {
        res.status(500).end(JSON.stringify({ error: "Missing EDITABLE_SESSION_SECRET env variable" }));
        return;
      }
      const body = parseBody(req) as { password?: unknown };
      const entered = typeof body.password === "string" ? body.password : "";
      if (!password || !safeEqual(entered, password)) {
        recordFailure(client);
        res.status(401).end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
      const token = issueSessionToken(sessionSecret);
      res.setHeader(
        "set-cookie",
        `editable_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`,
      );
      res.status(200).end(JSON.stringify({ ok: true }));
      return;
    }

    if (req.method === "GET") {
      const content = await getBlobJson();
      res.status(200).end(JSON.stringify(content));
      return;
    }

    if (req.method === "PUT") {
      if (!blobToken) {
        res.status(500).end(JSON.stringify({ error: "Missing Blob token env variable" }));
        return;
      }
      const cookies = parseCookies(req.headers.cookie as string | undefined);
      const sessionOk = verifySessionToken(cookies.editable_session, sessionSecret);
      const header = req.headers["x-editable-password"];
      const headerOk = !!password && typeof header === "string" && safeEqual(header, password);
      if (!sessionOk && !headerOk) {
        recordFailure(client);
        res.status(401).end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
      const serialized = JSON.stringify(getRequestBody(req));
      if (Buffer.byteLength(serialized) > MAX_BODY_BYTES) {
        res.status(413).end(JSON.stringify({ error: "Payload Too Large" }));
        return;
      }
      await put(PATHNAME, serialized, {
        token: blobToken,
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 0,
      });
      res.status(200).end(JSON.stringify({ ok: true }));
      return;
    }

    res.status(405).end(JSON.stringify({ error: "Method Not Allowed" }));
  } catch (error) {
    console.error("[click2edit]", error);
    res.status(500).end(JSON.stringify({ error: "Internal Server Error" }));
  }
}
