/** Layout: the popover that is the first thing Edit room offers (docs/ui-semantic.md, "Edit room"): Simple or Full and, in Full, three densities, Strip / Panel / Hidden for each panel, and the seats. The grid editor is one key in it. */
import type { ReactElement } from 'react';
import * as api from './api.js';
import { EditRoomKey } from './EditRoomKey.js';
import { Pop } from './Pop.js';
import { RoomViewKeys } from './RoomViewKeys.js';
import { DENSITIES, densityOf, PANELS, setRoomPrefs, useRoomPrefs } from './roomPrefs.js';
import type { Density, PanelMode } from './roomPrefs.js';
import { useSimple, useStore } from './store.js';
import { useRun } from './WallView.js';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/ui/button.js';

const DENSITY_TEXT: Readonly<Record<Density, { name: string; line: string }>> = {
  focus: { name: 'Focus', line: 'Agents and the terminal; the clock is the only chip.' },
  standard: { name: 'Standard', line: 'A status strip, the agents and the terminal.' },
  full: { name: 'Full wall', line: 'Every panel as a box, as before.' },
};
const MODES: ReadonlyArray<{ mode: PanelMode; label: string }> = [
  { mode: 'strip', label: 'Strip' },
  { mode: 'panel', label: 'Panel' },
  { mode: 'hidden', label: 'Hidden' },
];

/** The way back from the full room in one press. Not for a room with an arrangement of its own: that is what it shows. */
function SimpleViewKey(): ReactElement | null {
  const shows = useStore((s) => s.room.layout === null && !s.editingRoom && s.pageMode === 'full');
  const { busy, error, run } = useRun();
  if (!shows) return null;
  return (
    <>
      <Button type="button" data-kind="plain" title="For everyone in this room" aria-disabled={busy || undefined} onClick={() => run(() => api.setPageMode('simple').then(() => scrollTo(0, 0)))}>
        {/* a phone's row has room for the first word */}
        <span>Simple<span className="max-[699px]:sr-only"> view</span></span>
      </Button>
      {error !== null && (
        <span className="hint" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

/** `phone`: no grid editor there, it needs a wide page. */
export function LayoutPop({ phone = false }: { phone?: boolean }): ReactElement {
  const panels = useRoomPrefs((s) => s.panels);
  const seats = useRoomPrefs((s) => s.seats);
  const density = densityOf(panels);
  const simple = useSimple();
  return (
    <>
      <SimpleViewKey />
      <Pop label={<>Layout <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" aria-hidden="true" /></>} name="Layout of the room" align="end" className="lay-layout">
        {(close) => (
          <div className="lay-layout-pop">
            <div className="lay-pop-head">
              <b>Layout</b>
              <Button type="button" data-kind="quiet" onClick={close}>
                Close
              </Button>
            </div>
            <p className="label">Room view</p>
            <p className="hint">For everyone in this room.</p>
            <RoomViewKeys />
            {simple ? (
              <p className="hint">Full shows every panel and lets you arrange them.</p>
            ) : (
              <>
                <p className="label">Density</p>
                <div className="lay-densities" role="group" aria-label="Density">
                  {(Object.keys(DENSITIES) as Density[]).map((d) => (
                    <Button key={d} type="button" className="lay-density" aria-pressed={density === d} data-kind={density === d ? 'primary' : undefined} onClick={() => setRoomPrefs((s) => ({ ...s, panels: { ...DENSITIES[d] } }))}>
                      <span>{DENSITY_TEXT[d].name}</span>
                      <span className="hint">{DENSITY_TEXT[d].line}</span>
                    </Button>
                  ))}
                </div>
                <p className="label">Each panel</p>
                <ul className="lay-panel-modes">
                  {PANELS.map((p) => (
                    <li key={p.id}>
                      <span id={`lay-mode-${p.id}`}>{p.label}</span>
                      <span className="lay-modes" role="group" aria-labelledby={`lay-mode-${p.id}`}>
                        {MODES.map((m) => (
                          <Button key={m.mode} type="button" aria-pressed={panels[p.id] === m.mode} data-kind={panels[p.id] === m.mode ? 'primary' : 'quiet'} onClick={() => setRoomPrefs((s) => ({ ...s, panels: { ...s.panels, [p.id]: m.mode } }))}>
                            {m.label}
                          </Button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="label">Open positions</p>
                <span className="lay-modes" role="group" aria-label="Open positions">
                  <Button type="button" aria-pressed={seats === 'row'} data-kind={seats === 'row' ? 'primary' : 'quiet'} onClick={() => setRoomPrefs((s) => ({ ...s, seats: 'row' }))}>
                    One row
                  </Button>
                  <Button type="button" aria-pressed={seats === 'tiles'} data-kind={seats === 'tiles' ? 'primary' : 'quiet'} onClick={() => setRoomPrefs((s) => ({ ...s, seats: 'tiles' }))}>
                    A tile each
                  </Button>
                </span>
                {!phone && <EditRoomKey />}
                <p className="hint">Density, panels and open positions are kept in this browser. Edit room arranges every block by hand and is saved for the room.</p>
              </>
            )}
          </div>
        )}
      </Pop>
    </>
  );
}
