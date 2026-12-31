const catalog = document.querySelector('[data-skill-catalog]')

if (catalog) {
  const filters = [...document.querySelectorAll('[data-skill-filter]')]
  const search = document.querySelector('[data-skill-search]')
  const visibleCount = document.querySelector('[data-skill-visible-count]')
  const empty = document.querySelector('[data-skill-empty]')
  const loadMore = document.querySelector('[data-skill-load-more]')
  const pageSize = 36
  const initialParams = new URLSearchParams(location.search)
  const initialCategory = initialParams.get('domain')
  let activeCategory = filters.some((button) => button.dataset.skillFilter === initialCategory)
    ? initialCategory
    : 'all'
  if (search) search.value = initialParams.get('q') ?? ''
  let allSkills = []
  let filtered = []
  let renderedCount = 0
  const formatBytes = (value) => {
    if (!value) return '0 B'
    if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`
    if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`
    return `${value} B`
  }

  const element = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  const cardFor = (skill) => {
    const card = element('article', 'sa-card')
    card.dataset.skillCard = ''
    card.dataset.category = skill.category
    card.dataset.skillId = skill.id

    const main = element('a', 'sa-card-main')
    main.href = skill.detailHref

    const top = element('div', 'sa-card-top')
    top.append(element('span', 'sa-card-category', skill.group))

    const title = element('h2', '', skill.name)
    const description = element('p', '', skill.description)
    const foot = element('div', 'sa-card-foot')
    foot.append(element('span', '', `${skill.category} · ${skill.sourceLabel}`))
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    arrow.setAttribute('class', 'icon')
    arrow.setAttribute('viewBox', '0 0 24 24')
    arrow.setAttribute('fill', 'none')
    arrow.setAttribute('stroke', 'currentColor')
    arrow.setAttribute('stroke-width', '1.7')
    arrow.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', 'M5 12h14M13 6l6 6-6 6')
    arrow.append(path)
    foot.append(arrow)

    const actions = element('div', 'sa-card-actions')
    const detail = element('a', 'sa-card-detail', '查看详情')
    detail.href = skill.detailHref
    const download = element('a', 'sa-card-download')
    download.href = skill.downloadHref
    download.download = skill.downloadName
    download.dataset.skillDownload = skill.id
    download.setAttribute('aria-label', `下载 ${skill.name} 技能包`)
    const downloadIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    downloadIcon.setAttribute('class', 'icon')
    downloadIcon.setAttribute('viewBox', '0 0 24 24')
    downloadIcon.setAttribute('fill', 'none')
    downloadIcon.setAttribute('stroke', 'currentColor')
    downloadIcon.setAttribute('stroke-width', '1.7')
    downloadIcon.setAttribute('aria-hidden', 'true')
    const downloadPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    downloadPath.setAttribute('d', 'M12 3v12m0 0 5-5m-5 5-5-5M4 20h16')
    downloadIcon.append(downloadPath)
    download.append(downloadIcon, element('span', '', `下载 · ${formatBytes(skill.downloadBytes)}`))

    main.append(top, title, description, foot)
    actions.append(detail, download)
    card.append(main, actions)
    return card
  }

  const renderNextPage = () => {
    const next = filtered.slice(renderedCount, renderedCount + pageSize)
    const fragment = document.createDocumentFragment()
    for (const skill of next) fragment.append(cardFor(skill))
    catalog.append(fragment)
    renderedCount += next.length
    if (loadMore) loadMore.hidden = renderedCount >= filtered.length
  }

  const applyFilters = () => {
    const query = search?.value.trim().toLocaleLowerCase('zh-CN') ?? ''
    filtered = allSkills.filter((skill) => {
      const matchesCategory = activeCategory === 'all' || skill.category === activeCategory
      const haystack = [
        skill.name,
        skill.description,
        skill.group,
        skill.category,
        skill.availability,
        skill.sourceLabel
      ]
        .join(' ')
        .toLocaleLowerCase('zh-CN')
      return matchesCategory && (!query || haystack.includes(query))
    })

    renderedCount = 0
    catalog.replaceChildren()
    if (visibleCount)
      visibleCount.textContent = new Intl.NumberFormat('zh-CN').format(filtered.length)
    if (empty) empty.hidden = filtered.length !== 0
    const params = new URLSearchParams()
    if (activeCategory !== 'all') params.set('domain', activeCategory)
    if (query) params.set('q', query)
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`)
    renderNextPage()
  }

  loadMore?.addEventListener('click', renderNextPage)

  for (const button of filters) {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.skillFilter ?? 'all'
      for (const candidate of filters) {
        candidate.setAttribute('aria-pressed', candidate === button ? 'true' : 'false')
      }
      applyFilters()
    })
  }

  search?.addEventListener('input', applyFilters)
  for (const button of filters) {
    button.setAttribute(
      'aria-pressed',
      button.dataset.skillFilter === activeCategory ? 'true' : 'false'
    )
  }

  fetch('assets/skill-catalog.json')
    .then((response) => {
      if (!response.ok) throw new Error(`Skill catalog failed: ${response.status}`)
      return response.json()
    })
    .then((skills) => {
      allSkills = skills
      filtered = skills
      applyFilters()
    })
    .catch((error) => {
      console.error('Skill catalog failed to render.', error)
      if (empty) {
        empty.hidden = false
        empty.textContent = '技能目录暂时无法载入，请刷新页面后重试。'
      }
      if (loadMore) loadMore.hidden = true
    })
}
