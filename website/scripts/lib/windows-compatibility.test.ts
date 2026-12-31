import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  compatibilityReason,
  detectWindowsCompatibility,
  getWindowsCompatibility
} from '../../assets/windows-compatibility.js'

const websiteRoot = fileURLToPath(new URL('../../', import.meta.url))

describe('Windows installer compatibility', () => {
  it('identifies unsupported Windows versions before download', () => {
    for (const [version, name] of [
      ['Windows NT 6.0', 'Windows Vista'],
      ['Windows NT 6.1', 'Windows 7'],
      ['Windows NT 6.2', 'Windows 8'],
      ['Windows NT 6.3', 'Windows 8.1']
    ]) {
      expect(
        detectWindowsCompatibility({
          userAgent: `Mozilla/5.0 (${version}; Win64; x64)`
        })
      ).toMatchObject({
        status: 'incompatible',
        reason: 'windows-version',
        osName: name
      })
    }
  })

  it('uses Client Hints to reject 32-bit and Windows 10 ARM', () => {
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Windows',
        platformVersion: '10.0.0',
        architecture: 'x86',
        bitness: '32'
      })
    ).toMatchObject({
      status: 'incompatible',
      reason: 'windows-x86'
    })
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; ARM64)',
        platform: 'Windows',
        platformVersion: '10.0.0',
        architecture: 'arm',
        bitness: '64'
      })
    ).toMatchObject({
      status: 'incompatible',
      reason: 'windows-arm64-windows-10'
    })
  })

  it('accepts Windows 10 and 11 on 64-bit x64', () => {
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Windows',
        platformVersion: '10.0.0',
        architecture: 'x64',
        bitness: '64'
      }).status
    ).toBe('compatible')
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Windows',
        platformVersion: '15.0.0',
        architecture: 'x64',
        bitness: '64'
      }).status
    ).toBe('compatible')
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        platform: 'Windows',
        platformVersion: '15.0.0',
        architecture: 'x86',
        bitness: '64'
      })
    ).toMatchObject({
      status: 'compatible',
      architecture: 'x64'
    })
  })

  it('allows Windows 11 ARM64 through Windows x64 emulation', () => {
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; ARM64)',
        platform: 'Windows',
        platformVersion: '15.0.0',
        architecture: 'arm',
        bitness: '64'
      })
    ).toMatchObject({
      status: 'compatible',
      reason: 'windows-11-arm64-emulation',
      architecture: 'arm64'
    })
  })

  it('does not reject ARM64 from the reduced User-Agent when the Windows release is unknown', () => {
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; ARM64)'
      })
    ).toMatchObject({
      status: 'unknown',
      reason: 'arm64-version-unknown'
    })
  })

  it('reads high-entropy Client Hints when available', async () => {
    const result = await getWindowsCompatibility({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      userAgentData: {
        platform: 'Windows',
        getHighEntropyValues: async () => ({
          platformVersion: '10.0.0',
          architecture: 'x86',
          bitness: '32'
        })
      }
    })
    expect(result).toMatchObject({
      status: 'incompatible',
      reason: 'windows-x86'
    })
  })

  it('falls back to the user agent when Client Hints fail', async () => {
    const result = await getWindowsCompatibility({
      userAgent: 'Mozilla/5.0 (Windows NT 6.1; Win64; x64)',
      userAgentData: {
        platform: 'Windows',
        getHighEntropyValues: async () => {
          throw new Error('not available')
        }
      }
    })
    expect(result).toMatchObject({
      status: 'incompatible',
      reason: 'windows-version',
      osName: 'Windows 7'
    })
  })

  it('does not block downloads when the browser cannot identify the system', () => {
    expect(detectWindowsCompatibility({ userAgent: 'Mozilla/5.0' }).status).toBe('unknown')
    expect(
      detectWindowsCompatibility({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0)'
      }).status
    ).toBe('unknown')
  })

  it('gives a specific explanation for each supported failure class', () => {
    expect(
      compatibilityReason({
        status: 'incompatible',
        reason: 'windows-version',
        osName: 'Windows 7'
      })
    ).toContain('Windows 7')
    expect(
      compatibilityReason({
        status: 'incompatible',
        reason: 'windows-x86'
      })
    ).toContain('32 位 Windows')
    expect(
      compatibilityReason({
        status: 'incompatible',
        reason: 'windows-arm'
      })
    ).toContain('32 位 ARM')
    expect(
      compatibilityReason({
        status: 'incompatible',
        reason: 'windows-arm64-windows-10'
      })
    ).toContain('Windows 10 ARM64')
  })

  it('marks every generated direct Windows installer link and includes the guard', () => {
    const directInstallerLinks = []
    for (const file of readdirSync(websiteRoot).filter((name) => name.endsWith('.html'))) {
      const html = readFileSync(`${websiteRoot}/${file}`, 'utf8')
      directInstallerLinks.push(
        ...(html.match(
          /<a\b[^>]*href="https:\/\/soma\.restin\.top\/[^"]*win-x64-setup\.exe[^"]*"[^>]*>/g
        ) ?? [])
      )
    }
    expect(directInstallerLinks.length).toBeGreaterThan(0)
    for (const link of directInstallerLinks) {
      expect(link).toContain('data-soma-installer-link="win-x64"')
    }

    const installPage = readFileSync(`${websiteRoot}/docs-install.html`, 'utf8')
    expect(installPage).toContain('assets/windows-compatibility.js')
    expect(installPage).toContain('data-soma-compatibility-dialog')
    expect(installPage).toContain('Windows 11 ARM64 可通过系统 x64 模拟运行')
    expect(installPage).toContain('Windows 10 最低要求 build 19041')
    const troubleshootingPage = readFileSync(`${websiteRoot}/docs-troubleshooting.html`, 'utf8')
    expect(troubleshootingPage).toContain('assets/diagnose-soma-windows.ps1')
    expect(existsSync(`${websiteRoot}/assets/diagnose-soma-windows.ps1`)).toBe(true)
  })
})
