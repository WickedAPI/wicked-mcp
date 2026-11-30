// Entry point for the hosted HTTP remote (`node dist/http.js`).
// Sentry must be initialised before the app's modules load (so it can trace node:http), and static
// imports are hoisted, so the app itself is imported dynamically after instrument.js has run.
import "./instrument.js";
await import("./httpMain.js");
