import React from 'react';

// Match the initial HTML fallback so loading scripts, checking the account and
// fetching the budget all look like one continuous splash, without a timer.
export function StartupSplash() {
  return <div className="startup-splash" role="status" aria-label="Loading Household Budget">
    <img src="/icon.svg" width="96" height="96" alt="" aria-hidden="true" />
  </div>;
}
