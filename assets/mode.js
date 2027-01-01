// Run before the stylesheets so a saved preference never fades in from the system theme.
function applyBlogMode(mode) {
  document.documentElement.dataset.garyMode = mode
  for (const icon of document.querySelectorAll('link[rel="icon"][data-mode]')) {
    icon.media = icon.dataset.mode === mode ? 'all' : 'not all'
  }
}
try {
  const mode = localStorage.getItem('gc-mode')
  if (mode === 'dark' || mode === 'light') applyBlogMode(mode)
} catch {}
