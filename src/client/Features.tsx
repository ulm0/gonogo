/**
 * Settings, Room, FEATURES (docs/features/features.md): every feature of the room with a switch, under the group names Settings has. A switch
 * opens the server's own plan (what else goes off, what loses something) and nothing changes until it is confirmed. A part that has no switch
 * (always on, with its reason, or not built yet) is folded under the list.
 */
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import { FEATURE_GROUPS, FEATURES } from '../shared/features.js';
import type { Feature, FeaturePlan } from '../shared/features.js';
import * as api from './api.js';
import { openRules, ROOM_VIEW_ROW } from './rulesTarget.js';
import { featureGroupName, featureName } from './settingsBlocksModel.js';
import { useStore } from './store.js';
import './settings-form.css';
import './settings-blocks.css';
import { Switch } from '@/ui/checkbox.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';

/** The name a person reads: the one its row of Settings has, where it has one. */
const nameOf = featureName;
const names = (ids: readonly string[]): string => ids.map(nameOf).join(', ');

/** The words of a plan, as the panel and the live region say them. */
export function planText(plan: FeaturePlan, turningOn: boolean): string[] {
  const lines: string[] = [];
  if (plan.turnOff.length > 0) lines.push(`Turning off ${names(plan.turnOff)}${plan.forced.length > 0 ? ` also turns off ${names(plan.forced)}, which need${plan.forced.length === 1 ? 's' : ''} it` : ''}.`);
  else if (plan.forced.length > 0) lines.push(`${names(plan.forced)} go${plan.forced.length === 1 ? 'es' : ''} off too.`);
  if (plan.turnOn.length > 0) lines.push(`Turning on ${turningOn ? 'this' : 'that'} also turns on ${names(plan.turnOn)}, which ${plan.turnOn.length === 1 ? 'it needs' : 'it needs'}.`);
  for (const d of plan.degraded) lines.push(`${nameOf(d.id)} loses something: ${d.lines.join(' ')}`);
  for (const b of plan.blocked) lines.push(b.why);
  return lines;
}

export function FeaturesBlock(): ReactElement {
  const id = useId();
  const off = useStore((s) => s.features);
  const [pending, setPending] = useState<{ feature: string; ask: string[]; plan: FeaturePlan } | null>(null);
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);

  const ask = (feature: Feature, turnOn: boolean): void => {
    if (busy) return;
    const next = turnOn ? off.filter((x) => x !== feature.id) : [...off, feature.id];
    setBusy(true);
    api
      .planFeatures(next)
      .then((plan) => setPending({ feature: feature.id, ask: next, plan }))
      .catch((e: unknown) => setSay(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };
  const confirm = (): void => {
    if (pending === null || busy) return;
    setBusy(true);
    api
      .applyFeatures(pending.ask, pending.plan.off)
      .then(() => {
        setSay(`${nameOf(pending.feature)} is ${off.includes(pending.feature) ? 'on' : 'off'}.`);
        setPending(null);
      })
      .catch((e: unknown) => setSay(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  // a part of gonogo that has no switch (it is always on, or its switch is not built yet) is not in the list of switches: it is folded under it
  const fixed = FEATURES.filter((feature) => feature.core !== undefined || (!feature.wired && !off.includes(feature.id)));
  const switched = FEATURES.filter((feature) => !fixed.includes(feature));

  return (
    <section className="module rules-block rules-features" aria-labelledby={`${id}-title`}>
      <h2 className="sr-only" id={`${id}-title`}>
        Features
      </h2>
      <p className="hint set-text">Off means off everywhere: the keys, Jump to, the agents&apos; tools and the server. Nothing is deleted; turning it on again brings the data back.</p>
      <Button type="button" data-kind="plain" onClick={() => openRules(ROOM_VIEW_ROW)}>
        To see less without switching anything off, use Room view.
      </Button>
      {FEATURE_GROUPS.filter((group) => switched.some((feature) => feature.group === group)).map((group) => (
        <div key={group} className="feat-group">
          <h3 className="label">{featureGroupName(group)}</h3>
          <ul className="feat-list">
            {switched
              .filter((feature) => feature.group === group)
              .map((feature) => {
                const isOff = off.includes(feature.id);
                const needs = feature.requires.map(nameOf);
                const usedBy = FEATURES.filter((other) => other.requires.includes(feature.id)).map((other) => nameOf(other.id));
                return (
                  <li key={feature.id} className="feat-row" data-off={isOff ? '' : undefined}>
                    <Switch id={`${id}-${feature.id}`} role="switch" checked={!isOff} aria-describedby={`${id}-${feature.id}-about`} onChange={() => ask(feature, isOff)} />
                    <label htmlFor={`${id}-${feature.id}`} className="feat-name">
                      {nameOf(feature.id)}
                    </label>
                    <span className="hint" id={`${id}-${feature.id}-about`}>
                      {feature.about}
                    </span>
                    {needs.length > 0 && <Badge data-tone="quiet">needs {needs.join(', ')}</Badge>}
                    {usedBy.length > 0 && <Badge data-tone="quiet">used by {usedBy.join(', ')}</Badge>}
                    {pending?.feature === feature.id && (
                      <div className="feat-plan" role="group" aria-label={`Plan for ${nameOf(feature.id)}`}>
                        {planText(pending.plan, isOff).map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                        <Button type="button" data-kind="primary" aria-disabled={busy || pending.plan.blocked.length > 0 || undefined} onClick={() => pending.plan.blocked.length === 0 && confirm()}>
                          {isOff ? 'Turn on' : 'Turn off'}
                        </Button>
                        <Button type="button" data-kind="quiet" onClick={() => setPending(null)}>
                          Cancel
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      <p className="hint" role="status" aria-live="polite">
        {say}
      </p>
      {fixed.length > 0 && (
        <details className="rules-fold">
          <summary className="hint">
            {fixed.length} {fixed.length === 1 ? 'part has' : 'parts have'} no switch
          </summary>
          <ul className="feat-fixed">
            {fixed.map((feature) => (
              <li key={feature.id} className="hint">
                <strong>{nameOf(feature.id)}</strong>: {feature.about} {feature.core !== undefined ? `Always on: ${feature.core}.` : 'Cannot be switched off yet.'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
