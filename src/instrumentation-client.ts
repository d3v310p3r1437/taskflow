// Runs in the browser before any app code (Next `instrumentation-client`).
// 9.1 (D-47): Zod v4 probes `Function("")` to decide whether it may JIT-compile object
// parsers; under the strict CSP (no 'unsafe-eval') that probe is a violation report on every
// page that builds a schema. jitless skips the probe (and the JIT) on the client only.
import { config } from "zod";
import { listenForInstall } from "@/lib/pwa/install";

config({ jitless: true });
listenForInstall();
