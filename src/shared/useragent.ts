/** A browser and a system in plain words, as far as the user agent says it (it is what the browser claims, nothing checked it). Null: not known. */
export function userAgentNames(userAgent: string): { browser: string | null; os: string | null } {
  return {
    os: /iPhone|iPad/.test(userAgent) ? 'iPhone or iPad' : /Android/.test(userAgent) ? 'Android' : /Mac OS X/.test(userAgent) ? 'Mac' : /Windows/.test(userAgent) ? 'Windows' : /Linux/.test(userAgent) ? 'Linux' : null,
    browser: /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : null,
  };
}
