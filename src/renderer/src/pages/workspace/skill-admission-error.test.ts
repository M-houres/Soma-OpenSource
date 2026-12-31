import { describe, expect, it } from 'vitest'

import zhHans from '../../../../shared/i18n/locales/zh-Hans.json'
import { localizeSkillAdmissionError, resolveSkillAdmissionRecovery } from './skill-admission-error'

const translate = (key: string, options?: Record<string, unknown>): string => {
  const template = (zhHans.renderer as Record<string, string>)[key] ?? key
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ''))
}
const translateEnglish = (key: string, options?: Record<string, unknown>): string =>
  key.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(options?.[name] ?? ''))

describe('Skill admission recovery', () => {
  it('points an unknown Skill at Skills settings', () => {
    const error =
      'Unknown Skill IDs: "personal-gsea". Remove them from this message, or install those Skills in Skills settings and try again.'
    expect(resolveSkillAdmissionRecovery(error)).toEqual({
      panel: 'skills',
      actionLabelKey: 'Skill settings'
    })
    expect(localizeSkillAdmissionError(error, translate)).toContain('未知技能 ID')
  })

  it('points an Expert scope failure at Expert settings', () => {
    const error =
      'Skill IDs not assigned to this Expert: "sql". Add them in the Expert\'s Skills settings, or remove them from this message.'
    expect(resolveSkillAdmissionRecovery(error)).toEqual({
      panel: 'specialists',
      actionLabelKey: 'Expert settings'
    })
    expect(localizeSkillAdmissionError(error, translate)).toContain('未分配给此专家')
  })

  it('turns one Main-disabled Skill into concise localized recovery copy', () => {
    const error =
      'Unavailable Skill IDs: "disabled-skill" (disabled for the Main Agent). Enable or repair them in Skills settings, or remove them from this message.'
    expect(resolveSkillAdmissionRecovery(error)).toEqual({
      panel: 'skills',
      actionLabelKey: 'Skill settings',
      skillId: 'disabled-skill'
    })
    const localized = localizeSkillAdmissionError(error, translate)
    expect(localized).toContain('技能“disabled-skill”未对主智能体启用')
    expect(localized).not.toContain('disabled for the Main Agent')
    expect(localizeSkillAdmissionError(error, translateEnglish)).toBe(
      'Skill "disabled-skill" is not available to the Main Agent.'
    )
    expect(
      resolveSkillAdmissionRecovery('Skill "disabled-skill" is not available to the Main Agent.')
    ).toEqual({
      panel: 'skills',
      actionLabelKey: 'Skill settings',
      skillId: 'disabled-skill'
    })
  })

  it('strips internal unavailable reasons from grouped Skill errors', () => {
    const error =
      'Unavailable Skill IDs: "first" (installed but unavailable), "second" (Connector is not provisioned). Enable or repair them in Skills settings, or remove them from this message.'
    const localized = localizeSkillAdmissionError(error, translateEnglish)

    expect(localized).toContain('"first", "second"')
    expect(localized).not.toContain('installed but unavailable')
    expect(localized).not.toContain('Connector is not provisioned')
  })

  it('localizes a bound Expert failure and offers Expert settings', () => {
    const error =
      'The bound Specialist is unavailable. Enable or repair it in Expert settings, or switch this Session to the Main Agent.'
    expect(resolveSkillAdmissionRecovery(error)?.panel).toBe('specialists')
    expect(localizeSkillAdmissionError(error, translate)).toContain('绑定的专家不可用')
  })
})
