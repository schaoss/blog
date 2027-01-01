// Deferred until the full HTML is parsed, including any Cloudflare edge injection.
;(() => {
  if (location.origin !== 'https://blog.garyc.fyi' || document.documentElement.hasAttribute('data-preview')) return
  const src = 'https://static.cloudflareinsights.com/beacon.min.js'
  if (document.querySelector('script[data-cf-beacon], script[src^="' + src + '"]')) return
  const beacon = document.createElement('script')
  beacon.type = 'module'
  beacon.src = src
  // The manual reporting endpoint requires the blog's own public site identifier.
  beacon.setAttribute('data-cf-beacon', JSON.stringify({ token: '695b112a4a7d4e39be54263a4fc03ca5', spa: false }))
  document.head.appendChild(beacon)
})()
