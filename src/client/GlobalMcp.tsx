import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { GlobalMcpView } from '../shared/protocol.js';
import * as api from './api.js';
import { Switch } from '@/ui/checkbox.js';
import { Badge } from '@/ui/badge.js';
import { More } from './SettingsMore.js';
import './settings-form.css';

/**
 * Settings, Agents: Your own MCP servers, the ones of `claude mcp add --scope user`, and whether the agents of this room get them (docs/features/global-mcp.md).
 * Names, types and addresses only. Turning a switch on asks for the password. `onSaved` is called after each change the server took.
 */
export function GlobalMcpBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [view, setView] = useState<GlobalMcpView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.globalMcp().then((found) => live && setView(found), (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);
  const change = (patch: { host?: boolean; cleanRoom?: boolean }): void => {
    setProblem(null);
    api.setGlobalMcp(patch).then((next) => (setView(next), onSaved?.()), (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Your own MCP servers
      </h2>
      <p className="hint set-text">
        The servers you added with <code>claude mcp add --scope user</code>, read at each start of an agent.
      </p>
      {view !== null && (
        <>
          <div className="set-form set-wide">
            <label className="staff-check">
              <Switch role="switch" checked={view.host} onChange={(event) => change({ host: event.target.checked })} />
              Include them for the agents of this room
            </label>
            <label className="staff-check">
              <Switch role="switch" checked={view.cleanRoom} onChange={(event) => change({ cleanRoom: event.target.checked })} />
              Include them for agents in a sandbox too
            </label>
            <p className="hint">Off for a sandbox by default: a server of your own can carry a header or a token into the container. Turning either on asks for your password.</p>
          </div>
          <p className="label">{view.source}</p>
          {view.servers.length === 0 ? (
            <p className="hint set-text">None found. A server in a file that cannot be read, or with a field a server under Tools and skills does not have, is skipped (the log says which).</p>
          ) : (
            <ul className="set-list rules-items">
              {view.servers.map((s) => (
                <li key={s.name}>
                  <span>
                    <span className="rules-call">{s.name}</span>{' '}
                    <Badge data-tone="quiet">
                      {s.type} · {s.target === '' ? 'no address' : s.target}
                    </Badge>
                    {s.overriddenBy === 'room' && <span className="hint"> replaced by a server of the same name under Tools and skills</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <More about="how they are added">
            They are put under the servers of Tools and skills and under the agent&apos;s own: with the same name, the later one wins. An agent can switch one off under Tools and skills in the agent&apos;s Edit form. Only the name, type and address are shown here, never an argument, a header or a value.
          </More>
        </>
      )}
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
