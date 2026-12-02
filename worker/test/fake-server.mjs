// Standalone fake GitHub + Turnstile for local end-to-end runs: node test/fake-server.mjs [port]
import { startFakeGithub } from './fakes.mjs';
const g = await startFakeGithub(Number(process.argv[2]) || 9100);
console.log('fake github listening on', g.base);
