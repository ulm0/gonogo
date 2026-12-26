/** What three closed rows of Settings say now, from the answers of the server (Rules.tsx draws them); the others are in agentRowText.ts, settingsBlocksModel.ts and accountModel.ts. */
import type { ReliefRules, SemanticView } from '../shared/protocol.js';

const count = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

export const skillsText = (n: number): string => (n === 0 ? 'no skills' : count(n, 'skill'));

export const semanticText = (v: Pick<SemanticView, 'configured' | 'mode' | 'model'>): string => (v.configured ? `${v.mode}, ${v.model}` : 'not set up');

/** An older server sends no rules: every hire is then asked for. */
export const hireText = (rules: ReliefRules | undefined): string => (rules?.autoApprove === true ? `by rule, at most ${rules.maxCrew}` : 'asks you each time');

/** The most characters of a value in a closed row: two lines of the value column at its narrowest (about 280 px). */
export const VALUE_MAX = 64;

/** A value too long for its two lines (a path, an image name, a command), cut in the middle: where it starts and how it ends are both still read. */
export function cutMiddle(text: string, max = VALUE_MAX): string {
  if (text.length <= max) return text;
  const tail = Math.floor((max - 1) / 2);
  return `${text.slice(0, max - 1 - tail)}…${text.slice(text.length - tail)}`;
}
