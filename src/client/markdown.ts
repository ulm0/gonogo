/**
 * The markdown of an agent's answer, read into a small tree that MarkdownText.tsx draws as React elements: headings, bold, italics, code and lists. An agent's
 * words are untrusted: nothing here makes HTML, an address is a link only when it is http(s) and shows itself, and what is not known stays text.
 * Every step costs no more than the length of the text (test/markdown.test.ts), and nesting has an end.
 */

export type Inline = string | { t: 'strong' | 'em'; kids: Inline[] } | { t: 'code'; text: string } | { t: 'link'; href: string };
export type Block =
  | { t: 'p'; kids: Inline[] }
  | { t: 'h'; level: number; kids: Inline[] }
  | { t: 'code'; text: string }
  | { t: 'list'; start: number | null; items: Block[][] };

const DEPTH = 8;

/** The one kind of address that is a link: http or https in plain visible characters, so that it reads as what it opens. */
const isLink = (address: string): boolean => /^https?:\/\/[!-~]+$/i.test(address);

// an escaped mark | code | an image or a link, its address with one level of ( ) | an address | a run of marks
const TOKEN = /\\([\\`*_[\]])|(?<!`)(`+)(?!`)([\s\S]*?[^`])\2(?!`)|(?<![\w\\])(!?)\[([^[\]]*)\]\(((?:[^\s()]|\([^\s()]*\))+)\)|https?:\/\/[^\s<>"'`*|\\^{}[\]]+|\*+|_+/gi;

interface Frame {
  mark: string;
  kids: Inline[];
}

function parseInline(text: string): Inline[] {
  const root: Frame = { mark: '', kids: [] };
  const open: Frame[] = [root];
  const top = (): Frame => open[open.length - 1] as Frame;
  const add = (piece: Inline): void => void (piece !== '' && top().kids.push(piece));
  /** The frames above `index` were never closed: their marks are text. */
  const flatten = (index: number): void => {
    const into = open[index] as Frame;
    for (const frame of open.splice(index + 1)) {
      into.kids.push(frame.mark);
      for (const kid of frame.kids) into.kids.push(kid);
    }
  };
  const marks = (run: string, before: string, after: string): void => {
    const word = run[0] === '_';
    const opens = /\S/.test(after) && !(word && /[\p{L}\p{N}]/u.test(before));
    const closes = /\S/.test(before) && !(word && /[\p{L}\p{N}]/u.test(after));
    let rest = run;
    while (rest !== '') {
      const names = open.map((frame) => frame.mark);
      const [one, two] = [names.lastIndexOf(rest.slice(0, 1)), names.lastIndexOf(rest.slice(0, 2))];
      // two stars end a bold that is open, not an italic inside it
      const at = !closes ? -1 : rest.length === 2 && two > 0 ? two : Math.max(one, two);
      if (at > 0) {
        flatten(at);
        const { mark, kids } = open.pop() as Frame;
        rest = rest.slice(mark.length);
        top().kids.push({ t: mark.length === 2 ? 'strong' : 'em', kids });
      } else if (opens && run.length <= 3 && open.length <= DEPTH) {
        open.push({ mark: rest.slice(0, 2), kids: [] });
        rest = rest.slice(2);
      } else {
        add(rest);
        rest = '';
      }
    }
  };
  let from = 0;
  for (const m of text.matchAll(TOKEN)) {
    add(text.slice(from, m.index));
    from = m.index + m[0].length;
    const [all, escaped, , code, image, label, address] = m;
    if (escaped !== undefined) add(escaped);
    else if (code !== undefined) top().kids.push({ t: 'code', text: code.trim() });
    else if (address !== undefined) {
      if (image === '!') add(label?.trim() || 'image');
      else {
        // the text first, then where it goes: a text that names another place cannot hide it
        const kids = parseInline(label ?? '');
        const target: Inline = isLink(address) ? { t: 'link', href: address } : address;
        const same = label?.replace(/`/g, '').trim() === address;
        for (const kid of same ? [target] : [...kids, ' (', target, ')']) add(kid);
      }
    } else if (all[0] === '*' || all[0] === '_') marks(all, text[m.index - 1] ?? ' ', text[from] ?? ' ');
    else {
      let end = all.length;
      while (/[.,;:!?_]/.test(all[end - 1] ?? '') || (all[end - 1] === ')' && !all.includes('('))) end -= 1;
      const bare = all.slice(0, end);
      add(isLink(bare) ? { t: 'link', href: bare } : bare);
      add(all.slice(end));
    }
  }
  add(text.slice(from));
  flatten(0);
  return root.kids;
}

const FENCE = /^([ \t]*)(`{3,}|~{3,})[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(\S.*)$/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(\S.*)$/;

const blank = (line: string | undefined): boolean => line !== undefined && line.trim() === '';
/** How far a line stands in; a tab is four. */
const inset = (line: string): number => (/^[ \t]*/.exec(line)?.[0] ?? '').replaceAll('\t', '    ').length;
/** The line without its first `width` columns of space. */
function outdent(line: string, width: number): string {
  let at = 0;
  for (let left = width; left > 0 && (line[at] === ' ' || line[at] === '\t'); at += 1) left -= line[at] === '\t' ? 4 : 1;
  return line.slice(at);
}
const ordered = (mark: string): boolean => /\d/.test(mark);

function parseBlocks(lines: readonly string[], depth: number): Block[] {
  if (depth > DEPTH) return [{ t: 'p', kids: [lines.join('\n')] }];
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    if (blank(line)) {
      i += 1;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence !== null) {
      const mark = fence[2] as string;
      const width = inset(line);
      const code: string[] = [];
      for (i += 1; i < lines.length; i += 1) {
        const end = (lines[i] as string).trim();
        if (end.length >= mark.length && end === (mark[0] as string).repeat(end.length)) break;
        code.push(outdent(lines[i] as string, width));
      }
      // past the closing line; without one the code goes to the end
      i += 1;
      out.push({ t: 'code', text: code.join('\n') });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading !== null) {
      out.push({ t: 'h', level: (heading[1] as string).length, kids: parseInline(heading[2] as string) });
      i += 1;
      continue;
    }
    let item = ITEM.exec(line);
    if (item !== null) {
      const number = ordered(item[2] as string);
      const items: Block[][] = [];
      const start = number ? Number.parseInt(item[2] as string, 10) : null;
      while (item !== null) {
        const width = inset(item[1] as string);
        const inner = [item[3] as string];
        i += 1;
        for (;;) {
          let next = i;
          while (blank(lines[next])) next += 1;
          if (next >= lines.length || inset(lines[next] as string) < width + 2) break;
          if (next > i) inner.push('');
          inner.push(outdent(lines[next] as string, width + (item[2] as string).length + 1));
          i = next + 1;
        }
        items.push(parseBlocks(inner, depth + 1));
        let next = i;
        while (blank(lines[next])) next += 1;
        item = ITEM.exec(lines[next] ?? '');
        if (item !== null && ordered(item[2] as string) !== number) item = null;
        if (item !== null) i = next;
      }
      out.push({ t: 'list', start, items });
      continue;
    }
    const text = [line];
    for (i += 1; i < lines.length; i += 1) {
      const next = lines[i] as string;
      // a number starts a list inside a paragraph only when it is 1: "in\n2024. Then" is a sentence
      const starts = ITEM.exec(next);
      if (blank(next) || FENCE.test(next) || HEADING.test(next) || (starts !== null && (!ordered(starts[2] as string) || /^1[.)]$/.test(starts[2] as string)))) break;
      text.push(next);
    }
    out.push({ t: 'p', kids: parseInline(text.join('\n')) });
  }
  return out;
}

export const parseMarkdown = (text: string): Block[] => parseBlocks(text.split(/\r?\n/), 0);

/** The start of a text that is longer than `lines` lines or `chars` characters, ending at a whole line (or word); null when all of it fits. */
export function cutText(text: string, lines: number, chars: number): string | null {
  const head = text.split('\n', lines + 1);
  if (head.length <= lines && text.length <= chars) return null;
  const start = head.slice(0, lines).join('\n');
  if (start.length <= chars) return start;
  const piece = start.slice(0, chars);
  const line = piece.lastIndexOf('\n');
  const at = line > chars / 2 ? line : piece.search(/\s\S*$/);
  return at > 0 ? piece.slice(0, at) : piece;
}
