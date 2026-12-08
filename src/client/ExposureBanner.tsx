/** The insecure-setup banner under the top bar: what is open in this install, how to close it, and a Dismiss for each (for good: the server remembers). Nothing when there is nothing to say. */
import { useCallback, useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { ExposureFindingView } from '../shared/protocol.js';
import * as api from './api.js';
import { BANNER_ROWS, bannerFindings, bannerTitle, bannerTone, EXPOSURE_REFRESH, EXPOSURE_SEEN_KEY, folded, readSeen, seenText, SEVERITY_WORDS } from './exposureModel.js';
import { readStored, writeStored } from './store.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';

function Row({ finding, busy, onDismiss }: { finding: ExposureFindingView; busy: boolean; onDismiss: () => void }): ReactElement {
  return (
    <li className="exposure-row">
      <Badge data-tone={finding.severity === 'high' ? 'nogo' : 'amber'}>
        {SEVERITY_WORDS[finding.severity]}
      </Badge>
      <div className="exposure-text">
        <p>{finding.text}</p>
        <p className="hint">{finding.fix}</p>
      </div>
      <Button type="button" data-kind="quiet" aria-label={`Dismiss: ${finding.text}`} aria-disabled={busy || undefined} onClick={onDismiss}>
        Dismiss
      </Button>
    </li>
  );
}

export function ExposureBanner(): ReactElement | null {
  const titleId = useId();
  const [list, setList] = useState<ExposureFindingView[]>([]);
  const [busy, setBusy] = useState(false);
  // what was seen before this page opened: the list shown now is in full once, and folded from the next visit on
  const [seen] = useState(() => readSeen(readStored(EXPOSURE_SEEN_KEY)));
  const [unfolded, setUnfolded] = useState(false);
  useEffect(() => {
    if (list.length > 0) writeStored(EXPOSURE_SEEN_KEY, seenText(seen, list));
  }, [list, seen]);
  const load = useCallback((): void => {
    void api.exposureFindings().then((found) => setList(found === null ? [] : bannerFindings(found)));
  }, []);
  useEffect(() => {
    load();
    // a change in Flight Rules (any write of this page) or coming back to the tab can change what is open
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = (): void => {
      clearTimeout(timer);
      timer = setTimeout(load, 800);
    };
    window.addEventListener(EXPOSURE_REFRESH, soon);
    window.addEventListener('focus', soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(EXPOSURE_REFRESH, soon);
      window.removeEventListener('focus', soon);
    };
  }, [load]);
  const dismiss = async (ids: string[]): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      for (const id of ids) await api.dismissExposure(id);
    } catch {
      // the list is read again below: what is still open stays shown
    } finally {
      setBusy(false);
      load();
    }
  };
  if (list.length === 0) return null;
  if (!unfolded && folded(list, seen)) {
    return (
      <aside className="exposure-banner exposure-strip flood" data-tone="lit" aria-labelledby={titleId}>
        <Badge data-tone="quiet">{SEVERITY_WORDS.info}</Badge>
        <strong id={titleId} className="exposure-strip-text">
          {list.length === 1 ? list[0]?.text : bannerTitle(list.length)}
        </strong>
        <Button type="button" data-kind="plain" aria-expanded={false} onClick={() => setUnfolded(true)}>
          Show
        </Button>
      </aside>
    );
  }
  const first = list.slice(0, BANNER_ROWS);
  const rest = list.slice(BANNER_ROWS);
  return (
    <aside className="exposure-banner flood" data-tone={bannerTone(list)} aria-labelledby={titleId}>
      <div className="exposure-head">
        <strong id={titleId}>{bannerTitle(list.length)}</strong>
        {list.length > 1 && (
          <Button type="button" data-kind="quiet" aria-disabled={busy || undefined} onClick={() => void dismiss(list.map((f) => f.id))}>
            Dismiss all
          </Button>
        )}
      </div>
      <ul className="exposure-list">
        {first.map((f) => (
          <Row key={f.id} finding={f} busy={busy} onDismiss={() => void dismiss([f.id])} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="exposure-more">
          <Button asChild><summary data-kind="quiet">
            {rest.length} more
          </summary></Button>
          <ul className="exposure-list">
            {rest.map((f) => (
              <Row key={f.id} finding={f} busy={busy} onDismiss={() => void dismiss([f.id])} />
            ))}
          </ul>
        </details>
      )}
    </aside>
  );
}
