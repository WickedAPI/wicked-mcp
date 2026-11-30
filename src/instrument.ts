// Loaded first by src/http.ts. Sentry's HTTP tracing only works if it is initialised before the
// modules it instruments (node:http) are loaded by the app, so this file does nothing else.
import { readFileSync } from "node:fs";
import { initSentry } from "./observability.js";

let version = "unknown";
try {
  version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version ?? version;
} catch {
  /* release label only */
}
initSentry(version);
