/** A key or chip that lends its look to another element (asChild): the element's own classes win over the look's, as they would on the key itself. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Badge } from '../src/client/ui/badge.js';
import { Button } from '../src/client/ui/button.js';

const classOf = (html: string): string[] => (/class="([^"]*)"/.exec(html)?.[1] ?? '').split(' ');

describe('asChild', () => {
  it("merges the child's classes into the key's: p-0 replaces px-4", () => {
    const html = renderToString(createElement(Button, { asChild: true }, createElement('a', { className: 'w-11 p-0', href: '/rooms/' }, 'R')));
    expect(html.startsWith('<a ')).toBe(true);
    expect(classOf(html)).toContain('p-0');
    expect(classOf(html)).not.toContain('px-4');
    expect(html).toContain('href="/rooms/"');
    expect(html).toContain('data-slot="button"');
  });

  it("merges the child's classes into the chip's", () => {
    const html = renderToString(createElement(Badge, { asChild: true }, createElement('p', { className: 'px-0 whitespace-normal' }, 'x')));
    expect(classOf(html)).toContain('whitespace-normal');
    expect(classOf(html)).not.toContain('whitespace-nowrap');
    expect(classOf(html)).not.toContain('px-2');
  });
});
