/**
 * Settings, Room, FEATURES (docs/features/features.md): every feature of the room with a switch, under the group names Settings has. A switch
 * opens the server's own plan (what else goes off, what loses something) and nothing changes until it is confirmed. A part that has no switch
 * (always on, with its reason, or not built yet) is folded under the list.
 */
import { useId, useState } from 'react';
import type { ReactElement } from 'react';
import { FEATURE_GROUPS, FEATURES } from '../shared/features.js';
import type { FeaturePlan } from '../shared/features.js';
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
  // a feature that comes back loses nothing: its line says what is still to do (the agents that run get its tools at their next start)
  for (const d of plan.degraded) lines.push(`${nameOf(d.id)} ${turningOn ? 'is on at once, and one thing more' : 'loses something'}: ${d.lines.join(' ')}`);
  for (const b of plan.blocked) lines.push(b.why);
  return lines;
}

/** A plan with nothing to say: the one feature goes on or off, nothing else moves, nothing is lost and nothing is refused. */
export const planSaysNothing = (plan: FeaturePlan): boolean => planText(plan, true).length === 0;

/** What a change that failed says. A password step the person cancelled says nothing: api.ts throws its first refusal again, which is the question, not an answer. */
export const failText = (e: unknown): string => ((e as { stepUp?: boolean }).stepUp === true ? '' : e instanceof Error ? e.message : String(e));

/**
 * One change of the features, for the Features block and for the row of a feature that is off (Row.tsx): the server's plan first, then the
 * confirmation. `ask(id, turnOn, true)` is the switch of a row: a plan with nothing to say is applied at once, any other waits to be confirmed.
 */
export function useFeatureChange(): { pending: { feature: string; ask: string[]; plan: FeaturePlan } | null; say: string; busy: boolean; ask(id: string, turnOn: boolean, atOnce?: boolean): void; confirm(): void; cancel(): void } {
  const off = useStore((s) => s.features);
  const [pending, setPending] = useState<{ feature: string; ask: string[]; plan: FeaturePlan } | null>(null);
  const [say, setSay] = useState('');
  const [busy, setBusy] = useState(false);
  const failed = (e: unknown): void => setSay(failText(e));
  const apply = (change: { feature: string; ask: string[]; plan: FeaturePlan }): Promise<void> =>
    api.applyFeatures(change.ask, change.plan.off).then(() => {
      setSay(`${nameOf(change.feature)} is ${off.includes(change.feature) ? 'on' : 'off'}.`);
      setPending(null);
    });

  const ask = (id: string, turnOn: boolean, atOnce = false): void => {
    if (busy) return;
    const next = turnOn ? off.filter((x) => x !== id) : [...off, id];
    setBusy(true);
    api
      .planFeatures(next)
      .then((plan) => (atOnce && planSaysNothing(plan) ? apply({ feature: id, ask: next, plan }) : setPending({ feature: id, ask: next, plan })))
      .catch(failed)
      .finally(() => setBusy(false));
  };
  const confirm = (): void => {
    if (pending === null || busy) return;
    setBusy(true);
    apply(pending)
      .catch(failed)
      .finally(() => setBusy(false));
  };
  return { pending, say, busy, ask, confirm, cancel: () => setPending(null) };
}

/** The plan of a change that waits: what it would do, the key that does it and the key that leaves it. */
export function FeaturePlanBox({ plan, turnOn, name, busy, onConfirm, onCancel }: { plan: FeaturePlan; turnOn: boolean; name: string; busy: boolean; onConfirm(): void; onCancel(): void }): ReactElement {
  return (
    <div className="feat-plan" role="group" aria-label={`Plan for ${name}`}>
      {planText(plan, turnOn).map((line) => (
        <p key={line}>{line}</p>
      ))}
      <Button type="button" data-kind="primary" aria-disabled={busy || plan.blocked.length > 0 || undefined} onClick={() => plan.blocked.length === 0 && onConfirm()}>
        {turnOn ? 'Turn on' : 'Turn off'}
      </Button>
      <Button type="button" data-kind="quiet" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

export function FeaturesBlock(): ReactElement {
  const id = useId();
  const off = useStore((s) => s.features);
  const { pending, say, busy, ask, confirm, cancel } = useFeatureChange();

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
                    <Switch id={`${id}-${feature.id}`} role="switch" checked={!isOff} aria-describedby={`${id}-${feature.id}-about`} onChange={() => ask(feature.id, isOff)} />
                    <label htmlFor={`${id}-${feature.id}`} className="feat-name">
                      {nameOf(feature.id)}
                    </label>
                    <span className="hint" id={`${id}-${feature.id}-about`}>
                      {feature.about}
                    </span>
                    {needs.length > 0 && <Badge data-tone="quiet">needs {needs.join(', ')}</Badge>}
                    {usedBy.length > 0 && <Badge data-tone="quiet">used by {usedBy.join(', ')}</Badge>}
                    {pending?.feature === feature.id && <FeaturePlanBox plan={pending.plan} turnOn={isOff} name={nameOf(feature.id)} busy={busy} onConfirm={confirm} onCancel={cancel} />}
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
