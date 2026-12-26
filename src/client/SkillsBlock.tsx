/**
 * Settings, Agents: Skills registry. The skill folders of the room and of each agent in one place: which the room gives every Claude Code agent, which an agent has
 * of its own, and who switched a room skill off. A skill is a folder on the machine with a SKILL.md; gonogo links it into the agent's session and never copies or
 * fetches it. "Add from the list" shows how to get a checked one (a line you run yourself). Adding and removing a room skill is the storage of the row Tools and
 * skills (it asks for the password); an agent's own skills are changed under Tools and skills in the agent's Edit form.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactElement } from 'react';
import type { PayloadDefaults } from '../shared/protocol.js';
import * as api from './api.js';
import { Item } from './PayloadDefaults.js';
import { RegistryPicker } from './RegistryPicker.js';
import { skillRows } from './registry.js';
import { openEdit, useStore } from './store.js';
import { useRun } from './WallView.js';
import { Input } from '@/ui/input.js';
import { Button } from '@/ui/button.js';
import { More } from './SettingsMore.js';
import './settings-form.css';

/** `onSaved` is called after each change the server took, so that the row can say its new value. */
export function SkillsBlock({ onSaved }: { onSaved?(): void }): ReactElement {
  const id = useId();
  const agents = useStore((s) => s.agents);
  const [defaults, setDefaults] = useState<PayloadDefaults | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [folder, setFolder] = useState('');
  const add = useRun();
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
  const rows = skillRows(defaults?.skills ?? [], Object.values(agents));
  const ownOnly = rows.filter((r) => !r.room);
  return (
    <section className="module rules-block" aria-labelledby={`${id}-title`}>
      <h2 className="label" id={`${id}-title`}>
        Skills registry
      </h2>
      <p className="hint set-text">A skill is a folder with a SKILL.md that Claude Code loads for one session. gonogo links the folder: it never copies or downloads one.</p>
      {problem !== null && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {defaults !== null && (
        <>
          <h3 className="label">Skills of the room</h3>
          {defaults.skills.length === 0 ? (
            <p className="hint">None. Add a folder below, or get one from the list.</p>
          ) : (
            <ul className="set-list rules-items">
              {defaults.skills.map((s) => {
                const row = rows.find((r) => r.name === s.name);
                return (
                  <Item key={s.name} name={s.name} chip="room" detail={s.path} remove={() => api.removeDefaultSkill(s.name)} onSaved={saved}>
                    <p className="hint skills-use">
                      {row === undefined || row.gets.length === 0 ? 'No agent gets it now.' : `Reaches ${row.gets.join(', ')}.`}
                      {row !== undefined && row.own.length > 0 ? ` Replaced by their own for ${row.own.join(', ')}.` : ''}
                      {row !== undefined && row.off.length > 0 ? ` Switched off by ${row.off.join(', ')}.` : ''}
                    </p>
                  </Item>
                );
              })}
            </ul>
          )}
          <div className="set-form set-wide">
            <div className="set-field">
              <label htmlFor={`${id}-folder`} className="label">
                Skill folder
              </label>
              <Input id={`${id}-folder`} type="text" value={folder} placeholder="/Users/you/skills/my-skill" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setFolder(event.target.value)} />
            </div>
            <div className="set-keys">
              <Button
                type="button"
                aria-disabled={folder.trim() === '' || add.busy || undefined}
                onClick={() =>
                  folder.trim() !== '' &&
                  !add.busy &&
                  add.run(async () => {
                    saved(await api.addDefaultSkill(folder.trim()));
                    setFolder('');
                  })
                }
              >
                Add folder
              </Button>
            </div>
            {add.error !== null && (
              <p className="error" role="alert">
                {add.error}
              </p>
            )}
            <RegistryPicker payload="all" only="skill" has={() => false} onAdd={() => undefined} />
          </div>
          <h3 className="label">Skills of one agent</h3>
          {ownOnly.length === 0 ? (
            <p className="hint">No agent has a skill of its own that is not the room&apos;s.</p>
          ) : (
            <ul className="set-list rules-items">
              {ownOnly.map((r) => (
                <li key={r.name}>
                  <span>
                    <span className="rules-call">{r.name}</span> <span className="hint">{r.paths.join(', ')}</span>
                  </span>
                  <span className="set-keys">
                    {r.own.map((name) => (
                      <Button key={name} type="button" data-kind="quiet" aria-label={`Edit ${name} to change its skills`} onClick={() => openEdit(name)}>
                        {name}: Edit
                      </Button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <More about="who gets a skill">
            The skills of the room go to every Claude Code agent that is not in a sandbox, at its next start; other engines take no skills. An agent can have skills of its own (Tools and skills in the agent&apos;s Edit form) and can switch a skill of the room off. An edit to a skill shows at the next start.
          </More>
        </>
      )}
    </section>
  );
}
