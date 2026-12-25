/** A setting as a row (docs/ui-semantic.md, "Flight Rules"): its name, what it is now, and Edit ▾ that opens the existing block in place. */
import { useEffect, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/ui/button.js';

/** What a setting is now: asked once when the row is shown; null while it is on its way, 'unknown' if the answer failed. `on` false: its feature is off and its route answers 404, so it is not asked. */
export function useValue(ask: () => Promise<string>, on = true): string | null {
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    ask().then(
      (v) => live && setValue(v),
      () => live && setValue('unknown'),
    );
    return () => {
      live = false;
    };
    // asked once: the block inside says the new value when it is saved
    // eslint-disable-lay-line react-hooks/exhaustive-deps
  }, [on]);
  return on ? value : 'off';
}

export function Row({ name, now, children }: { name: string; now: string | null; children: ReactNode }): ReactElement {
  return (
    <details className="lay-row">
      <summary>
        <span className="lay-row-name">{name}</span>
        <span className="lay-row-now">{now ?? '…'}</span>
        <Button asChild><span className="lay-row-edit" data-kind="quiet" aria-hidden="true">
          Edit <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" aria-hidden="true" />
        </span></Button>
      </summary>
      <div className="lay-row-body">{children}</div>
    </details>
  );
}
