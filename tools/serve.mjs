#!/usr/bin/env node
/**
 * Start the static server for the reference page:
 *
 *   npm start
 *   PORT=8043 npm start
 *
 * The page is then at http://127.0.0.1:<port>/reference/ .
 */
import { startServer, REPO_ROOT } from "./server.mjs";

const port = Number(process.env.PORT ?? 4173);
const instance = await startServer({ port, quiet: false });
console.log(`Repository root: ${REPO_ROOT}`);
console.log(`Open: ${instance.url}/reference/`);
console.log("Press Ctrl+C to stop.");
