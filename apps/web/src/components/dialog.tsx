'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

type Ask = { title: string; message?: string; confirmLabel?: string; input?: { label: string; minLength?: number; maxLength?: number } };

/**
 * In-page replacement for window.confirm and window.prompt.
 * `ask` resolves to null on cancel, otherwise the trimmed input ('' when there is no input).
 */
export function useDialog(): [(options: Ask) => Promise<string | null>, ReactNode] {
  const [open, setOpen] = useState<(Ask & { resolve: (value: string | null) => void }) | null>(null);
  const [value, setValue] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  const ask = useCallback((options: Ask) => new Promise<string | null>((resolve) => { setValue(''); setOpen({ ...options, resolve }); }), []);
  useEffect(() => { if (open && ref.current && !ref.current.open) ref.current.showModal(); }, [open]);

  const finish = (result: string | null) => { open?.resolve(result); setOpen(null); };
  const tooShort = !!open?.input && value.trim().length < (open.input.minLength ?? 1);
  const node = open && <dialog ref={ref} className="folio-dialog" aria-labelledby="folio-dialog-title" onCancel={(e) => { e.preventDefault(); finish(null); }}>
    <form onSubmit={(e) => { e.preventDefault(); if (!tooShort) finish(value.trim()); }}>
      <h2 id="folio-dialog-title">{open.title}</h2>
      {open.message && <p>{open.message}</p>}
      {open.input && <label className="field-label">{open.input.label}<input className="text-input" autoFocus value={value} maxLength={open.input.maxLength ?? 500} onChange={(e) => setValue(e.target.value)} />
        {(open.input.minLength ?? 1) > 1 && <small className="form-note">At least {open.input.minLength} characters.</small>}</label>}
      <div className="folio-dialog-actions">
        <button type="button" className="secondary" onClick={() => finish(null)} autoFocus={!open.input}>Cancel</button>
        <button type="submit" className="primary" disabled={tooShort}>{open.confirmLabel ?? 'Confirm'}</button>
      </div>
    </form>
  </dialog>;
  return [ask, node];
}
