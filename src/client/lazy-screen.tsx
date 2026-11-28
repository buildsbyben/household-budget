import React, { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react';

class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <section className="card settings-panel" role="alert">
      <h2>This screen could not load</h2>
      <p>Check your connection, then reload to try again. You can also use the navigation to return to your budget.</p>
      <button className="primary" onClick={() => window.location.reload()}>Reload screen</button>
    </section>;
    return this.props.children;
  }
}

/** Keep errors inside the screen; never automatically reload or discard drafts. */
export function lazyScreen<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const Screen = lazy(load);
  return function LazyScreen(props: P) {
    return <ScreenBoundary><Suspense fallback={<p role="status">Loading screen…</p>}><Screen {...props} /></Suspense></ScreenBoundary>;
  };
}
