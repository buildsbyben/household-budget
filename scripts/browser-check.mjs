import { spawn } from 'node:child_process';
import { once } from 'node:events';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4179', '--strictPort'], { stdio: 'ignore' });
// Register before startup/tests: a signalled preview can exit before cleanup begins.
const serverExit = once(server, 'exit');
let child;
let stopped = false;
const stop = () => { stopped = true; child?.kill('SIGTERM'); server.kill('SIGTERM'); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
const deadline = setTimeout(stop, 420000);
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error('Preview failed to start (port 4179 must be free).');
    try { if ((await fetch('http://127.0.0.1:4179', { signal: AbortSignal.timeout(500) })).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('Preview startup timeout.');
  const selected = process.argv.slice(2);
  const suites = ['efficiency', 'dropdowns', 'closeout', 'account-balances', 'transactions', 'desktop-details', 'progress', 'header-search', 'allocation-scroll', 'delete-item', 'investing', 'profile', 'reliability', 'saves', 'planned', 'plan-balance', 'activity', 'future-expenses', 'historical-imports', 'history', 'entry'];
  if (selected.some(name => !suites.includes(name))) throw new Error('Unknown browser suite.');
  for (const test of selected.length ? selected : suites) {
    if (stopped) throw new Error('Browser checks interrupted.');
    child = spawn(process.execPath, [`tests/browser/${test}.mjs`], { stdio: 'inherit' });
    const [code] = await once(child, 'exit');
    if (code !== 0) throw new Error(`${test} browser checks failed.`);
  }
} finally {
  clearTimeout(deadline); stop();
  await serverExit;
}
