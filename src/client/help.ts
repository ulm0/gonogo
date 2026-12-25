/** Help: how to ask for it from anywhere, and the words of the page. The words are the tables of docs/guide/glossary.md, so that there is one text of them. */

export const HELP_SHOW = 'gonogo:help-show';
export const showHelp = (): void => void window.dispatchEvent(new Event(HELP_SHOW));

export interface HelpWord {
  word: string;
  /** What it was called before 0.29, or ''. */
  old: string;
  meaning: string;
}

const plain = (cell: string): string =>
  cell
    // "([Rooms](…))" at the end of a meaning is only the way to its page
    .replace(/ \(\[[^\]]*\]\([^)]*\)\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|`/g, '')
    .trim();

/** The tables of the page, by heading: rows of `| **Word** | old name | meaning |`. */
export function glossaryOf(markdown: string): Array<{ title: string; words: HelpWord[] }> {
  return markdown
    .split(/^## /m)
    .slice(1)
    .map((part) => ({
      title: part.slice(0, part.indexOf('\n')).trim(),
      words: [...part.matchAll(/^\| (\*\*.+?\*\*) \|(.*?)\|(.+)\|\s*$/gm)].map((row) => ({ word: plain(row[1] as string), old: plain(row[2] as string), meaning: plain(row[3] as string) })),
    }))
    .filter((group) => group.words.length > 0);
}
