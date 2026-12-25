/** The toolbar over the terminal (docs/ui-semantic.md, "The console panel and its terminal"): Copy (four ways), Find, Expand and, under ⋯, the size of the letters, Latest and Full screen; Select on a phone. */
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Pop } from './Pop.js';
import { BackToRoom } from './BackToRoom.js';
import { Dialog, DialogContent, DialogTitle } from '@/ui/dialog.js';
import { setRoomPrefs, useRoomPrefs } from './roomPrefs.js';
import { panes } from './TerminalPane.js';
import { copyText } from './uplink.js';
import { Input } from '@/ui/input.js';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, ArrowDown02Icon, ArrowUp01Icon, MoreHorizontalIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/ui/button.js';

const COPIES: ReadonlyArray<{ mode: 'selection' | 'last' | 'screen' | 'all'; label: string }> = [
  { mode: 'selection', label: 'Selection' },
  { mode: 'last', label: 'Last answer' },
  { mode: 'screen', label: 'The screen' },
  { mode: 'all', label: 'All scrollback' },
];

/** `expand` false: a page with nothing to put aside for the terminal has no Expand key. */
export function TerminalBar({ phone = false, expand = true }: { phone?: boolean; expand?: boolean }): ReactElement {
  const expanded = useRoomPrefs((s) => s.expanded);
  const [said, setSaid] = useState('');
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [selectText, setSelectText] = useState<string | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  const [full, setFull] = useState(false);
  // the panel that holds the toolbar and the terminal is what goes full screen, so the way back is on the screen
  useEffect(() => {
    const change = (): void => {
      setFull(document.fullscreenElement !== null && document.fullscreenElement === box.current?.parentElement);
      setTimeout(() => panes.current?.refit(), 200);
    };
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  const tools = (): NonNullable<typeof panes.current> | null => panes.current;
  const copy = (mode: 'selection' | 'last' | 'screen' | 'all'): void => {
    const text = tools()?.text(mode) ?? '';
    if (text === '') {
      setSaid(mode === 'selection' ? 'Nothing is selected.' : 'Nothing to copy.');
      return;
    }
    void copyText(text).then((ok) => setSaid(ok ? `Copied ${text.split('\n').length} lines.` : 'The browser refused the copy: use Select.'));
  };
  const toggle = (): void => {
    setRoomPrefs((s) => ({ ...s, expanded: !s.expanded }));
    // the terminal changes size: fit it after the layout has moved, not before
    setTimeout(() => tools()?.refit(), 200);
  };
  const find = (backwards: boolean): void => setSaid(tools()?.find(query, backwards) === true ? '' : 'Not found.');
  return (
    <div className="lay-termbar" role="toolbar" aria-label="Terminal" ref={box}>
      <span className="lay-termbar-title">Terminal</span>
      <span className="grow" />
      <Pop label={<>Copy <HugeiconsIcon icon={ArrowDown01Icon} className="size-3.5" aria-hidden="true" /></>} name="Copy" kind="plain" align="end">
        {(close) => (
          <div className="flex flex-col gap-1" role="group" aria-label="Copy">
            {COPIES.map((c) => (
              <Button
                key={c.mode}
                type="button"
                className="w-full justify-start text-left"
                data-kind="quiet"
                onClick={() => {
                  copy(c.mode);
                  close();
                }}
              >
                {c.label}
              </Button>
            ))}
          </div>
        )}
      </Pop>
      {!phone && (
        <Button type="button" data-kind="plain" aria-pressed={finding} onClick={() => setFinding(!finding)}>
          Find
        </Button>
      )}
      {phone && (
        <Button type="button" data-kind="plain" onClick={() => setSelectText(tools()?.text('tail') ?? '')}>
          Select
        </Button>
      )}
      {!expand ? null : expanded ? (
        <BackToRoom className="" onClick={() => toggle()} />
      ) : (
        <Button type="button" data-kind="plain" onClick={() => toggle()}>
          Expand
        </Button>
      )}
      <Pop label={<HugeiconsIcon icon={MoreHorizontalIcon} className="size-4" aria-hidden="true" />} name="More terminal keys" kind="plain" align="end">
        {(close) => (
          <div className="flex flex-col gap-1" role="group" aria-label="More terminal keys">
            <span className="lay-modes">
              <Button type="button" data-kind="quiet" aria-label="Smaller letters" onClick={() => tools()?.fontSize(-1)}>
                A−
              </Button>
              <Button type="button" data-kind="quiet" aria-label="Larger letters" onClick={() => tools()?.fontSize(1)}>
                A+
              </Button>
            </span>
            <Button
              type="button"
              className="w-full justify-start text-left"
              data-kind="quiet"
              onClick={() => {
                tools()?.latest();
                close();
              }}
            >
              <HugeiconsIcon icon={ArrowDown02Icon} className="size-3.5" aria-hidden="true" /> Latest
            </Button>
            {phone && (
              <Button
                type="button"
                className="w-full justify-start text-left"
                data-kind="quiet"
                onClick={() => {
                  setFinding(true);
                  close();
                }}
              >
                Find
              </Button>
            )}
            {!phone && (
              <Button
                type="button"
                className="w-full justify-start text-left"
                data-kind="quiet"
                onClick={() => {
                  void (document.fullscreenElement !== null ? document.exitFullscreen() : box.current?.parentElement?.requestFullscreen());
                  close();
                }}
              >
                {full ? 'Leave full screen' : 'Full screen'}
              </Button>
            )}
          </div>
        )}
      </Pop>
      {finding && (
        <form
          className="lay-find"
          onSubmit={(e) => {
            e.preventDefault();
            find(false);
          }}
        >
          <Input aria-label="Find in the terminal" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find…" />
          <Button type="button" data-kind="quiet" aria-label="Previous match" onClick={() => find(true)}>
            <HugeiconsIcon icon={ArrowUp01Icon} className="size-4" aria-hidden="true" />
          </Button>
          <Button type="submit" data-kind="quiet" aria-label="Next match">
            <HugeiconsIcon icon={ArrowDown01Icon} className="size-4" aria-hidden="true" />
          </Button>
        </form>
      )}
      {said !== '' && (
        <span className="hint" role="status">
          {said}
        </span>
      )}
      <Dialog open={selectText !== null} onOpenChange={(open) => !open && setSelectText(null)}>
        <DialogContent className="lay-select module top-3 right-3 bottom-3 left-3 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col gap-2 p-3 sm:max-w-none" aria-label="Select text" aria-describedby={undefined}>
          <div className="lay-pop-head">
            <DialogTitle asChild>
              <b>Last 300 lines</b>
            </DialogTitle>
            <Button type="button" data-kind="quiet" onClick={() => setSelectText(null)}>
              Close
            </Button>
          </div>
          <pre tabIndex={0} className="m-0 flex-1 overflow-auto text-[13px] whitespace-pre-wrap select-text wrap-anywhere">
            {selectText}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
