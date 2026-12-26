/** The rest of an explanation in a row of Settings: a row leads with one sentence, and what else there is to know is folded under it. */
import type { ReactElement, ReactNode } from 'react';
import './settings-form.css';

export function More({ about, children }: { about: string; children: ReactNode }): ReactElement {
  return (
    <details className="rules-fold">
      <summary className="hint">More about {about}</summary>
      <p className="hint set-text">{children}</p>
    </details>
  );
}
