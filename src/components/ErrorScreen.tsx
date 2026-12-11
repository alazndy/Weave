import React from 'react';
import i18n from '../i18n';

/** Shown instead of a blank window when rendering crashes. The autosave keeps the work. */
export class ErrorScreen extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-screen flex-col items-center justify-center gap-3 bg-ink p-6 text-center text-alabaster">
        <h1 className="text-lg font-bold">{i18n.t('crash.title')}</h1>
        <p className="max-w-md text-sm opacity-70">{i18n.t('crash.hint')}</p>
        <button type="button" onClick={() => window.location.reload()} className="rounded-md border border-current px-4 py-2 text-sm">
          {i18n.t('crash.reload')}
        </button>
      </div>
    );
  }
}
