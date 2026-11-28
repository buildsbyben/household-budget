// Local synthetic acceptance server only; never deploy these seeded accounts.
import { runtime } from './auth-runtime.mjs';
const { mf } = await runtime({ port: 8787 });
console.log('Synthetic authentication review ready at http://127.0.0.1:8787');
const stop = async () => { await mf.dispose(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
