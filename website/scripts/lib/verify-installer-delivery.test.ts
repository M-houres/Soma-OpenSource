import { describe, expect, it } from 'vitest'
import {
  isApprovedInstallerDelivery,
  isApprovedMacInstallerDelivery,
  publicInstallerUrl
} from './verify-installer-delivery.mjs'

const requestUrl =
  'https://soma.restin.top/app/stable/releases/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
const installerFile = 'Soma-1.6.3-win-x64-setup.exe'
const version = '1.6.3'

const approved = (finalUrl: string) =>
  isApprovedInstallerDelivery({ requestUrl, finalUrl, installerFile, version })

describe('installer delivery redirects', () => {
  it('accepts the same-origin cached download path', () => {
    expect(
      approved(
        'https://soma.restin.top/downloads/releases/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(true)
  })

  it('accepts the approved object-storage release path', () => {
    expect(
      approved(
        'https://soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com/release/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(true)
  })

  it('rejects object storage with a different version, content address or file name', () => {
    const host = 'https://soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com'
    expect(approved(`${host}/release/1.6.2/de7de35ddcab8c13/${installerFile}`)).toBe(false)
    expect(approved(`${host}/release/1.6.3/0000000000000000/${installerFile}`)).toBe(false)
    expect(approved(`${host}/release/1.6.3/de7de35ddcab8c13/other.exe`)).toBe(false)
  })

  it('rejects an unapproved object-storage host', () => {
    expect(
      approved(
        'https://another-bucket.cos.ap-chengdu.myqcloud.com/release/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(false)
  })

  it('rejects a different content address', () => {
    expect(
      approved(
        'https://soma.restin.top/downloads/releases/1.6.3/0000000000000000/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(false)
  })

  it('rejects a redirect to another release version', () => {
    expect(
      approved(
        'https://soma.restin.top/downloads/releases/1.6.2/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(false)
  })

  it('rejects an unrelated host', () => {
    expect(
      approved(
        'https://downloads.example.com/release/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(false)
  })

  it('rejects plain HTTP and a different filename', () => {
    expect(
      approved(
        'http://soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com/release/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      )
    ).toBe(false)
    expect(
      approved(
        'https://soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com/release/1.6.3/de7de35ddcab8c13/other.exe'
      )
    ).toBe(false)
  })

  it('rejects an unversioned or unhashed stable path', () => {
    expect(
      approved('https://soma.restin.top/downloads/releases/1.6.3/Soma-1.6.3-win-x64-setup.exe')
    ).toBe(false)
  })

  it('records the stable URL rather than the cache redirect', () => {
    expect(
      publicInstallerUrl({
        requestUrl,
        finalUrl:
          'https://soma.restin.top/downloads/releases/1.6.3/de7de35ddcab8c13/Soma-1.6.3-win-x64-setup.exe'
      })
    ).toBe(requestUrl)
  })
})

describe('macOS installer delivery redirects', () => {
  const macRequest = 'https://soma.restin.top/app/stable/releases/1.6.3/Soma-1.6.3-mac-arm64.dmg'
  const approvedMac = (finalUrl: string) =>
    isApprovedMacInstallerDelivery({
      requestUrl: macRequest,
      finalUrl,
      installerFile: 'Soma-1.6.3-mac-arm64.dmg',
      version: '1.6.3'
    })

  it('accepts the stable origin and its cached download path', () => {
    expect(approvedMac(macRequest)).toBe(true)
    expect(
      approvedMac('https://soma.restin.top/downloads/releases/1.6.3/Soma-1.6.3-mac-arm64.dmg')
    ).toBe(true)
  })

  it('accepts the approved object-storage version path', () => {
    expect(
      approvedMac(
        'https://soma-backup-restin-20261110-1259596337.cos.ap-chengdu.myqcloud.com/release/1.6.3/Soma-1.6.3-mac-arm64.dmg'
      )
    ).toBe(true)
  })

  it('rejects a different version, file name, host, or unversioned path', () => {
    expect(
      approvedMac('https://soma.restin.top/app/stable/releases/1.6.2/Soma-1.6.3-mac-arm64.dmg')
    ).toBe(false)
    expect(
      approvedMac('https://soma.restin.top/app/stable/releases/1.6.3/Soma-1.6.3-mac-x64.dmg')
    ).toBe(false)
    expect(
      approvedMac('https://downloads.example.com/releases/1.6.3/Soma-1.6.3-mac-arm64.dmg')
    ).toBe(false)
    expect(approvedMac('https://soma.restin.top/app/stable/Soma-1.6.3-mac-arm64.dmg')).toBe(false)
  })
})
