/**
 * Settings, Agents: Tools and skills (docs/payload-spec.md), the MCP servers every agent of the room gets (the skill folders are the row Skills registry). The
 * agent's own Tools and skills (in the agent's Edit form) can add to them, replace one by name, or switch one off, so the agent wins. The page is told what
 * each item is and never a value: a server is set whole and never read back, so to change one, set it again under its name. Every change asks for the password.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { PayloadDefaultServer, PayloadDefaults } from '../shared/protocol.js';
import * as api from './api.js';
import { asDefault } from './registry.js';
import { RegistryPicker } from './RegistryPicker.js';
import { useRun } from './WallView.js';
import { Input } from '@/ui/input.js';
import { Textarea } from '@/ui/textarea.js';
import { Badge } from '@/ui/badge.js';
import { Button } from '@/ui/button.js';
import { More } from './SettingsMore.js';
import './settings-form.css';

const SERVER_EXAMPLE = '{"command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/path"]}';

/** One line of an item: what it is at the left, the key that removes it at the right, and under them a line of its own when there is one (`children`). */
export function Item({ name, chip, detail, remove, onSaved, children }: { name: string; chip: string; detail: string; remove(): Promise<PayloadDefaults>; onSaved(next: PayloadDefaults): void; children?: ReactNode }): ReactElement {
  const { busy, error, run } = useRun();
  return (
    <li>
      <span>
        <span className="rules-call">{name}</span> <Badge data-tone="quiet">{chip}</Badge> <span className="hint">{detail}</span>
      </span>
      <Button type="button" data-kind="danger" aria-label={`Remove ${name}`} aria-disabled={busy || undefined} onClick={() => !busy && run(async () => onSaved(await remove()))}>
        Remove
      </Button>
      {children}
      {error !== null && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

/** What a server is, in words: where it points, how many arguments, and the names (never the values) of what it carries. */
export function serverDetail(s: PayloadDefaultServer): string {
  const carries = s.names.length === 0 ? '' : `, ${s.type === 'stdio' ? 'env' : 'headers'} ${s.names.join(', ')} (values not shown)`;
  return `${s.target}${s.type === 'stdio' ? `, ${s.args} argument${s.args === 1 ? '' : 's'}` : ''}${carries}`;
}

/** `onSaved` is called after each change the server took, so that the row can say its new value. */
export function PayloadDefaultsBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const [defaults, setDefaults] = useState<PayloadDefaults | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [config, setConfig] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const addServer = useRun();
  useEffect(() => {
    let live = true;
    api.payloadDefaults().then(
      (found) => live && setDefaults(found),
      (e: unknown) => live && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, []);
  const saved = (next: PayloadDefaults): void => {
    setDefaults(next);
    onSaved?.();
  };
  const saveServer = (): void => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(config);
    } catch {
      setParseError('Not JSON: write one server as an object.');
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      setParseError('Not JSON: write one server as an object.');
      return;
    }
    setParseError(null);
    addServer.run(async () => {
      saved(await api.setDefaultServer(name.trim(), parsed));
      setName('');
      setConfig('');
    });
  };
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Tools and skills
      </h2>
      <p className="hint set-text">MCP servers every agent of this room gets at its next start. A server is saved whole and never shown again: to change one, set it again under its name.</p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {defaults !== null && (
        <>
          {defaults.mcpServers.length === 0 ? (
            <p className="hint">None. Every agent has the gonogo tools and its own.</p>
          ) : (
            <ul className="set-list rules-items" aria-label="MCP servers of the room">
              {defaults.mcpServers.map((s) => (
                <Item key={s.name} name={s.name} chip={s.type} detail={serverDetail(s)} remove={() => api.removeDefaultServer(s.name)} onSaved={saved} />
              ))}
            </ul>
          )}
          <div className="set-form set-wide">
            <RegistryPicker
              payload="servers"
              only="mcp"
              has={(serverId) => defaults.mcpServers.some((x) => x.name === serverId)}
              onAdd={(entry) => {
                const filled = asDefault(entry);
                setName(filled.name);
                setConfig(filled.config);
                setParseError(null);
              }}
            />
            <div className="set-field">
              <label htmlFor={`${id}-name`} className="label">
                Server name
              </label>
              <Input id={`${id}-name`} type="text" value={name} placeholder="files" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="set-field">
              <label htmlFor={`${id}-config`} className="label">
                Server definition
              </label>
              <Textarea variant="field"
                id={`${id}-config`}
                className="staff-servers"
                value={config}
                placeholder={SERVER_EXAMPLE}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={parseError !== null || undefined}
                aria-describedby={`${id}-config-hint${parseError !== null ? ` ${id}-config-error` : ''}`}
                onChange={(event) => setConfig(event.target.value)}
              />
              <p className="hint" id={`${id}-config-hint`}>
                One JSON object, in the shape of Claude Code&apos;s mcp.json.
              </p>
              {parseError !== null && (
                <p className="error" id={`${id}-config-error`}>
                  {parseError}
                </p>
              )}
            </div>
            <div className="set-keys">
              <Button type="button" aria-disabled={name.trim() === '' || config.trim() === '' || addServer.busy || undefined} onClick={() => name.trim() !== '' && config.trim() !== '' && !addServer.busy && saveServer()}>
                Set server
              </Button>
            </div>
            {addServer.error !== null && (
              <p className="error" role="alert">
                {addServer.error}
              </p>
            )}
          </div>
          <p className="hint set-text">Skill folders (for Claude Code) are in Skills registry, in this group.</p>
          <More about="who gets these servers">
            The agent&apos;s own Tools and skills (in the agent&apos;s Edit form) win: a server of the same name replaces the room&apos;s, and the agent can switch any of them off. An agent in a sandbox gets none of these (a server&apos;s env and headers hold keys), and an engine that takes no tools and skills gets none. Values are saved in plain text on this machine (mode 0600).
          </More>
        </>
      )}
    </section>
  );
}
