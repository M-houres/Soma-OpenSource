import { describe, expect, it } from 'vitest'
import { buildSomaData } from './soma-data.mjs'

const data = buildSomaData()

describe('Soma website Skill metadata', () => {
  it('uses official inputs, outputs and requirements instead of a shared detail template', () => {
    const skill = data.skills.find((candidate) => candidate.id === 'alphafold2')

    expect(skill).toMatchObject({
      input: '单链、多链蛋白或蛋白复合物的氨基酸序列',
      output: 'PDB/mmCIF 结构、pLDDT/PAE/ipTM 可信度指标与运行日志',
      requirements: ['GPU 计算环境', 'ColabFold 运行依赖', '可访问外部 MSA 服务'],
      runNote: '计算量大、运行时间可能较长，并依赖外部 MSA 服务'
    })
  })

  it('carries translated runtime requirements that the detail page can show publicly', () => {
    const skillWithRuntime = data.skills.find((candidate) =>
      candidate.requirements.some((requirement) => /^Windows (本地|后台)/u.test(requirement))
    )

    expect(skillWithRuntime).toBeDefined()
    expect(
      data.skills.every((skill) =>
        skill.requirements.every((requirement) => !requirement.startsWith('native-windows'))
      )
    ).toBe(true)
  })

  it('does not expose internal-only Skills', () => {
    expect(data.skills.every((skill) => !skill.id.startsWith('internal-'))).toBe(true)
  })

  it('labels public Skill evidence without claiming unverified work passed', () => {
    const allowedLabels = new Set(['工作流验证', '语法通过', '参考收录', '依赖待完善', '官方收录'])

    expect(data.skills.every((skill) => allowedLabels.has(skill.evidenceLabel))).toBe(true)
    expect(data.skills.find((skill) => skill.id === 'alphafold2')?.evidenceLabel).toBe('参考收录')
    expect(data.skills.some((skill) => skill.evidenceLabel === '官方收录')).toBe(true)
  })
})
