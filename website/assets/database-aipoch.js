const catalog = document.querySelector('[data-database-catalog]')

if (catalog) {
  const filters = [...document.querySelectorAll('[data-database-domain]')]
  const search = document.querySelector('[data-database-search]')
  const accessSelect = document.querySelector('[data-database-access]')
  const visibleCount = document.querySelector('[data-database-visible-count]')
  const empty = document.querySelector('[data-database-empty]')
  const loadMore = document.querySelector('[data-database-load-more]')
  const pageSize = 24
  const accessLabels = {
    direct: '公开直取',
    login: '需要账号',
    application: '申请后使用',
    paid: '订阅或付费',
    directory: '官方入口'
  }
  const initialParams = new URLSearchParams(location.search)
  const initialDomain = initialParams.get('domain')
  let activeDomain = filters.some((button) => button.dataset.databaseDomain === initialDomain)
    ? initialDomain
    : 'all'
  if (search) search.value = initialParams.get('q') ?? ''
  if (accessSelect) accessSelect.value = initialParams.get('access') ?? 'all'
  let allSources = []
  let filtered = []
  let renderedCount = 0

  const element = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  const arrowSvg = () => {
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    arrow.setAttribute('class', 'icon db-card-arrow')
    arrow.setAttribute('viewBox', '0 0 24 24')
    arrow.setAttribute('fill', 'none')
    arrow.setAttribute('stroke', 'currentColor')
    arrow.setAttribute('stroke-width', '1.7')
    arrow.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', 'M5 12h14M13 6l6 6-6 6')
    arrow.append(path)
    return arrow
  }

  const cardFor = (source) => {
    const card = element('a', 'db-card')
    card.href = source.officialHome
    card.target = '_blank'
    card.rel = 'noopener noreferrer'
    card.setAttribute('aria-label', `打开 ${source.name} 官方来源`)

    const top = element('div', 'db-card-top')
    top.append(
      element('span', 'db-monogram', source.monogram || source.name.slice(0, 2)),
      element('span', 'db-card-domain', source.categoryLabel)
    )

    const name = element('h2', '', source.name)
    const english = element('span', 'db-card-english', source.englishName)
    const type = element('p', '', source.resourceType)
    const meta = element('div', 'db-card-meta')
    const access = element('span', '', accessLabels[source.accessState] || '查看来源')
    access.dataset.access = source.accessState
    meta.append(access, element('span', '', source.dataLevel))
    const foot = element('div', 'db-card-foot')
    foot.append(element('span', '', source.accessMode), arrowSvg())
    card.append(top, name, english, type, meta, foot)
    return card
  }

  const renderNextPage = () => {
    const next = filtered.slice(renderedCount, renderedCount + pageSize)
    const fragment = document.createDocumentFragment()
    for (const source of next) fragment.append(cardFor(source))
    catalog.append(fragment)
    renderedCount += next.length
    if (loadMore) loadMore.hidden = renderedCount >= filtered.length
  }

  const applyFilters = () => {
    const query = search?.value.trim().toLocaleLowerCase('zh-CN') ?? ''
    const access = accessSelect?.value ?? 'all'
    filtered = allSources.filter((source) => {
      const matchesDomain = activeDomain === 'all' || source.domainId === activeDomain
      const matchesAccess = access === 'all' || source.accessState === access
      const haystack = [
        source.name,
        source.englishName,
        source.categoryLabel,
        source.resourceType,
        source.dataLevel,
        source.accessMode,
        source.summary
      ]
        .join(' ')
        .toLocaleLowerCase('zh-CN')
      return matchesDomain && matchesAccess && (!query || haystack.includes(query))
    })

    renderedCount = 0
    catalog.replaceChildren()
    if (visibleCount) {
      visibleCount.textContent = new Intl.NumberFormat('zh-CN').format(filtered.length)
    }
    if (empty) empty.hidden = filtered.length !== 0
    const params = new URLSearchParams()
    if (activeDomain !== 'all') params.set('domain', activeDomain)
    if (query) params.set('q', query)
    if (access !== 'all') params.set('access', access)
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}`)
    renderNextPage()
  }

  loadMore?.addEventListener('click', renderNextPage)

  for (const button of filters) {
    button.addEventListener('click', () => {
      activeDomain = button.dataset.databaseDomain ?? 'all'
      for (const candidate of filters) {
        candidate.setAttribute('aria-pressed', candidate === button ? 'true' : 'false')
      }
      applyFilters()
    })
  }

  search?.addEventListener('input', applyFilters)
  accessSelect?.addEventListener('change', applyFilters)
  for (const button of filters) {
    button.setAttribute(
      'aria-pressed',
      button.dataset.databaseDomain === activeDomain ? 'true' : 'false'
    )
  }

  fetch('assets/database-catalog.json')
    .then((response) => {
      if (!response.ok) throw new Error(`Database catalog failed: ${response.status}`)
      return response.json()
    })
    .then((sources) => {
      allSources = sources
      filtered = sources
      applyFilters()
    })
    .catch((error) => {
      console.error('Database catalog failed to render.', error)
      if (catalog) {
        const message = element(
          'p',
          'db-empty',
          '数据目录暂时无法载入，请下载 Soma 在应用内查看全部来源。'
        )
        catalog.replaceChildren(message)
      }
      if (loadMore) loadMore.hidden = true
    })
}
