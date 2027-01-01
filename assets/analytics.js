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

;(() => {
  if (location.origin !== 'https://blog.garyc.fyi' || document.documentElement.hasAttribute('data-preview')) return
  const input = document.querySelector('#analytics-choice input')
  if (!input || input.dataset.ready) return
  const id = 'G-LWJQTDEFRR'
  const page = new URL(document.querySelector('link[rel=canonical]').href)
  if (page.origin !== location.origin || page.protocol !== 'https:' || page.pathname !== location.pathname) return
  const prefix = 'gcblog'
  const key = prefix + '.analytics'
  const disable = 'ga-disable-' + id
  input.dataset.ready = 'true'
  let loaded = false

  function tag() {
    window.dataLayer.push(arguments)
  }

  function apply(allow) {
    input.checked = allow
    window[disable] = !allow
    if (!allow) {
      try {
        for (const name of [prefix + '_ga', prefix + '_ga_' + id.slice(2)])
          document.cookie = name + '=; Max-Age=0; Path=/; Secure'
      } catch { /* Cookies may be blocked. */ }
      return
    }
    if (loaded) return
    // Enhanced measurement can read the original query even with a canonical page_location.
    const campaign = {}
    for (const [name, value] of new URLSearchParams(location.search)) {
      if (!/^utm_(source|medium|campaign)$/.test(name) || !/^[a-z0-9._-]{1,64}$/i.test(value)) return
      campaign[name === 'utm_campaign' ? 'campaign_name' : 'campaign_' + name.slice(4)] = value
    }
    loaded = true
    window.dataLayer ??= []
    tag('consent', 'default', {
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
    })
    const options = {
      cookie_domain: 'none', cookie_prefix: prefix, send_page_view: false,
      page_location: page.href, page_title: document.title,
      page_referrer: document.referrer ? new URL(document.referrer).origin : '',
      allow_google_signals: false, allow_ad_personalization_signals: false, ...campaign
    }
    tag('set', options)
    tag('js', new Date())
    tag('config', id, options)
    tag('event', 'page_view', { send_to: id })
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id
    document.head.appendChild(script)
  }

  function sync() {
    let allow = false
    try { allow = localStorage.getItem(key) === 'yes' } catch { /* Default to off. */ }
    apply(allow)
  }
  input.addEventListener('change', () => {
    try { localStorage.setItem(key, input.checked ? 'yes' : 'no') } catch { /* This page only. */ }
    apply(input.checked)
  })
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) sync()
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) sync()
  })
  sync()
  input.closest('label').hidden = false
})()
