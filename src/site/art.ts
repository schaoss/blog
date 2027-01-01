const icons = {
  search: 'M20.5 20.5 16 16 M10.75 18a7.25 7.25 0 1 1 0-14.5 7.25 7.25 0 0 1 0 14.5Z',
  moon: 'M20.5 14A9 9 0 0 1 10 3.5 8.7 8.7 0 1 0 20.5 14Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5 M12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10Z',
  close: 'M6 6l12 12M18 6 6 18',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  out: 'M5 19 18 6M7 6h11v11',
  up: 'M12 20V4m-6 6 6-6 6 6',
  rss: 'M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9M6 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z',
}
export const icon = (name: keyof typeof icons) =>
  `<svg class="icon ${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
export const portrait = '<img alt="" data-gary src="/assets/gary-curls-mist.svg" width="512" height="512">'
const headline = ['我是 Gary，', '歡迎回來聊天。']
const intro = ['聊聊最近玩的東西、一些生活、', '還有很多好奇。']
export const siteDescription = [...headline, ...intro].join('')
export const greeting = (hasPortrait: boolean) => `<section class="hello wrap" aria-label="歡迎">
  <div>
    <h1>${headline[0]}<span>${headline[1]}</span></h1>
    <p>${intro[0]}<span>${intro[1]}</span></p>
  </div>
  ${hasPortrait ? `<div class="portrait">
    <button type="button" id="look" title="點一下，換個造型" aria-label="幫 Gary 換個造型">${portrait}</button>
    <span class="sr" role="status" id="look-status"></span>
  </div>` : ''}
</section>`

// Small editorial illustrations for topic families. The linked heading supplies the accessible name.
export function thumbnail(topics: string[]) {
  const tags = topics.join(' ')
  const kind = /Web Audio/i.test(tags)
    ? 'sound'
    : /mail/i.test(tags)
      ? 'mail'
      : /careers/i.test(tags)
        ? 'chat'
        : /work|life|teaching/i.test(tags)
          ? 'people'
          : 'code'
  return `<img class="thumb" alt="" src="/assets/thumb-${kind}.svg" width="200" height="124">`
}
