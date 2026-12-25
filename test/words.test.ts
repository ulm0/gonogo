import { readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { BlackBox } from '../src/client/BlackBox.js';
import { FlightPlan } from '../src/client/FlightPlan.js';
import { Hangar } from '../src/client/Hangar.js';
import { LaunchWindow } from '../src/client/LaunchWindow.js';
import { Livery } from '../src/client/Livery.js';
import { MissionLog } from '../src/client/MissionLog.js';
import { Missions } from '../src/client/Missions.js';
import { PlotBoard } from '../src/client/PlotBoard.js';
import { Recorder } from '../src/client/Recorder.js';
import { FlightRules } from '../src/client/Rules.js';
import { VIEW_NAMES } from '../src/client/shell.js';
import { emptyState, store } from '../src/client/store.js';

// One word for one thing on the page: an agent is hired, never staffed; the console is only its terminal; FLIGHT is never "the boss";
// what they send is a message. The old names of the views and blocks live only in the words that are meant to hold them (below).

const DIRS = ['src/client', 'src/client/ui'];
const files = [
  ...DIRS.flatMap((dir) => readdirSync(dir).filter((name) => /\.tsx?$/.test(name)).map((name) => `${dir}/${name}`)),
  'src/shared/features.ts',
];

/** The file without its comments: a `//` counts only at the start of a line or after a space, so that an address in a string stays. */
const withoutComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

const OLD = [
  /[Ss]taff (?:a|another|FLIGHT)\b/,
  /STAFF(?: |ING|ED)/,
  /\bstaffed\b(?! =|[.;)])/,
  /[Oo]pen seats?\b/,
  /\bCREW\b/,
  /\bCrew\b/,
  /\bthe boss\b/i,
  /\bmail\b/i,
  /\b(?:Downlink|Comms|Propellant|Redline|REDLINE|Livery|LIVERY|Hangar|HANGAR|Recorder|RECORDER|Uplink|UPLINK|Relay|RELAY|Relief|RELIEF|Docking|DOCKING|Payload|PAYLOAD|Commissioning|Clearance|CLEARANCE|Telemetry|TELEMETRY)\b(?=[ .,;:)'"`<]|$)/,
  /\b(?:Flight (?:Rules|Plan)|Mission Log|Plot Board|Black Box|Launch Window|Party Line|Comm [Ll]oop|Patch Panel|Clean Room|Star Chart|Mass Budget|Static fire|T-minus|Max Q|MAX Q|T-MINUS)\b/,
];

/** Lines that hold an old name on purpose. */
const ALLOWED: ReadonlyArray<readonly [file: string, text: RegExp]> = [
  // the page's words for the names on the wire, and "(was X)" for whoever learned the old one
  ['src/client/wording.ts', /^\s*\['[^']+', '[^']+'\],$|\(was [A-Z][^)]*\)/],
  // what a message says to the agent that reads it
  ['src/client/LaunchWindow.tsx', /The agent reads “Launch Window:”/],
  ['src/client/UplinkPanel.tsx', /The agent reads “Uplink:”/],
  ['src/client/wall.ts', /subject\.startsWith\('T-minus:'\)/],
  ['src/client/launch.ts', /'Launch Window: : '\.length/],
  ['src/client/WallView.tsx', /'Static fire: '\.length/],
  // GitHub's own label for the field
  ['src/client/relay.ts', /Payload URL:/],
  // the hidden words of the Jump panel: an old name still finds its line
  ['src/client/shell.ts', /\balso: '/],
];

/** An identifier, a tag or an import is not text: what is left of a line is its strings and the words between tags. */
const text = (line: string): string => (/^\s*(?:import|export type|type|interface)\b/.test(line) ? '' : line.replace(/<\/?[A-Z]\w*/g, '<').replace(/\b(?:function|const|return|as|case) [A-Z]\w*/g, '').replace(/: [A-Z]\w*(?=[,;]| \})/g, '').replace(/\b[A-Z]\w*(?=[({[.<]|\b\s*[|&=]|: \{)/g, ''));

describe('one word for one thing', () => {
  it('reads the files of the page', () => expect(files.length).toBeGreaterThan(100));

  it('has no old word in a text of the page', () => {
    const found: string[] = [];
    for (const file of files) {
      withoutComments(readFileSync(file, 'utf8')).split('\n').forEach((line) => {
        if (ALLOWED.some(([name, allowed]) => name === file && allowed.test(line))) return;
        for (const old of OLD) if (old.test(text(line))) found.push(`${file}: ${old.exec(text(line))?.[0]}: ${line.trim().slice(0, 140)}`);
      });
    }
    expect(found).toEqual([]);
  });
});

describe('the title of a view', () => {
  afterEach(() => store.setState(emptyState()));
  const views: ReadonlyArray<readonly [keyof typeof VIEW_NAMES, () => ReactElement]> = [
    ['plan', FlightPlan],
    ['log', MissionLog],
    ['board', PlotBoard],
    ['missions', Missions],
    ['blackbox', BlackBox],
    ['window', LaunchWindow],
    ['livery', Livery],
    ['hangar', Hangar],
    ['recorder', Recorder],
    ['rules', FlightRules],
  ];
  it.each(views)('%s is titled by the name its key has', (view, Screen) => {
    const title = /<h1[^>]*>([^<]*)<\/h1>/.exec(renderToString(createElement(Screen)))?.[1];
    expect(title).toBe(VIEW_NAMES[view]);
  });

  it('the shared notes offer the graph and the links only while that feature is on', () => {
    expect(renderToString(createElement(MissionLog))).toContain('Show the notes as');
    store.setState({ ...emptyState(), features: ['star-chart'] });
    const html = renderToString(createElement(MissionLog));
    expect(html).not.toContain('Show the notes as');
    expect(html).toContain('Search the shared notes');
  });
});
