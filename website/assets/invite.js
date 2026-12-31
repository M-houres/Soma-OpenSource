;(function () {
  'use strict'

  const codeNode = document.querySelector('[data-invite-code]')
  const stateNode = document.querySelector('[data-invite-state]')
  const messageNode = document.querySelector('[data-invite-message]')
  const inviteeNode = document.querySelector('[data-invitee-reward]')
  const inviterNode = document.querySelector('[data-inviter-reward]')
  const visibilityNode = document.querySelector('[data-invite-visibility]')
  const copyCodeButton = document.querySelector('[data-copy-invite-code]')
  const copyLinkButton = document.querySelector('[data-copy-invite-link]')
  const lookupForm = document.querySelector('[data-invite-lookup]')
  const lookupInput = document.querySelector('#invite-lookup-code')
  const codePattern = /^[A-Z0-9_-]{4,64}$/u
  let activeCode = ''
  let activeInviteUrl = ''
  let visitRecorded = false

  const normalizeCode = (value) =>
    String(value || '')
      .trim()
      .toUpperCase()
  const formatPoints = (value) =>
    Number.isFinite(Number(value))
      ? new Intl.NumberFormat('zh-CN').format(Number(value)) + ' 点'
      : '—'

  const copyText = async (text) => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        // Fall through to the legacy copy path when the Clipboard API is unavailable.
      }
    }
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }

  const feedback = async (button, text, successLabel) => {
    if (!button) return
    const original = button.innerHTML
    try {
      const copied = await copyText(text)
      button.textContent = copied ? successLabel : '复制失败，请手动选择'
    } catch {
      button.textContent = '复制失败，请手动选择'
    }
    window.setTimeout(() => {
      button.innerHTML = original
    }, 1800)
  }

  const visitorKey = () => {
    const storageKey = 'soma-invite-visitor'
    try {
      const current = localStorage.getItem(storageKey)
      if (/^[a-f0-9]{32}$/u.test(current || '')) return current
    } catch {
      // Storage can be blocked in private or embedded browsing contexts.
    }
    let value = ''
    if (globalThis.crypto?.getRandomValues) {
      const bytes = crypto.getRandomValues(new Uint8Array(16))
      value = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    } else {
      value =
        `${Date.now().toString(16)}${Math.random().toString(16).slice(2).padEnd(20, '0')}`.slice(
          0,
          32
        )
    }
    try {
      localStorage.setItem(storageKey, value)
    } catch {
      // The visitor key remains valid for this page load when persistence is blocked.
    }
    return value
  }

  const recordVisit = (code) => {
    if (visitRecorded || !code) return
    visitRecorded = true
    void fetch('/v1/growth/invite-visits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        code,
        visitorKey: visitorKey(),
        referrer: document.referrer || undefined,
        channel: 'invite_page'
      }),
      keepalive: true
    }).catch(() => {})
  }

  const setLoadingState = (code) => {
    activeCode = code
    activeInviteUrl = ''
    if (codeNode) codeNode.textContent = code || '—'
    if (stateNode) stateNode.textContent = code ? '正在读取' : '等待邀请码'
    if (messageNode) {
      messageNode.textContent = code
        ? '正在向 Soma 服务读取这张邀请的实时奖励配置…'
        : '邀请码会显示在这里。你也可以下载 Soma 后，在账号页输入朋友分享的邀请码。'
    }
    if (inviteeNode) inviteeNode.textContent = '—'
    if (inviterNode) inviterNode.textContent = '—'
    if (visibilityNode) visibilityNode.textContent = code ? '读取中' : '等待邀请码'
    if (copyCodeButton) copyCodeButton.disabled = !code
    if (copyLinkButton) copyLinkButton.disabled = !code
  }

  const showInvalid = (code) => {
    activeCode = ''
    activeInviteUrl = ''
    if (codeNode) codeNode.textContent = code || '—'
    if (stateNode) stateNode.textContent = '邀请不可用'
    if (messageNode)
      messageNode.textContent =
        '没有找到这个邀请码。请核对大小写和字符后重试，或向分享者重新获取链接。'
    if (inviteeNode) inviteeNode.textContent = '—'
    if (inviterNode) inviterNode.textContent = '—'
    if (visibilityNode) visibilityNode.textContent = '未找到'
    if (copyCodeButton) copyCodeButton.disabled = true
    if (copyLinkButton) copyLinkButton.disabled = true
  }

  const loadInvite = async (rawCode) => {
    const code = normalizeCode(rawCode)
    if (!code) {
      setLoadingState('')
      return
    }
    if (!codePattern.test(code)) {
      showInvalid(code)
      return
    }
    setLoadingState(code)
    if (lookupInput) lookupInput.value = code
    const url = new URL(window.location.href)
    url.searchParams.set('code', code)
    window.history.replaceState(null, '', url)
    activeInviteUrl = url.toString()

    try {
      const response = await fetch(`/v1/catalog/invites/${encodeURIComponent(code)}`, {
        headers: { accept: 'application/json' }
      })
      if (response.status === 404) {
        showInvalid(code)
        return
      }
      if (!response.ok) throw new Error(`invite_http_${response.status}`)
      const payload = await response.json()
      const invite = payload?.invite
      if (!invite || typeof invite !== 'object') throw new Error('invite_payload_invalid')
      activeCode = String(invite.code || code)
      if (codeNode) codeNode.textContent = activeCode
      if (stateNode) stateNode.textContent = invite.available ? '可以兑换' : '当前不可兑换'
      if (inviteeNode) inviteeNode.textContent = formatPoints(invite.inviteeRewardPoints)
      if (inviterNode) inviterNode.textContent = formatPoints(invite.inviterRewardPoints)
      if (messageNode) {
        messageNode.textContent = invite.available
          ? '这张邀请有效。下载 Soma，用手机号登录后打开账号页，粘贴邀请码即可兑换。'
          : '这张邀请当前已暂停、过期或不在可兑换时段。你仍可以下载 Soma，但请向分享者确认最新邀请。'
      }
      if (visibilityNode) visibilityNode.textContent = invite.available ? '有效邀请' : '暂不可用'
      if (copyCodeButton) copyCodeButton.disabled = false
      if (copyLinkButton) copyLinkButton.disabled = false
      if (invite.available) recordVisit(activeCode)
    } catch {
      if (stateNode) stateNode.textContent = '读取失败'
      if (messageNode)
        messageNode.textContent = '暂时无法读取邀请信息。请稍后刷新重试；下载和桌面端登录不受影响。'
      if (visibilityNode) visibilityNode.textContent = '连接异常'
      if (copyCodeButton) copyCodeButton.disabled = !activeCode
      if (copyLinkButton) copyLinkButton.disabled = !activeCode
    }
  }

  copyCodeButton?.addEventListener('click', () => {
    if (activeCode) void feedback(copyCodeButton, activeCode, '邀请码已复制')
  })
  copyLinkButton?.addEventListener('click', () => {
    if (activeInviteUrl) void feedback(copyLinkButton, activeInviteUrl, '邀请链接已复制')
  })
  lookupForm?.addEventListener('submit', (event) => {
    event.preventDefault()
    const formData = new FormData(lookupForm)
    void loadInvite(formData.get('code'))
  })

  const initialCode = new URLSearchParams(window.location.search).get('code') || ''
  void loadInvite(initialCode)
})()
