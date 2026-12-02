import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";

const readContent = (filePath) => {
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

// Write to a temp file and rename, so a crash mid-write never leaves corrupt JSON.
const writeContent = (filePath, content) => {
  const tmp = `${filePath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(content, null, 2), "utf8");
  renameSync(tmp, filePath);
};

// Hashing first makes the comparison constant-time regardless of input length.
const safeEqual = (a, b) => {
  const digest = (value) => createHash("sha256").update(String(value)).digest();
  return timingSafeEqual(digest(a), digest(b));
};

const createRateLimiter = ({ max, windowMs }) => {
  const hits = new Map();
  return {
    blocked(key) {
      const entry = hits.get(key);
      if (!entry || entry.reset < Date.now()) return false;
      return entry.count >= max;
    },
    fail(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
      else entry.count += 1;
    },
  };
};

export function createEditableServer(options = {}) {
  const endpoint = options.endpoint || "/__editable";
  const password = options.password || "";
  const filePath = resolve(process.cwd(), options.filePath || "editable-content.json");
  const port = options.port ?? 3001;
  const corsOrigin = options.corsOrigin || "";
  const maxBodySize = options.maxBodySize ?? 100 * 1024;
  const limiter = createRateLimiter({ max: options.maxFailedAttempts ?? 10, windowMs: 15 * 60 * 1000 });

  const sendJson = (res, status, body) => {
    const headers = { "content-type": "application/json; charset=utf-8" };
    if (corsOrigin) {
      headers["access-control-allow-origin"] = corsOrigin;
      headers["access-control-allow-headers"] = "content-type, x-editable-password";
      headers["access-control-allow-methods"] = "GET, PUT, OPTIONS";
      if (corsOrigin !== "*") headers.vary = "origin";
    }
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
  };

  const server = createServer((req, res) => {
    const url = req.url ? req.url.split("?")[0] : "";
    if (url !== endpoint) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }

    if (req.method === "OPTIONS") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (password) {
      const client = req.socket.remoteAddress || "unknown";
      if (limiter.blocked(client)) {
        sendJson(res, 429, { error: "Too Many Requests" });
        return;
      }
      if (!safeEqual(req.headers["x-editable-password"] || "", password)) {
        limiter.fail(client);
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
    }

    if (req.method === "GET") {
      sendJson(res, 200, readContent(filePath));
      return;
    }

    if (req.method === "PUT") {
      const chunks = [];
      let size = 0;
      let aborted = false;
      req.on("data", (chunk) => {
        if (aborted) return;
        size += chunk.length;
        if (size > maxBodySize) {
          aborted = true;
          sendJson(res, 413, { error: "Payload Too Large" });
          req.resume();
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (aborted) return;
        let parsed;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          sendJson(res, 400, { error: "Body must be a JSON object" });
          return;
        }
        try {
          writeContent(filePath, parsed);
          sendJson(res, 200, { ok: true });
        } catch {
          sendJson(res, 500, { error: "Could not write content" });
        }
      });
      return;
    }

    sendJson(res, 405, { error: "Method Not Allowed" });
  });

  return {
    server,
    start() {
      server.listen(port, () => {
        console.log(`[click2edit] server listening on http://localhost:${port}${endpoint}`);
      });
      return server;
    },
  };
}
