import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { chromium } from 'playwright'

const baseUrl = (
  process.argv.find((value) => value.startsWith('--base-url='))?.slice(11) ??
  'http://127.0.0.1:4173'
).replace(/\/+$/u, '')
const evidenceArg = process.argv.find((value) => value.startsWith('--evidence-dir='))?.slice(15)
const evidenceDir = resolve(evidenceArg ?? '.artifacts/website-visual-contract')
const browserExecutable =
  process.argv.find((value) => value.startsWith('--browser-executable='))?.slice(21) ??
  process.env.SOMA_VISUAL_BROWSER_EXECUTABLE
const pages = [
  'index.html',
  'about.html',
  'integrity.html',
  'terms.html',
  'privacy.html',
  'invite.html',
  '404.html',
  'skills.html',
  'skills/scanpy.html',
  'databases.html',
  'research-cases.html',
  'research-case-pathology.html',
  'research-case-spatial.html',
  'research-case-single-cell.html',
  'research-case-pancancer.html',
  'tutorials.html',
  'docs.html'
]
const viewports = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'tablet', width: 1024, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
]
const failures = []
const measurements = []

const check = (condition, message) => {
  if (!condition) failures.push(message)
}

const channel = (hex) => {
  const value = Number.parseInt(hex, 16) / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}
const luminance = (hex) =>
  0.2126 * channel(hex.slice(0, 2)) +
  0.7152 * channel(hex.slice(2, 4)) +
  0.0722 * channel(hex.slice(4, 6))
const contrast = (foreground, background) => {
  const a = luminance(foreground)
  const b = luminance(background)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}
const readHex = (value) => /^#[0-9a-f]{6}$/iu.exec(value.trim())?.[0].slice(1) ?? null

mkdirSync(evidenceDir, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  ...(browserExecutable ? { executablePath: browserExecutable } : {})
})

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport })
    for (const file of pages) {
      const page = await context.newPage()
      const consoleErrors = []
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text())
      })
      page.on('pageerror', (error) => consoleErrors.push(error.message))
      await page.goto(`${baseUrl}/${file}`, { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      if (file === 'skills.html') await page.waitForSelector('.sa-card')

      const result = await page.evaluate(() => {
        const box = (selector) => {
          const element = document.querySelector(selector)
          if (!element) return null
          const rect = element.getBoundingClientRect()
          const style = getComputedStyle(element)
          return {
            y: Math.round(rect.y),
            bottom: Math.round(rect.bottom),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            fontSize: Number.parseFloat(style.fontSize),
            lineHeight: Number.parseFloat(style.lineHeight),
            color: style.color,
            background: style.backgroundColor
          }
        }
        const root = getComputedStyle(document.documentElement)
        const variable = (name) => root.getPropertyValue(name).trim()
        return {
          title: document.title,
          h1: box('main h1'),
          hero: box('main > section:first-child'),
          topbar: box('.topbar-inner'),
          firstCard: box(
            '.sa-card, .db-card, .spx-card, .sp-card, .database-preview-card, .connector-card'
          ),
          legacyBlocks: {
            executionRecord: Boolean(document.querySelector('.execution-record')),
            shotRail: Boolean(document.querySelector('.sp-shot-rail')),
            metrics: Boolean(document.querySelector('.sp-metrics')),
            categorySummary: Boolean(document.querySelector('.sp-group-category-grid'))
          },
          overflow: {
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth
          },
          colors: {
            paper: variable('--paper'),
            ink: variable('--ink'),
            muted: variable('--muted'),
            faint: variable('--faint'),
            accent: variable('--accent')
          },
          belowMinimumText: [...document.querySelectorAll('main *')]
            .filter((element) => {
              const text = (element.textContent ?? '').trim()
              if (!text || element.children.length > 0) return false
              if (element.closest('.visually-hidden')) return false
              // HTML diagrams are exposed as a single labelled image; their internal labels
              // are decorative and intentionally compact.
              if (element.closest('[role="img"]')) return false
              const style = getComputedStyle(element)
              return style.display !== 'none' && Number.parseFloat(style.fontSize) < 12
            })
            .slice(0, 10)
            .map(
              (element) =>
                `${element.tagName.toLowerCase()}:${element.textContent.trim().slice(0, 24)}`
            )
        }
      })

      const key = `${file}-${viewport.name}`
      await page.screenshot({
        path: resolve(evidenceDir, `${file.replace('.html', '')}-${viewport.name}.png`),
        fullPage: false
      })
      measurements.push({ key, ...result })
      check(
        result.overflow.scrollWidth <= result.overflow.clientWidth + 1,
        `${key}: horizontal overflow`
      )
      check(consoleErrors.length === 0, `${key}: console ${consoleErrors.join(' | ')}`)
      check(Boolean(result.h1), `${key}: missing h1`)
      check(
        result.topbar?.height === (viewport.name === 'mobile' ? 64 : 72),
        `${key}: topbar height ${result.topbar?.height ?? 'missing'} does not match the shared contract`
      )
      check(
        result.topbar?.width <= (viewport.name === 'desktop' ? 1121 : viewport.width + 1),
        `${key}: topbar width ${result.topbar?.width ?? 'missing'} exceeds the shared contract`
      )
      check(
        result.belowMinimumText.length === 0,
        `${key}: text below 12px (${result.belowMinimumText.join(' | ')})`
      )

      const removedBlocks =
        file === 'index.html'
          ? ['executionRecord', 'shotRail', 'metrics']
          : file === 'skills.html'
            ? ['categorySummary']
            : []
      for (const block of removedBlocks) {
        check(!result.legacyBlocks[block], `${key}: removed ${block} block is still rendered`)
      }

      for (const token of ['paper', 'ink', 'muted', 'faint', 'accent']) {
        check(
          Boolean(readHex(result.colors[token])),
          `${key}: ${token} is not an opaque six-digit hex`
        )
      }
      if (
        ['paper', 'ink', 'muted', 'faint', 'accent'].every((token) => readHex(result.colors[token]))
      ) {
        const paper = readHex(result.colors.paper)
        for (const token of ['ink', 'muted', 'faint', 'accent']) {
          const ratio = contrast(readHex(result.colors[token]), paper)
          check(ratio >= 4.5, `${key}: ${token} contrast ${ratio.toFixed(2)} is below 4.5`)
        }
      }

      if (viewport.name === 'desktop') {
        check(
          result.h1.fontSize <= 96,
          `${key}: h1 ${result.h1.fontSize}px exceeds the 96px ceiling`
        )
        check(
          result.h1.fontSize >= 44,
          `${key}: h1 ${result.h1.fontSize}px is below the 44px floor`
        )
        if (file === 'index.html') {
          check(
            result.hero.height >= 420 && result.hero.height <= 1350,
            `${key}: hero height ${result.hero.height}px is outside 420-1350`
          )
        }
        if (file === 'skills.html') {
          check(
            result.hero.height <= 620,
            `${key}: catalog hero ${result.hero.height}px is too tall`
          )
          check(result.firstCard.y <= 1000, `${key}: first skill starts at ${result.firstCard.y}px`)
        }
      }

      await page.close()
    }
    await context.close()
  }
} finally {
  await browser.close()
}

writeFileSync(
  resolve(evidenceDir, 'verification.json'),
  `${JSON.stringify({ checkedAt: new Date().toISOString(), baseUrl, failures, measurements }, null, 2)}\n`,
  'utf8'
)
console.log(
  `[website:visual] pages=${pages.length} viewports=${viewports.length} failures=${failures.length}`
)
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log(`[website:visual] evidence=${evidenceDir}`)
}
