// Wrangler may resolve output paths relative to the config; use one absolute
// project-root path so fresh clones and the integration runtime agree.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const outdir = fileURLToPath(new URL('../.worker-check-auth', import.meta.url));
const result = spawnSync(process.execPath, [wrangler, 'deploy', '--config', 'tests/fixtures/auth-local.jsonc', '--dry-run', '--outdir', outdir], { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
