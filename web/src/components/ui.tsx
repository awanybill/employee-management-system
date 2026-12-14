import { useState, type ReactNode } from 'react';
import { labelOf } from '../format';

export function Badge({ value }: { value: string }) {
  return <span className={`badge ${value}`}>{labelOf(value)}</span>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <p className="loading" role="status">{label}</p>;
}

type ConfirmState = {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
};

export function useConfirm() {
  const [state, setState] = useState<ConfirmState | null>(null);
  const [busy, setBusy] = useState(false);

  function ask(next: ConfirmState) {
    setState(next);
  }

  async function accept() {
    if (!state) return;
    setBusy(true);
    try {
      await state.action();
      setState(null);
    } finally {
      setBusy(false);
    }
  }

  const dialog = state ? (
    <div className="modal-back" role="presentation" onClick={() => { if (!busy) setState(null); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="confirm-title">{state.title}</h2>
        <p>{state.body}</p>
        <div className="actions">
          <button className="btn secondary" type="button" disabled={busy} onClick={() => setState(null)}>Cancel</button>
          <button className={`btn${state.danger ? ' danger' : ''}`} type="button" disabled={busy} onClick={() => void accept()}>
            {busy ? 'Working…' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { ask, dialog };
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {children ? <p className="muted">{children}</p> : null}
    </div>
  );
}
