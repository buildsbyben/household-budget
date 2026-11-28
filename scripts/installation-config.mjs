// Remote setup preflight only; never infers an origin from a request header.
export function setupOrigin(settings) {
  const origin = settings.vars?.APP_ORIGIN;
  let url;
  try { url = new URL(origin); } catch { throw new Error('Set the installation’s exact HTTPS APP_ORIGIN before enabling setup.'); }
  if (typeof origin !== 'string' || url.protocol !== 'https:' || url.origin !== origin || /(^|\.)(invalid|example|test|localhost)$/.test(url.hostname) || /your[_-]?subdomain|replace[_-]?with/i.test(url.hostname) || settings.vars?.DEMO_MODE === 'true') {
    throw new Error('Use an account-enabled installation config with its real, exact HTTPS APP_ORIGIN, not a template or demo.');
  }
  const db = settings.d1_databases?.filter(binding => binding.binding === 'DB');
  if (db?.length !== 1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(db[0].database_id ?? '') || db[0].database_id === '00000000-0000-0000-0000-000000000000') {
    throw new Error('Record the newly provisioned DB database ID in this installation config before enabling setup.');
  }
  return origin;
}
