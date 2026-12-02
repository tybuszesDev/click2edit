/// <reference types="node" />
import type { Server } from "node:http";

export type EditableServerOptions = {
  /** Path the content is served on. Default: "/__editable". */
  endpoint?: string;
  /** Required in the x-editable-password header when set. */
  password?: string;
  /** JSON file used as storage. Default: "editable-content.json" in cwd. */
  filePath?: string;
  /** Default: 3001. Use 0 for a random free port. */
  port?: number;
  /** Value for Access-Control-Allow-Origin. Default: none (same-origin only). */
  corsOrigin?: string;
  /** Max PUT body size in bytes. Default: 100 KB. */
  maxBodySize?: number;
  /** Failed password attempts per IP per 15 minutes before HTTP 429. Default: 10. */
  maxFailedAttempts?: number;
};

export declare function createEditableServer(options?: EditableServerOptions): {
  server: Server;
  start: () => Server;
};
