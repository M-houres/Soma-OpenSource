;(function () {
  try {
    var saved = localStorage.getItem('soma-theme')
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved
  } catch {}
})()
