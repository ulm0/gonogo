// The `gonogo ready:` line tells the address people are given, and in a container what to do about it.
import { describe, expect, it } from 'vitest';
import { containerHint, firstLines, readyUrl } from '../src/server/cli.js';
import { redact } from '../src/server/dockerupdate.js';

describe('readyUrl', () => {
  it('is the address gonogo listens on, or the public one when it was named, with the token fragment kept', () => {
    expect(readyUrl('http://127.0.0.1:7777/#token=abc', null)).toBe('http://127.0.0.1:7777/#token=abc');
    expect(readyUrl('http://127.0.0.1:7777/#token=abc', 'https://gonogo.example.com')).toBe('https://gonogo.example.com/#token=abc');
    expect(readyUrl('http://127.0.0.1:7777/#token=abc', 'https://gonogo.example.com/')).toBe('https://gonogo.example.com/#token=abc');
    expect(readyUrl('http://127.0.0.1:7777/', 'http://192.168.1.5:7777')).toBe('http://192.168.1.5:7777/');
    // the setup line takes the part before the fragment
    expect(readyUrl('http://127.0.0.1:7777/', 'https://g.example.com').split('#')[0]?.replace(/\/$/, '')).toBe('https://g.example.com');
  });
});

describe('the lines of a start', () => {
  const url = `http://127.0.0.1:7777/#token=${'a'.repeat(64)}`;
  const setup = 'b'.repeat(64);

  it('the first start: one link to open, with the setup token after the #, and a ready line with no key in it', () => {
    const lines = firstLines(url, null, setup).split('\n');
    expect(lines).toEqual([
      'gonogo ready: http://127.0.0.1:7777/',
      `gonogo setup: open this link first, it makes your login (it works once, for one hour): http://127.0.0.1:7777/setup#token=${setup}`,
      '',
    ]);
    // the one shape scripts read (scripts/check-pack.mjs): an address and nothing after it
    expect(/^gonogo ready: (\S+)$/m.exec(lines.join('\n'))?.[1]).toBe('http://127.0.0.1:7777/');
    expect(new URL((lines[1] as string).split(' ').at(-1) as string).pathname + new URL((lines[1] as string).split(' ').at(-1) as string).search).toBe('/setup');
  });

  it('a later start: no setup token was made, so the address is the one that opens the room, as before', () => {
    expect(firstLines(url, null, null)).toBe(`gonogo ready: ${url}\n`);
    expect(firstLines('http://127.0.0.1:7777/', 'https://g.example.com', null)).toBe('gonogo ready: https://g.example.com/\n');
  });

  it('a public address never gets the setup token: setup is refused there, so the link is the address of this machine', () => {
    const lines = firstLines(url, 'https://gonogo.example.com', setup);
    expect(lines).toContain('gonogo ready: https://gonogo.example.com/\n');
    expect(lines).toContain(`: http://127.0.0.1:7777/setup#token=${setup}\n`);
    expect(firstLines(url, 'http://nas.local:8080/', setup)).toContain(`: http://nas.local:8080/setup#token=${setup}\n`);
  });

  it('is hidden by what hides a key in a log', () => {
    expect(redact(firstLines(url, null, setup))).not.toContain(setup);
  });
});

describe('containerHint', () => {
  it('says, on one line, how to reach a gonogo in a container from another device, with the port the host publishes', () => {
    const text = containerHint(7777, null);
    expect(text.split('\n').filter(Boolean)).toHaveLength(1);
    expect(text).toContain("open http://<this machine's address>:7777 from any device on your network");
    expect(text).toContain('GONOGO_ALLOWED_HOSTS');
    expect(containerHint(7777, null, { GONOGO_PUBLISHED_PORT: '8080' })).toContain(':8080 from any device');
    expect(containerHint(7777, null, { GONOGO_PUBLISHED_PORT: 'x; rm' })).toContain(':7777 from any device'); // only a port number is believed
    expect(containerHint(7777, null)).not.toMatch(/172\./);
  });
  it('with a public address named, it prints that one', () => {
    const text = containerHint(7777, 'https://gonogo.example.com/', { GONOGO_PUBLISHED_PORT: '8080' });
    expect(text).toContain('open https://gonogo.example.com from any device');
    expect(text).not.toContain('<this machine');
    expect(text.endsWith('\n')).toBe(true);
  });
});
