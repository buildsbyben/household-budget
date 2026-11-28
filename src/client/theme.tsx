import { AppSelect } from './app-select.tsx';
import React, { useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';
const key = 'household-budget-theme';
function readTheme(): Theme {
  try {
    const value = localStorage.getItem(key);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    const current = document.documentElement.dataset.themePreference;
    if (current === 'light' || current === 'dark' || current === 'system') return current;
  }
  return 'system';
}
function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
}

// Keep Follow device live, including on login/loading pages, and synchronize tabs.
const device = matchMedia('(prefers-color-scheme: dark)');
device.addEventListener('change', () => {
  if (document.documentElement.dataset.themePreference === 'system') apply('system');
});
window.addEventListener('storage', event => {
  if (event.key !== key && event.key !== null) return;
  const theme = readTheme();
  document.documentElement.dataset.themePreference = theme;
  apply(theme);
  window.dispatchEvent(new Event('budget-theme-change'));
});

export function ThemePreference() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  useEffect(() => {
    const sync = () => setTheme(readTheme());
    window.addEventListener('budget-theme-change', sync);
    return () => window.removeEventListener('budget-theme-change', sync);
  }, []);
  return <section className="theme-preference">
    <label>Theme<span className="preference-select-row"><AppSelect aria-label="Theme" value={theme} onValueChange={nextValue => {
      const next = nextValue as Theme;
      setTheme(next);
      document.documentElement.dataset.themePreference = next;
      apply(next);
      try { localStorage.setItem(key, next); } catch { /* Apply for this visit. */ }
    }}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Follow device</option></AppSelect></span></label>
  </section>;
}
