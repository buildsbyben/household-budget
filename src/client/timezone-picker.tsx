import React, { useMemo } from 'react';
import { timezoneOptions } from '../shared/preferences.ts';
import { AppSelect } from './app-select.tsx';

export function TimezonePicker({ initialTimezone }: { initialTimezone: string }) {
  const zones = useMemo(() => timezoneOptions(initialTimezone), [initialTimezone]);
  return <label>Timezone<AppSelect aria-label="Timezone" aria-describedby="timezone-help" name="timezone"
    defaultValue={initialTimezone} searchable required placeholder="Search city or region…">
    {zones.map(zone => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}
  </AppSelect></label>;
}
