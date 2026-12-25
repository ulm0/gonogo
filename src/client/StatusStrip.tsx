/**
 * The status strip (docs/ui-semantic.md, "The wall"): the five panels of the wall as one row of keys, each showing its main value and opening its panel as a popover. A panel set to
 * "Panel" in Layout is shown as a box under the strip instead, and one set to "Hidden" is not shown. The panels are the wall's own components, so what opens is what the wall has.
 */
import { useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import * as api from './api.js';
import { dockChipName, dockChipText } from './dockChip.js';
import { Pop } from './Pop.js';
import { DOCKING_ROW, openRules } from './rulesTarget.js';
import { leftStopped, needingYou } from './room.js';
import { useSeats } from './RoomView.js';
import { activityText, chipHasState, currentMission, fuelValue, leftStoppedText, legendOf, missionText, pollWord } from './wall.js';
import { GLOSS } from './wording.js';
import { PANELS, useRoomPrefs } from './roomPrefs.js';
import type { PanelId } from './roomPrefs.js';
import { showRules, useFeature, useNow, useSimple, useStore } from './store.js';
import { MaxQ, Mission, Propellant, Sequence, TMinus, useRun } from './WallView.js';
import { Button } from '@/ui/button.js';

const BLOCK: Readonly<Record<PanelId, () => ReactElement>> = { mission: Mission, sequence: Sequence, tminus: TMinus, maxq: MaxQ, propellant: Propellant };

/** What each chip says: one value; and whether it has something to say, which decides if Simple shows it. */
function useValues(): { values: Record<PanelId, string>; says: (id: PanelId) => boolean } {
  const activity = useStore((s) => s.activity);
  const missions = useStore((s) => s.missions);
  const agents = useStore((s) => s.agents);
  const order = useStore((s) => s.order);
  const poll = useStore((s) => s.poll);
  const governor = useStore((s) => s.governor);
  const fuel = useStore((s) => s.propellant.room);
  const cost = useStore((s) => s.propellant.cost.room);
  const now = useNow();
  const boss = order.find((name) => Object.hasOwn(agents, name) && agents[name].boss) ?? null;
  const mission = useMemo(() => currentMission(missions, activity, boss), [missions, activity, boss]);
  const values = {
    mission: missionText(mission, now),
    sequence: activityText(needingYou(Object.values(agents)).length, governor.working),
    tminus: `Poll: ${pollWord(poll).word}`,
    maxq: `Agents at once: ${governor.limit === null ? 'no limit' : `${governor.working} of ${governor.limit}`}`,
    propellant: `Budget: ${fuelValue(fuel, cost)}`,
  };
  return { values, says: (id) => chipHasState(id, { poll, governor, fuel, cost }) };
}

/** The plain meaning of each codename on the strip, on hover and as the key's description. */
const TITLES: Partial<Record<PanelId, string>> = { tminus: GLOSS.poll, maxq: GLOSS.maxq, propellant: GLOSS.propellant };

/** A readout: the name of the panel quiet, its value in ink ("POLL: STANDBY"); a value with no name ("No mission") is all value. */
function Readout({ text }: { text: string }): ReactElement {
  const at = text.indexOf(': ');
  if (at < 0) return <span className="text-foreground">{text}</span>;
  return (
    <>
      <span className="text-muted-foreground">{text.slice(0, at + 1)}</span>
      <span className="font-semibold text-foreground">{text.slice(at + 2)}</span>
    </>
  );
}

/** One line for the agents that a restart of gonogo left stopped, with the key that starts them. Nothing while the room starts its agents again by itself. */
export function StoppedLine(): ReactElement | null {
  const { cells, legends } = useSeats();
  const left = leftStopped(cells.flatMap((c) => (c.type === 'agent' ? [c.agent] : [])));
  const some = left.length > 0;
  const [byHand, setByHand] = useState(false);
  const { busy, error, run } = useRun();
  useEffect(() => {
    if (!some) return;
    let live = true;
    api.startupSettings().then(
      (startup) => live && setByHand(startup.policy !== 'running'),
      () => live && setByHand(true),
    );
    return () => {
      live = false;
    };
  }, [some]);
  if (!some || !byHand) return null;
  const start = async (): Promise<void> => {
    const failed: string[] = [];
    // one after the other: many at once are a burst of processes
    for (const { name } of left) await api.restart(name).catch((e: unknown) => failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`));
    if (failed.length > 0) throw new Error(failed.join('. '));
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]" role="status">
      <span>{leftStoppedText(left.map((a) => legendOf(legends, a.name)))}</span>
      <Button type="button" data-kind="plain" aria-disabled={busy || undefined} onClick={() => !busy && run(start)}>
        {left.length === 1 ? 'Start it' : 'Start them'}
      </Button>
      {error !== null && <span className="error">{error}</span>}
    </div>
  );
}

export function StatusStrip({ phone }: { phone: boolean }): ReactElement | null {
  const panels = useRoomPrefs((s) => s.panels);
  const tminus = useFeature('tminus');
  const maxq = useFeature('maxq');
  const poll = useStore((s) => s.poll);
  const { values, says } = useValues();
  const simple = useSimple();
  const docks = useStore((s) => s.docking.docks);
  const dockText = dockChipText(docks, phone);
  const allowed = (id: PanelId): boolean => !(id === 'tminus' && !tminus) && !(id === 'maxq' && !maxq);
  // a poll or a static fire that is open is shown whatever the layout says: it asks for an answer
  const live = !pollWord(poll).ghost;
  // Simple has no boxes and does not ask the layout: a chip comes when it has something to say
  const chips = PANELS.filter((p) => (simple ? says(p.id) : panels[p.id] === 'strip' || (p.id === 'tminus' && panels[p.id] === 'hidden' && live)) && allowed(p.id));
  const boxes = simple ? [] : PANELS.filter((p) => panels[p.id] === 'panel' && allowed(p.id));
  const left = useStore((s) => leftStopped(Object.values(s.agents)).length > 0);
  if (chips.length === 0 && boxes.length === 0 && dockText === null && !left) return null;
  return (
    <section className="mx-6 mt-3 flex flex-col gap-3 max-[700px]:mx-3" aria-label="Status of the room" data-phone={phone || undefined}>
      <StoppedLine />
      {(chips.length > 0 || dockText !== null) && (
        <div className="flex flex-wrap gap-2">
          {chips.map((p) => {
            const Block = BLOCK[p.id];
            return (
              <Pop key={p.id} label={<Readout text={values[p.id]} />} name={values[p.id]} kind="readout" title={TITLES[p.id]} dialog={p.label} className="[&_.lay-pop]:w-[min(620px,calc(100vw-32px))] max-[700px]:[&_.lay-pop]:w-auto">
                {() => (
                  <div className="lay-block flex flex-col gap-2 [&_.wall-block]:w-full">
                    <Block />
                  </div>
                )}
              </Pop>
            );
          })}
          {dockText !== null && (
            <span className="lay-anchor">
              <Button type="button" className="dock-chip inline-flex items-center gap-1.5 data-[tone=amber]:border-[var(--you-key)] data-[tone=amber]:bg-accent" data-tone={docks.some((d) => d.status === 'down') ? 'amber' : undefined} aria-label={`${dockText}. ${dockChipName(docks)}`} onClick={() => { openRules(DOCKING_ROW.group, DOCKING_ROW.row); showRules(); }}>
                {docks.map((d) => <span key={d.id} className="led" data-on={d.status === 'ok'} data-kind={d.status === 'ok' ? 'idle' : d.status === 'down' ? 'needs' : 'stopped'} aria-hidden="true" />)}
                {dockText}
              </Button>
            </span>
          )}
        </div>
      )}
      {boxes.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] items-start gap-3">
          {boxes.map((p) => {
            const Block = BLOCK[p.id];
            return <Block key={p.id} />;
          })}
        </div>
      )}
    </section>
  );
}
