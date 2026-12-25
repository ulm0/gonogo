/**
 * Help, over any screen: how to start, and what the words of the page mean (docs/guide/glossary.md, so the page and the docs have one text).
 * The "?" key of the top bar, the ⋯ menu, the Jump panel and Get started open it. Esc or Close shuts it and gives the keyboard back.
 */
import { useLayoutEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import glossary from '../../docs/guide/glossary.md?raw';
import { DOCS_URL } from '../shared/protocol.js';
import { glossaryOf } from './help.js';
import type { HelpWord } from './help.js';
import { focusOpener } from './Pop.js';
import { Dialog, DialogContent, DialogTitle } from '@/ui/dialog.js';
import './patch.css';
import { Button } from '@/ui/button.js';

const [FIRST, ...OTHERS] = glossaryOf(glossary);

function Words({ words }: { words: readonly HelpWord[] }): ReactElement {
  return (
    <dl className="m-0 grid grid-cols-[minmax(96px,150px)_1fr] gap-x-4 gap-y-2.5 max-[699px]:grid-cols-1 max-[699px]:gap-y-1">
      {words.map((w) => (
        <div key={w.word} className="contents">
          <dt className="font-semibold max-[699px]:mt-1.5">{w.word}</dt>
          <dd className="m-0">
            {w.meaning}
            {w.old !== '' && <span className="text-muted-foreground">{` Was: ${w.old}.`}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HelpDialog({ open, onClose }: { open: boolean; onClose(): void }): ReactElement {
  const back = useRef<HTMLElement | null>(null);
  // a layout effect: it runs before the dialog takes the focus, so it still sees the opener
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement) back.current = document.activeElement;
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="patch help-dialog module top-[10vh] flex max-h-[min(80vh,640px)] w-[min(640px,calc(100vw-24px))] max-w-none translate-y-0 flex-col gap-2.5 p-3.5 text-foreground sm:max-w-none max-[699px]:top-3 max-[699px]:max-h-[calc(100dvh-24px)]"
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          focusOpener(back.current);
        }}
      >
        <div className="patch-head">
          <DialogTitle className="label patch-title leading-normal">Help</DialogTitle>
          {/* a touch screen has no Esc */}
          <Button type="button" data-kind="quiet" onClick={onClose}>
            Close
          </Button>
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-1 text-sm" role="region" aria-label="Help" tabIndex={0}>
          <h2 className="m-0 text-base font-semibold">How to start</h2>
          <ol className="m-0 flex flex-col gap-1.5 pl-5">
            <li>Type what you want built in the Brief box and press Enter. FLIGHT, the lead agent, takes it and hands out the work.</li>
            <li>When something waits for you, the Messages key shows a number. Open it and answer.</li>
            <li>Cmd+K or Ctrl+K jumps to any agent, view or action. Cmd+B or Ctrl+B writes to FLIGHT from any screen. Inside a terminal the Ctrl keys go to the agent.</li>
          </ol>
          <h2 className="m-0 text-base font-semibold">What the words mean</h2>
          <Words words={FIRST?.words ?? []} />
          {OTHERS.map((group) => (
            <details key={group.title}>
              <Button asChild><summary data-kind="plain">
                {group.title}
              </summary></Button>
              <div className="pt-2.5">
                <Words words={group.words} />
              </div>
            </details>
          ))}
        </div>
        <Button asChild><a className="flex-none self-start" data-kind="plain" href={DOCS_URL} target="_blank" rel="noreferrer noopener">
          Read the docs (opens the website)
        </a></Button>
      </DialogContent>
    </Dialog>
  );
}
