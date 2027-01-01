const api = 'https://comments.garyc.fyi/api/comment'
const sitekey = '0x4AAAAAAHMw_lEbiigvfyDP'
const turnstile = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const emojis = [
  ['😊', '微笑'],
  ['😂', '笑到流淚'],
  ['🤔', '想一想'],
  ['😮', '驚訝'],
  ['😭', '大哭'],
  ['😎', '酷'],
  ['💡', '有靈感'],
  ['🎧', '聽音樂'],
]
const segmenter =
  typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' })
const count = (value) => {
  let n = 0
  for (const _ of segmenter ? segmenter.segment(value) : value) {
    if (++n > 2000) break
  }
  return n
}
const $ = (selector) => document.querySelector(selector)
function element(tag, className, text = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

// The Worker escapes plain text once and encodes newlines. Never interpret arbitrary markup.
export function commentText(value) {
  const replacements = { '<br>': '\n', '&amp;': '&', '&lt;': '<', '&gt;': '>' }
  return value.replace(/<br>|&(?:amp|lt|gt);/g, (part) => replacements[part])
}

function emojiPicker(input) {
  const toggle = $('#emoji-toggle')
  const menu = $('#emoji-menu')
  const arrows = $('.chat-arrows')
  const [left, right] = arrows.children
  const update = () => {
    const end = menu.scrollWidth - menu.clientWidth
    arrows.hidden = menu.hidden || end <= 1
    left.disabled = menu.scrollLeft <= 1
    right.disabled = menu.scrollLeft >= end - 1
  }
  const close = () => {
    menu.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
    update()
  }
  toggle.onclick = () => {
    if (!menu.hidden) return close()
    menu.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
    menu.firstElementChild.focus()
    update()
  }
  left.onclick = () => menu.scrollBy({ left: 48 - menu.clientWidth })
  right.onclick = () => menu.scrollBy({ left: menu.clientWidth - 48 })
  menu.onscroll = update
  new ResizeObserver(update).observe(menu)
  input.addEventListener('focus', close)
  menu.onkeydown = (event) => {
    if (event.key === 'Escape') {
      close()
      toggle.focus()
      return
    }
    const i = Array.from(menu.children).indexOf(event.target)
    const last = menu.childElementCount - 1
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: last }[event.key]
    if (typeof to !== 'number') return
    event.preventDefault()
    const item = menu.children[Math.max(0, Math.min(last, to))]
    item.focus({ preventScroll: true })
    item.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  for (const [face, label] of emojis) {
    const button = element('button', 'chat-emoji', face)
    button.setAttribute('aria-label', '插入' + label)
    button.onclick = () => {
      input.setRangeText(face, input.selectionStart, input.selectionEnd, 'end')
      input.dispatchEvent(new Event('input'))
      input.focus()
    }
    menu.append(button)
  }
  return close
}

let loading
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!loading)
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      const fail = () => {
        clearTimeout(timer)
        script.remove()
        loading = undefined
        reject(new Error('verification'))
      }
      const timer = setTimeout(fail, 15000)
      script.src = turnstile
      script.async = true
      script.referrerPolicy = 'no-referrer'
      script.onerror = fail
      script.onload = () => {
        clearTimeout(timer)
        if (window.turnstile) resolve(window.turnstile)
        else fail()
      }
      document.head.append(script)
    })
  return loading
}

function challenge(signal) {
  const holder = $('#chat-widget')
  return new Promise((resolve, reject) => {
    let widget
    const fail = () => {
      reject(new Error('verification'))
      return true
    }
    const timer = setTimeout(fail, 120000)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        if (widget != null) window.turnstile.remove(widget)
        holder.replaceChildren()
        fail()
      },
      { once: true },
    )
    loadTurnstile()
      .then((client) => {
        if (signal.aborted) return
        widget = client.render(holder, {
          sitekey,
          size: holder.clientWidth < 300 ? 'compact' : 'flexible',
          theme: 'auto',
          retry: 'never',
          'response-field': false,
          callback: resolve,
          'error-callback': fail,
          'timeout-callback': fail,
          'expired-callback': fail,
        })
      })
      .catch(fail)
  })
}

async function request(url, body) {
  const options = {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  }
  if (body)
    Object.assign(options, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const response = await fetch(url, options)
  const result = await response.json()
  if (!response.ok || result.errno !== 0) {
    if (response.status === 429 || /too fast/i.test(result.errmsg)) throw new Error('fast')
    if (/duplicate/i.test(result.errmsg)) throw new Error('duplicate')
    if (response.status === 403) throw new Error('verification')
    throw new Error('request')
  }
  return result.data
}

export function start(root) {
  const path = root.dataset.path
  const open = $('#open-chat')
  const panel = $('#chat-panel')
  const editor = $('#chat-editor')
  const message = $('#chat-text')
  const name = $('#chat-name')
  const target = $('#chat-target')
  const status = $('#chat-status')
  const error = $('#chat-error')
  const send = $('#chat-send')
  const check = $('#chat-check')
  const more = $('#chat-more')
  const list = $('#chat-list')
  const feedback = $('#chat-feedback')
  const closePicker = emojiPicker(message)
  const drafts = new Map()
  const seen = new Set()
  let parent = null
  let busy = false
  let verification
  let page = 1

  function validate() {
    const n = count(message.value)
    const nick = name.value.trim().normalize('NFKC')
    const reserved = /^(?:@?gary(?:\s*chu)?|站長|作者)$/iu.test(nick)
    const badName = count(nick) > 20 || reserved
    const tooLong = n > 500 || message.value.length > 2000
    $('#chat-counter').textContent = (n > 2000 ? '2000+' : n) + ' / 500'
    error.textContent = tooLong
      ? '留言請控制在 500 字內，組合表情較多時請稍微精簡。'
      : badName
        ? '暱稱請用 20 字以內，避開作者的名字。'
        : ''
    name.setAttribute('aria-invalid', String(badName))
    message.setAttribute('aria-invalid', String(tooLong))
    send.disabled = busy || !message.value.trim() || tooLong || badName
    send.textContent = parent ? '送出回覆' : '送出留言'
  }

  function edit(id, nick) {
    if (busy) return
    drafts.set(parent, message.value)
    parent = id
    message.value = drafts.get(parent) || ''
    target.hidden = !id
    target.firstElementChild.textContent = id ? '回覆 ' + nick : ''
    status.textContent = ''
    message.placeholder = id ? '寫下你的回覆…' : '想補充什麼，或是哪裡還看不懂？'
    validate()
  }
  target.lastElementChild.onclick = () => {
    const button = document.getElementById('reply-' + parent)
    edit(null)
    button?.focus()
  }
  message.oninput = name.oninput = () => {
    status.textContent = ''
    validate()
  }

  function card(item, reply = false) {
    const author = item.type === 'administrator'
    const nick = author ? 'Gary Chu' : item.nick || '路過的讀者'
    const block = element('section', 'chat-note')
    const person = element('div', 'chat-person')
    let portrait = element(
      'span',
      'chat-face',
      segmenter ? segmenter.segment(nick).containing(0)?.segment : Array.from(nick)[0],
    )
    if (author && root.dataset.portrait) {
      portrait = element('img', 'chat-face')
      portrait.alt = ''
      portrait.src = root.dataset.portrait
    }
    portrait.setAttribute('aria-hidden', 'true')
    person.append(portrait, element('strong', '', nick))
    if (author) person.append(element('span', 'chat-author', '作者'))
    const date = new Date(item.time)
    if (Number.isFinite(date.getTime())) {
      const time = element('time', '', date.toLocaleDateString('zh-TW'))
      time.dateTime = date.toISOString()
      person.append(time)
    }
    const body = element('div', 'chat-body')
    body.append(element('p', '', commentText(item.comment)))
    block.append(person, body)
    if (!reply) {
      const button = element('button', 'chat-reply', '↩ 回覆')
      button.id = 'reply-' + item.objectId
      button.setAttribute('aria-label', '回覆 ' + nick)
      button.onclick = () => {
        edit(item.objectId, nick)
        message.focus()
      }
      body.append(button)
      const replies = element('div', 'chat-children')
      for (const child of item.children || []) {
        if (child.status === 'approved' && child.url === path) replies.append(card(child, true))
      }
      if (replies.childElementCount) block.append(replies)
    }
    return block
  }
  async function read() {
    more.disabled = true
    feedback.textContent = page > 1 ? '正在讀取留言…' : ''
    try {
      const query = new URLSearchParams({ path, page, pageSize: 20, sortBy: 'insertedAt_asc' })
      const result = await request(api + '?' + query)
      if (!Array.isArray(result?.data)) throw new Error('response')
      const items = result.data.filter(
        (item) => item.status === 'approved' && item.url === path && !seen.has(item.objectId),
      )
      list.append(...items.map((item) => card(item)))
      for (const item of items) seen.add(item.objectId)
      editor.hidden = false
      feedback.textContent = seen.size ? '' : '這裡還很安靜。想當第一個留言的人嗎？'
      more.textContent = '載入更多留言'
      more.hidden = page >= result.totalPages
      page++
    } catch {
      feedback.textContent = '暫時讀不到留言，請稍後再試。'
      more.textContent = '重新讀取'
      more.hidden = false
    } finally {
      $('#chat-loading').hidden = true
      more.disabled = false
    }
  }
  more.onclick = read

  function lock(active) {
    busy = active
    message.readOnly = name.readOnly = active
    target.lastElementChild.disabled = active
    $('#emoji-toggle').disabled = active
    send.disabled = active
    list.inert = active
  }
  $('#chat-cancel').onclick = () => verification?.abort()
  send.onclick = async () => {
    if (busy || send.disabled) return
    closePicker()
    lock(true)
    status.textContent = ''
    error.textContent = ''
    check.hidden = false
    send.textContent = '驗證中…'
    const controller = new AbortController()
    verification = controller
    let result
    try {
      const token = await challenge(controller.signal)
      if (controller.signal.aborted) return
      verification = null
      check.hidden = true
      send.textContent = '送出中…'
      result = await request(api, {
        url: path,
        nick: name.value.trim() || '路過的讀者',
        comment: message.value.trim(),
        ...(parent ? { pid: parent, rid: parent } : {}),
        turnstile: token,
      })
      if (!result?.objectId || result.status !== 'waiting') throw new Error('unexpected')
    } catch (reason) {
      const notices = {
        fast: '同一 IP 每 60 秒可留言一次，請稍後再試。',
        duplicate: '已收到相同的留言，請勿重複送出。',
        verification: '驗證未完成，內容還在。請檢查連線或瀏覽器設定，再試一次。',
        unexpected: '未能確認審核狀態，請先不要重複送出。',
      }
      error.textContent = controller.signal.aborted
        ? '已取消驗證，草稿仍在。'
        : notices[reason.message] || '無法確認是否送出。內容還在，請稍後再試。'
    } finally {
      verification = null
      controller.abort()
      check.hidden = true
      lock(false)
      send.disabled = !message.value.trim()
      send.textContent = parent ? '送出回覆' : '送出留言'
    }
    if (result?.objectId && result.status === 'waiting') {
      message.value = ''
      if (parent) edit(null)
      validate()
      status.textContent = '收到，謝謝你！Gary 看過後才會公開。'
      if (!panel.hidden) status.focus()
    }
  }
  validate()
  open.onclick = () => {
    panel.hidden = !panel.hidden
    open.setAttribute('aria-expanded', String(!panel.hidden))
    open.textContent = panel.hidden ? '查看留言' : '收起留言'
    if (panel.hidden) verification?.abort()
  }
  open.onclick()
  read()
}
