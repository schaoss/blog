;(() => {
  const $ = (selector) => document.querySelector(selector)
  const root = document.documentElement
  const chat = $('#discussion')
  if (chat && !root.dataset.preview && location.origin === chat.dataset.site &&
      location.pathname === chat.dataset.path) {
    const open = $('#open-chat')
    chat.hidden = false
    open.onclick = async () => {
      open.disabled = true
      try {
        const { start } = await import('/assets/comments.js')
        start(chat)
      } catch {
        open.textContent = '重試載入留言'
      } finally {
        open.disabled = false
      }
    }
  }
  const os = matchMedia('(prefers-color-scheme: dark)')
  const theme = $('#theme')
  const dark = () => (root.dataset.garyMode ? root.dataset.garyMode === 'dark' : os.matches)
  function save(key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {}
  }
  function label() {
    theme.title = dark() ? '切換到淺色' : '切換到深色'
    theme.setAttribute('aria-label', theme.title)
  }
  theme.hidden = false
  label()
  os.addEventListener('change', label)
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      root.dataset.themeReady = ''
    }),
  )
  theme.onclick = () => {
    applyBlogMode(dark() ? 'light' : 'dark')
    save('gc-mode', root.dataset.garyMode)
    label()
  }

  const looks = ['curls', 'ball', 'bucket']
  let look = 0
  try {
    look = Math.max(0, looks.indexOf(localStorage.getItem('gc-look')))
  } catch {}
  function show() {
    for (const image of document.querySelectorAll('[data-gary]'))
      image.src = '/assets/gary-' + looks[look] + '-mist.svg'
  }
  show()
  const swap = $('#look')
  if (swap)
    swap.onclick = () => {
      look = (look + 1) % looks.length
      show()
      save('gc-look', looks[look])
      $('#look-status').textContent = '目前造型為' + ['捲髮', '棒球帽', '漁夫帽'][look]
    }
  const logo = $('.logo')
  logo.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      logo.classList.add('touch')
      setTimeout(() => logo.classList.remove('touch'), 800)
    }
  })

  const dialog = $('#finder')
  const query = $('#query')
  const matches = $('#matches')
  const status = $('#count')
  const search = $('#search')
  let index
  function find() {
    if (!index) return
    const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const rows = terms.length
      ? index.filter((p) => terms.every((t) => (p.title + '\n' + p.text).toLowerCase().includes(t)))
      : index.slice(0, 5)
    status.textContent = rows.length
      ? terms.length
        ? '找到 ' + rows.length + ' 篇'
        : '最近的文章'
      : terms.length
        ? '找不到文章，試試其他關鍵字。'
        : '還沒有文章。'
    matches.replaceChildren()
    for (const item of rows) {
      const link = document.createElement('a')
      link.href = item.url
      const time = document.createElement('time')
      time.textContent = item.publishedAt
      link.append(time, document.createTextNode(item.title))
      matches.append(link)
    }
    matches.scrollTop = 0
  }
  async function open() {
    dialog.showModal()
    query.focus()
    query.select()
    if (!index) {
      status.textContent = '載入中…'
      try {
        const result = await fetch('/search.json')
        if (!result.ok) throw new Error()
        index = await result.json()
      } catch {
        status.textContent = '載入失敗，請關閉後再試。'
        return
      }
    }
    find()
  }
  search.hidden = false
  search.onclick = open
  $('#close').onclick = () => dialog.close()
  dialog.addEventListener('click', (event) => {
    if (
      event.target === dialog &&
      event.clientY &&
      !(
        event.offsetX >= 0 &&
        event.offsetY >= 0 &&
        event.offsetX < dialog.clientWidth &&
        event.offsetY < dialog.clientHeight
      )
    )
      dialog.close()
  })
  query.oninput = find
  query.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      dialog.close()
      return
    }
    if (e.key === 'Enter') matches.querySelector('a')?.click()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      matches.querySelector('a')?.focus()
    }
  })
  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !dialog.open &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.target.closest('input,textarea,[contenteditable]')
    ) {
      e.preventDefault()
      open()
    }
  })
  for (const button of document.querySelectorAll('[data-copy]')) {
    if (!navigator.clipboard) continue
    button.hidden = false
    button.setAttribute('aria-live', 'polite')
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(button.closest('.snippet').querySelector('code').textContent)
        button.textContent = '已複製'
      } catch {
        button.textContent = '請手動複製'
      }
      setTimeout(() => (button.textContent = '複製程式碼'), 1800)
    }
  }
  const toc = $('aside details')
  if (toc) {
    const small = matchMedia('(max-width: 960px)')
    const size = () => {
      toc.open = !small.matches
    }
    size()
    small.addEventListener('change', size)
    toc.addEventListener('click', (e) => {
      if (small.matches && e.target.closest('a')) toc.open = false
    })
    const anchors = Array.from(toc.querySelectorAll('a'))
    const headings = anchors.map((a) => document.getElementById(a.hash.slice(1)))
    let current = -1
    function update() {
      const i = headings.findLastIndex((h) => h.getBoundingClientRect().top < 110)
      if (i === current) return
      anchors[current]?.removeAttribute('aria-current')
      anchors[i]?.setAttribute('aria-current', 'location')
      current = i
    }
    update()
    document.addEventListener('scroll', update, { passive: true })
  }
  for (const frame of document.querySelectorAll('.animation')) {
    const button = document.createElement('button')
    const image = document.createElement('img')
    const label = frame.dataset.description
    const poster = frame.querySelector('img')
    image.alt = label
    if (poster) {
      image.width = Number(poster.getAttribute('width'))
      image.height = Number(poster.getAttribute('height'))
    }
    button.type = 'button'
    button.textContent = '播放動圖'
    const target = frame.closest('a') || frame
    target.before(button)
    button.className = 'play'
    button.onclick = () => {
      if (frame.contains(image)) {
        image.removeAttribute('src')
        frame.replaceChildren(poster || label)
        button.textContent = '播放動圖'
      } else {
        image.src = frame.dataset.src
        frame.replaceChildren(image)
        button.textContent = '停止動圖'
      }
    }
  }
})()
