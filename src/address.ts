// Keep validation, generated links, feeds and Astro on the same canonical origin.
export const siteOrigin = 'https://blog.garyc.fyi'
export const siteHostname = new URL(siteOrigin).hostname

// Disable the entry point without touching articles or stored discussions.
export const commentsEnabled = true
