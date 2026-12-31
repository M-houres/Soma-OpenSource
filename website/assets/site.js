;(function () {
  'use strict'

  const menuButton = document.querySelector('[data-menu-toggle]')
  const menuPanel = document.querySelector('[data-menu-panel]')
  const closeMenu = () => {
    menuPanel?.classList.remove('open')
    menuButton?.setAttribute('aria-expanded', 'false')
  }
  menuButton?.addEventListener('click', () => {
    const open = !menuPanel?.classList.contains('open')
    menuPanel?.classList.toggle('open', open)
    menuButton.setAttribute('aria-expanded', String(open))
  })
  menuPanel?.addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu()
  })

  const caseFilter = document.querySelector('[data-case-filter]')
  if (caseFilter) {
    const cards = [...document.querySelectorAll('.case-card[data-domain]')]
    caseFilter.addEventListener('click', (event) => {
      const button = event.target.closest('[data-case-domain]')
      if (!button) return
      const domain = button.getAttribute('data-case-domain')
      for (const chip of caseFilter.querySelectorAll('[data-case-domain]')) {
        chip.classList.toggle('is-active', chip === button)
      }
      for (const card of cards) {
        card.hidden = domain !== 'all' && card.getAttribute('data-domain') !== domain
      }
    })
  }

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }

  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      const original = button.innerHTML
      try {
        await copyText(button.getAttribute('data-copy') || '')
        button.textContent = '已复制案例链接'
      } catch {
        button.textContent = '复制失败，请手动选择链接'
      }
      window.setTimeout(() => {
        button.innerHTML = original
      }, 1800)
    })
  }

  for (const region of document.querySelectorAll(
    '.rc-table-wrap, .rc-article pre, .docs-article pre, .tutorial-article pre'
  )) {
    if (!region.hasAttribute('tabindex')) region.setAttribute('tabindex', '0')
  }
})()
