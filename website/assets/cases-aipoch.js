const stage = document.querySelector('[data-case-stage]')

if (stage) {
  const cards = [...stage.querySelectorAll('[data-case-index]')]
  const previous = document.querySelector('[data-case-prev]')
  const next = document.querySelector('[data-case-next]')
  const position = document.querySelector('[data-case-position]')
  const title = document.querySelector('.uc-carousel-meta [data-case-title]')
  const domain = document.querySelector('.uc-carousel-meta [data-case-domain]')
  let activeIndex = 0
  let dragStartX = null
  let dragDistance = 0

  const render = () => {
    for (const [index, card] of cards.entries()) {
      let offset = index - activeIndex
      if (offset > cards.length / 2) offset -= cards.length
      if (offset < -cards.length / 2) offset += cards.length
      card.dataset.position =
        Math.abs(offset) <= 2 ? String(offset) : offset < 0 ? 'far-left' : 'far-right'
      card.tabIndex = index === activeIndex ? 0 : -1
      card.setAttribute('aria-hidden', index === activeIndex ? 'false' : 'true')
    }

    const activeCard = cards[activeIndex]
    if (!activeCard) return
    if (position) position.textContent = String(activeIndex + 1).padStart(2, '0')
    if (title) {
      title.textContent = activeCard.dataset.caseTitle ?? ''
      title.href = activeCard.href
    }
    if (domain) domain.textContent = activeCard.dataset.caseDomain ?? ''
    if (previous) previous.disabled = cards.length < 2
    if (next) next.disabled = cards.length < 2
  }

  const move = (direction) => {
    activeIndex = (activeIndex + direction + cards.length) % cards.length
    render()
  }

  previous?.addEventListener('click', () => move(-1))
  next?.addEventListener('click', () => move(1))

  stage.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') move(-1)
    if (event.key === 'ArrowRight') move(1)
  })

  stage.addEventListener('pointerdown', (event) => {
    dragStartX = event.clientX
    dragDistance = 0
    stage.setPointerCapture(event.pointerId)
  })

  stage.addEventListener('pointermove', (event) => {
    if (dragStartX === null) return
    dragDistance = event.clientX - dragStartX
  })

  stage.addEventListener('pointerup', (event) => {
    if (dragStartX === null) return
    if (Math.abs(dragDistance) >= 48) {
      move(dragDistance > 0 ? -1 : 1)
      event.preventDefault()
    }
    stage.releasePointerCapture(event.pointerId)
    dragStartX = null
  })

  stage.addEventListener('pointercancel', () => {
    dragStartX = null
    dragDistance = 0
  })

  render()
}
