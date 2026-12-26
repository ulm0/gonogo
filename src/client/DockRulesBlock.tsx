/** The rules of one dock (docs/docking-collab-spec.md): who may send what, what happens on arrival and on delivery, what is told back. Each change is saved at once and asks for the password again like the other settings. */
import { useEffect, useId, useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import type { DockRules, DockView } from '../shared/protocol.js';
import * as api from './api.js';
import { patchOf, RULE_FIELDS, STALE_HELP, staleProblem, TRUST_LABEL, TRUST_TEXT, valueOf } from './dockRules.js';
import { Switch } from '@/ui/checkbox.js';
import { useRun } from './WallView.js';
import './settings-form.css';
import { NativeSelect } from '@/ui/native-select.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';

export function DockRulesBlock({ dock }: { dock: DockView }): ReactElement {
  const id = useId();
  const [rules, setRules] = useState<DockRules | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stale, setStale] = useState('');
  const [staleError, setStaleError] = useState<string | undefined>();
  const { busy, error, run } = useRun();
  useEffect(() => {
    let live = true;
    api.dockRules(dock.id).then(
      (found) => {
        if (!live) return;
        setRules(found);
        setStale(String(found.staleHours));
      },
      (e: unknown) => live && setLoadError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [dock.id]);
  const save = (patch: Partial<DockRules>): void =>
    run(async () => {
      const next = await api.setDockRules(dock.id, patch);
      setRules(next);
      setStale(String(next.staleHours));
    });
  const submitStale = (event: FormEvent): void => {
    event.preventDefault();
    const problem = staleProblem(stale);
    setStaleError(problem);
    if (problem === undefined) save({ staleHours: Number(stale) });
  };
  return (
    <details className="dk-fold dk-rules">
      <summary>Rules for {dock.name}</summary>
      {loadError !== null && (
        <p className="error" role="alert">
          {loadError}
        </p>
      )}
      {rules === null && loadError === null && <p className="hint">Reading the rules…</p>}
      {rules !== null && (
        <div className="dk-rules-body set-form">
          {RULE_FIELDS.map((f) => (
            <div className="field" key={f.key}>
              <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
              <NativeSelect id={`${id}-${f.key}`} value={valueOf(rules, f.key)} aria-disabled={busy || undefined} aria-describedby={`${id}-${f.key}-h`} onChange={(e) => save(patchOf(f.key, e.target.value))}>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </NativeSelect>
              <p className="hint" id={`${id}-${f.key}-h`}>
                {f.help(dock.name)}
              </p>
            </div>
          ))}
          <div className="field">
            {/* off by default; turning it on asks for the password again (the server's step-up), turning it off does not, so trust can be cut at once */}
            <span className="flex min-h-11 items-center gap-3">
              <Switch
                id={`${id}-trust`}
                role="switch"
                checked={rules.trustApprovals === true}
                aria-disabled={busy || undefined}
                aria-describedby={`${id}-trust-h`}
                onChange={(e) => {
                  if (!busy) save({ trustApprovals: e.target.checked });
                }}
              />
              <label htmlFor={`${id}-trust`}>{TRUST_LABEL}</label>
            </span>
            <p className="hint" id={`${id}-trust-h`}>
              {TRUST_TEXT}
            </p>
          </div>
          <form className="field dk-stale" onSubmit={submitStale} noValidate>
            <label htmlFor={`${id}-stale`}>Tell FLIGHT when a task is quiet for (hours)</label>
            <div className="dk-handoff">
              <Input id={`${id}-stale`} type="text" inputMode="numeric" value={stale} aria-invalid={staleError !== undefined} aria-describedby={`${id}-stale-h`} onChange={(e) => setStale(e.target.value)} />
              <Button type="submit" aria-label={`Set the quiet time for ${dock.name}`} aria-disabled={busy || undefined}>
                Set
              </Button>
            </div>
            <p className={staleError === undefined ? 'hint' : 'error'} id={`${id}-stale-h`}>
              {staleError ?? STALE_HELP(dock.name)}
            </p>
          </form>
          {error !== null && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </details>
  );
}
