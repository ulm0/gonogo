/** Room view: the two keys Simple and Full, in the Layout popover and in Settings. The choice is the room's, for every browser. */
import type { ReactElement } from 'react';
import type { PageMode } from '../shared/protocol.js';
import * as api from './api.js';
import { useStore } from './store.js';
import { useRun } from './WallView.js';
import { Button } from '@/ui/button.js';

const MODES: ReadonlyArray<{ mode: PageMode; label: string }> = [
  { mode: 'simple', label: 'Simple' },
  { mode: 'full', label: 'Full' },
];

export function RoomViewKeys(): ReactElement {
  const now = useStore((s) => s.pageMode);
  const arranged = useStore((s) => s.room.layout !== null);
  const { busy, error, run } = useRun();
  return (
    <>
      <span className="lay-modes" role="group" aria-label="Room view">
        {MODES.map(({ mode, label }) => (
          <Button key={mode} type="button" aria-pressed={now === mode} data-kind={now === mode ? 'primary' : 'quiet'} aria-disabled={busy || undefined} onClick={() => now !== mode && run(() => api.setPageMode(mode))}>
            {label}
          </Button>
        ))}
      </span>
      {arranged && <p className="hint">This room has its own arrangement, made with Edit room, and that is what shows. Simple needs the default one: reset it in Edit room.</p>}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
