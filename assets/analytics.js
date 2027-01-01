// Deferred until the full HTML is parsed, including any Cloudflare edge injection.
;(() => {
  if (location.origin !== 'https://blog.garyc.fyi' || document.documentElement.hasAttribute('data-preview')) return
  const src = 'https://static.cloudflareinsights.com/beacon.min.js'
  if (document.querySelector('script[data-cf-beacon], script[src^="' + src + '"]')) return
  const beacon = document.createElement('script')
  beacon.type = 'module'
  beacon.src = src
  // Public site identifier from the garyc.fyi Web Analytics embed snippet.
  beacon.setAttribute('data-cf-beacon', JSON.stringify({ token: 'd4254813f17047939b8ff885e544afb5', spa: false }))
  document.head.appendChild(beacon)
})()
