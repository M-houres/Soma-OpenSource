;(function () {
  'use strict'

  const root = document.querySelector('[data-home-demo]')
  if (!root) return

  const question = root.querySelector('[data-demo-question]')
  const lines = [...root.querySelectorAll('.answer .line')]
  const prompt = root.querySelector('[data-demo-prompt]')
  const send = root.querySelector('[data-demo-send]')
  const composer = root.querySelector('[data-demo-composer]')
  const replay = root.querySelector('[data-demo-replay]')
  const userMessage = root.querySelector('.msg-user')
  const aiMessage = root.querySelector('.msg-ai')
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  let revealTimers = []

  const reset = () => {
    for (const timer of revealTimers) clearTimeout(timer)
    revealTimers = []
    for (const line of lines) line.classList.remove('show')
    userMessage.classList.remove('show')
    aiMessage.classList.remove('show')
  }

  const queueReveal = (callback, delay) => {
    revealTimers.push(setTimeout(callback, delay))
  }

  const revealConversation = ({ userDelay = 60, aiDelay = 300, lineDelay = 430 } = {}) => {
    reset()
    if (reduceMotion) {
      userMessage.classList.add('show')
      aiMessage.classList.add('show')
      for (const line of lines) line.classList.add('show')
      return
    }

    queueReveal(() => userMessage.classList.add('show'), userDelay)
    queueReveal(() => aiMessage.classList.add('show'), aiDelay)
    lines.forEach((line, lineIndex) => {
      queueReveal(() => line.classList.add('show'), lineDelay + lineIndex * 68)
    })
  }

  const ask = () => {
    const text = prompt.value.trim()
    if (!text) {
      prompt.focus()
      return
    }
    question.textContent = text
    prompt.value = ''
    send.classList.remove('ready')
    revealConversation({ userDelay: 40, aiDelay: 280, lineDelay: 410 })
  }

  prompt.addEventListener('input', () => {
    send.classList.toggle('ready', prompt.value.trim().length > 0)
  })
  prompt.addEventListener('focus', () => composer.classList.add('focus'))
  prompt.addEventListener('blur', () => composer.classList.remove('focus'))
  prompt.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault()
      ask()
    }
  })
  send.addEventListener('click', ask)
  replay.addEventListener('click', () => revealConversation())

  const closeMenus = () => {
    for (const menu of root.querySelectorAll('.menu.open')) menu.classList.remove('open')
  }
  for (const button of root.querySelectorAll('[data-demo-menu]')) {
    button.addEventListener('click', (event) => {
      event.stopPropagation()
      const menu = button.parentElement
      const shouldOpen = !menu.classList.contains('open')
      closeMenus()
      menu.classList.toggle('open', shouldOpen)
    })
  }
  root.addEventListener('click', (event) => {
    if (!event.target.closest('[data-demo-menu]')) closeMenus()
  })

  root.classList.add('demo-motion-ready')
  requestAnimationFrame(() => {
    revealConversation({ userDelay: 520, aiDelay: 760, lineDelay: 900 })
  })
})()
