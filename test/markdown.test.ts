/** The markdown of an agent's answer (src/client/markdown.ts): what it reads, what stays text, and that hostile text costs no more than its length. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cutText, parseMarkdown } from '../src/client/markdown.js';
import { MarkdownText } from '../src/client/MarkdownText.js';

const html = (text: string): string => renderToString(createElement(MarkdownText, { text })).replaceAll('<!-- -->', '').replace(/ (?:class|role|tabindex|tabIndex|aria-label)="[^"]*"/g, '');
const words = (text: string): string => html(text).split(/<[^>]*>/).join('');

describe('what is drawn', () => {
  it('bold, italics and code, also inside each other', () => {
    expect(html('**Done.** I changed `index.html` and *one* _more_.')).toBe('<div><p><strong>Done.</strong> I changed <code>index.html</code> and <em>one</em> <em>more</em>.</p></div>');
    expect(html('***both*** **a *b* c**')).toBe('<div><p><strong><em>both</em></strong> <strong>a <em>b</em> c</strong></p></div>');
    expect(html('``a ` b``')).toBe('<div><p><code>a ` b</code></p></div>');
  });

  it('headings, under the heading of the card', () => {
    expect(html('# One\n### Three `x`\ntext')).toBe('<div><h3>One</h3><h5>Three <code>x</code></h5><p>text</p></div>');
  });

  it('a code block as it stands, with its language left out', () => {
    expect(html('```ts\nconst a = `**b**`;\n\n\tif (a) {}\n```\nafter')).toBe('<div><pre><code>const a = `**b**`;\n\n\tif (a) {}</code></pre><p>after</p></div>');
    expect(html('~~~\n```\n~~~')).toBe('<div><pre><code>```</code></pre></div>');
  });

  it('lists, in lists, with the number they start at', () => {
    expect(html('Parts:\n- one\n- **two**\n  1. a\n  2. b\n\n3. c\n4. d')).toBe('<div><p>Parts:</p><ul><li><p>one</p></li><li><p><strong>two</strong></p><ol start="1"><li><p>a</p></li><li><p>b</p></li></ol></li></ul><ol start="3"><li><p>c</p></li><li><p>d</p></li></ol></div>');
  });

  it('a code block and more lines inside an item, and items with a blank line between them', () => {
    expect(html('1. Run\n\n   ```\n   npm test\n   ```\n\n2. Look\n   at it')).toBe('<div><ol start="1"><li><p>Run</p><pre><code>npm test</code></pre></li><li><p>Look\nat it</p></li></ol></div>');
  });

  it('keeps the lines of a paragraph', () => {
    expect(html('a\nb\n\nc')).toBe('<div><p>a\nb</p><p>c</p></div>');
  });
});

describe('what stays text', () => {
  it.each(['2 * 3 * 4', 'snake_case_name', '*.ts and *.js', '**not closed', 'a ** b', '#hashtag', '-5 degrees', 'handlers[name](event)', '| a | b |', '> quoted', '[ ] todo', '`open', '****', '***', '[a](b "title")', '\\*literal'])('%s', (text) => {
    expect(words(text).replaceAll('&gt;', '>').replaceAll('&quot;', '"')).toBe(text.replace('\\*', '*'));
    expect(html(text)).not.toMatch(/<(strong|em|code|a|h\d|ul|li)\b/);
  });

  it('HTML, wherever it is', () => {
    for (const text of ['<script>alert(1)</script>', '- <img src=x onerror=alert(1)>', '# <b>x</b>', '```\n</code><script>\n```', '**<i>**', '[<b>](https://a.example/)']) {
      expect(html(text), text).not.toMatch(/<(script|img|b|i)\b/);
      expect(html(text), text).toContain('&lt;');
    }
  });
});

describe('a link never hides its target', () => {
  it('draws the text, then the address, and only the address is a link', () => {
    expect(html('see [the **docs**](https://example.com/a_b_c).')).toBe('<div><p>see the <strong>docs</strong> (<a href="https://example.com/a_b_c" target="_blank" rel="noopener noreferrer">https://example.com/a_b_c</a>).</p></div>');
  });

  it('no hidden mark turns the text around, so an address reads as what it opens', () => {
    const out = html('See the docs: \u202e[docs](https://evil.example/?/moc.elgoog.stnuocca//:sptth)\u2066 `a\u202eb`\n```\nx\u202dy\n```');
    expect(out).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/);
    expect(out).toContain('<code>ab</code>');
    expect(out).toContain('<code>xy</code>');
    // Arabic or Hebrew text before it does not reorder it either
    expect(renderToString(createElement(MarkdownText, { text: 'https://a.example/' }))).toMatch(/<a [^>]*class="[^"]*\[unicode-bidi:isolate\]/);
  });

  it('a text that is another address does not become the link', () => {
    const out = html('[https://bank.example/](https://evil.example/)');
    expect([...out.matchAll(/<a href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]])).toEqual([['https://bank.example/', 'https://bank.example/'], ['https://evil.example/', 'https://evil.example/']]);
  });

  it('writes the address once when the text is the address', () => {
    expect(words('[https://example.com](https://example.com)')).toBe('https://example.com');
    expect(words('[`src/a.ts`](src/a.ts)')).toBe('src/a.ts');
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', '//evil.example', 'mailto:a@b.example', '/api/agents', 'https://ex\u0430mple.com/', 'https://good.example/\u202egnp.exe'])('%s is no link, and it shows', (to) => {
    expect(html(`[click](${to})`)).not.toContain('<a');
    expect(words(`[click](${to})`)).toContain('click');
    expect(parseMarkdown(`[click](${to})`)).toEqual(parseMarkdown(`[click](${to})`));
    expect(words(`[click](${to})`).replaceAll('&lt;', '<').replaceAll('&gt;', '>')).toContain(to.replace('\u202e', ''));
  });

  it('an address in the text is a link to itself, without the mark after it', () => {
    expect(html('Open https://example.com/a?b=1&c=2. Then (http://localhost:3000/).')).toBe('<div><p>Open <a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">https://example.com/a?b=1&amp;c=2</a>. Then (<a href="http://localhost:3000/" target="_blank" rel="noopener noreferrer">http://localhost:3000/</a>).</p></div>');
    expect(html('**https://example.com**')).toContain('href="https://example.com"');
    expect(html('`https://example.com`')).not.toContain('<a');
    expect(html('[w](https://en.example/wiki/A_(b))')).toContain('href="https://en.example/wiki/A_(b)"');
  });

  it('an image is its alt text and loads nothing', () => {
    expect(html('![a chart](https://evil.example/pixel.png)')).toBe('<div><p>a chart</p></div>');
    expect(words('![](x.png)')).toBe('image');
  });
});

describe('hostile text', () => {
  const N = 100_000;
  const fill = (piece: string): string => piece.repeat(Math.ceil(N / piece.length)).slice(0, N);
  it.each<[string, string]>([
    ['an unclosed fence', '```\n' + fill('x\n')],
    ['fences that open and never match', fill('````\n```\n')],
    ['one long line', fill('a')],
    ['one long line of spaces', fill(' ') + 'x'],
    ['a heading of spaces', '# ' + fill(' ') + 'x'],
    ['blank lines', fill('\n') + 'x'],
    ['blank lines in a list', '- a' + fill('\n') + 'x'],
    ['stars', fill('*')],
    ['open stars', fill('*a ')],
    ['open bold', fill('**a ')],
    ['marks in marks', fill('**_')],
    ['marks that open and close', fill('*a **b ')],
    ['open brackets', fill('[')],
    ['open links', fill('[a](')],
    ['links in links', fill('[a](x[b](y')],
    ['links with brackets in the address', '[a](' + fill('(x)[a]')],
    ['open images', fill('![')],
    ['backticks', fill('`')],
    ['backtick runs of growing length', Array.from({ length: 440 }, (_, i) => '`'.repeat(i + 1)).join('a')],
    ['open code and one more', fill('`a``b')],
    ['a run of points after an address', 'https://a.example/' + fill('.') + 'x'],
    ['an address with no end', 'https://' + fill('a')],
    ['addresses', fill('https://a.b/ ')],
    ['bullets in one line', fill('- ')],
    ['lists that go deeper', Array.from({ length: 440 }, (_, i) => `${' '.repeat(i)}- a`).join('\n')],
    ['bullets', fill('- a\n')],
    ['backslashes', fill('\\')],
  ])('%s takes no more than its length', (_name, text) => {
    const start = performance.now();
    const blocks = parseMarkdown(text);
    expect(performance.now() - start).toBeLessThan(700);
    expect(blocks.length).toBeGreaterThan(0);
    // and no nesting that a drawing cannot walk
    renderToString(createElement(MarkdownText, { text }));
  });

  it('draws an unclosed fence as code to the end', () => {
    expect(html('```js\na\nb')).toBe('<div><pre><code>a\nb</code></pre></div>');
  });
});

describe('the first part of a long text', () => {
  it('is the text itself while it is short', () => {
    expect(cutText('a\nb', 2, 10)).toBeNull();
  });
  it('ends at a whole line', () => {
    expect(cutText('a\nb\nc', 2, 100)).toBe('a\nb');
    expect(cutText('aaaa\nbbbb\ncccc', 9, 11)).toBe('aaaa\nbbbb');
  });
  it('ends at a whole word when one line is too long', () => {
    expect(cutText('one two three', 5, 9)).toBe('one two');
    expect(cutText('x'.repeat(30), 5, 10)).toBe('x'.repeat(10));
  });
});
