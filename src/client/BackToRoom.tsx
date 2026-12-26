/** The one key back to the room: on every view that replaces it, on a phone's open console and on a console that has the room (Expand). */
import type { ReactElement } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { showRoom } from './store.js';
import { Button } from '@/ui/button.js';

/** `text`: the words on the key where "Room" alone would be one of several (Settings has a group and a title of that name). */
export function BackToRoom({ onClick = showRoom, className = 'loop-room', text = 'Room' }: { onClick?: () => void; className?: string; text?: string }): ReactElement {
  return (
    <Button type="button" className={className} data-kind="plain" aria-label="Back to the room" onClick={onClick}>
      <HugeiconsIcon icon={ArrowLeft01Icon} className="size-3.5" aria-hidden="true" />
      {text}
    </Button>
  );
}
