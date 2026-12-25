/** Draws the tree of markdown.ts as React elements, never as HTML. Its look is the text around it: only headings, code and lists stand out. */
import { memo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { parseMarkdown } from './markdown.js';
import type { Block, Inline } from './markdown.js';

/** Without the marks that turn the order of a text around: with one, a command or an address reads as another one. A link stands apart from the text before it for the same reason. */
const shown = (text: string): string => text.replace(/[\u202a-\u202e\u2066-\u2069]/g, '');

const inline = (pieces: readonly Inline[]): ReactNode[] =>
  pieces.map((piece, i) => {
    if (typeof piece === 'string') return shown(piece);
    if (piece.t === 'code')
      return (
        <code key={i} className="rounded-[4px] bg-muted px-1 py-px font-mono text-[0.92em]">
          {shown(piece.text)}
        </code>
      );
    if (piece.t === 'link')
      return (
        <a key={i} href={piece.href} target="_blank" rel="noopener noreferrer" className="text-inherit underline underline-offset-2 [unicode-bidi:isolate]">
          {piece.href}
        </a>
      );
    const Tag = piece.t;
    return <Tag key={i}>{inline(piece.kids)}</Tag>;
  });

function Piece({ block }: { block: Block }): ReactElement {
  if (block.t === 'code')
    return (
      <pre tabIndex={0} role="group" aria-label="Code" className="m-0 max-w-full overflow-x-auto rounded-md border border-border bg-muted px-3 py-2 font-mono text-[12.5px] leading-[1.5] whitespace-pre">
        <code>{shown(block.text)}</code>
      </pre>
    );
  if (block.t === 'h') {
    // the card has the h2
    const Tag = `h${Math.min(6, block.level + 2)}` as 'h3';
    return <Tag className={`m-0 mt-1.5 font-semibold text-balance whitespace-pre-wrap first:mt-0 ${block.level === 1 ? 'text-[17px] leading-[1.3]' : block.level === 2 ? 'text-[15.5px] leading-[1.35]' : 'text-base'}`}>{inline(block.kids)}</Tag>;
  }
  if (block.t === 'list') {
    const items = block.items.map((item, i) => (
      <li key={i} className="[&>*+*]:mt-1.5">
        {item.map((inner, j) => (
          <Piece key={j} block={inner} />
        ))}
      </li>
    ));
    return block.start === null ? <ul className="m-0 flex list-disc flex-col gap-1 ps-5">{items}</ul> : <ol start={block.start} className="m-0 flex list-decimal flex-col gap-1 ps-6">{items}</ol>;
  }
  return <p className="m-0 whitespace-pre-wrap">{inline(block.kids)}</p>;
}

export const MarkdownText = memo(function MarkdownText({ text }: { text: string }): ReactElement {
  return (
    <div className="flex max-w-[75ch] min-w-0 flex-col gap-2.5 [overflow-wrap:anywhere]">
      {parseMarkdown(text).map((block, i) => (
        <Piece key={i} block={block} />
      ))}
    </div>
  );
});
