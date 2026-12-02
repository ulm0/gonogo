/** Push on a plain-http page (t190): startWorker stops where a worker is refused, so refreshPush never runs there. The status the block shows must already be the https advice, and the key must give it instead of asking for a reload. */
import { afterEach, describe, expect, it, vi } from 'vitest';

const page = (secure: boolean, ios = true): void => {
  vi.stubGlobal('window', { isSecureContext: secure, matchMedia: () => ({ matches: true }) });
  vi.stubGlobal('navigator', ios ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', platform: 'iPhone', maxTouchPoints: 5, standalone: true } : { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', platform: 'Linux', maxTouchPoints: 0, serviceWorker: {} });
};

describe('push on plain http', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is "insecure" before any refresh, on an iPhone app over http and on a desktop over http, and the key says so', async () => {
    for (const ios of [true, false]) {
      page(false, ios);
      const { PUSH_TEXT } = await import('../src/client/push.js');
      const { enablePush, pushNow } = await import('../src/client/push-browser.js');
      expect(pushNow(), ios ? 'iPhone app' : 'desktop').toBe('insecure');
      expect(await enablePush(false)).toBe(PUSH_TEXT.insecure);
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it('on https it is what the browser says until the server answers: off with nothing subscribed', async () => {
    vi.stubGlobal('PushManager', class {});
    vi.stubGlobal('Notification', { permission: 'default' });
    page(true, false);
    const { pushNow } = await import('../src/client/push-browser.js');
    expect(pushNow()).toBe('off');
  });
});
