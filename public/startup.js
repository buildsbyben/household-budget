// Run before the body is painted: refreshes use quiet loading, fresh openings use the icon.
// Navigation timing is presentation-only; account and budget checks always run normally.
try {
  document.documentElement.dataset.startupNavigation =
    performance.getEntriesByType('navigation')[0]?.type === 'reload' ? 'reload' : 'navigate';
} catch { /* Keep the normal launch presentation when navigation timing is unavailable. */ }
// Resolve the local appearance before CSS/body paint, including sign-in and reload.
// An explicit saved choice wins; otherwise follow this device, even without storage.
{
  let preference = 'system';
  try {
    const stored = localStorage.getItem('household-budget-theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') preference = stored;
  } catch { /* Follow device when storage is unavailable. */ }
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = preference === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : preference;
}
