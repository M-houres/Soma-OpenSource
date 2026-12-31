import { describe, expect, it } from 'vitest'
import { publicSkillPresentation, requirementLabel } from './skill-presentation.mjs'

describe('public Skill detail presentation', () => {
  it('uses concrete official input, output and run notes', () => {
    expect(
      publicSkillPresentation({
        input: '单链、多链蛋白或蛋白复合物的氨基酸序列',
        output: 'PDB/mmCIF 结构、pLDDT/PAE/ipTM 可信度指标与运行日志',
        requirements: ['GPU 计算环境', 'ColabFold 运行依赖'],
        runNote: '计算量大、运行时间可能较长，并依赖外部 MSA 服务'
      })
    ).toEqual({
      input: '单链、多链蛋白或蛋白复合物的氨基酸序列',
      output: 'PDB/mmCIF 结构、pLDDT/PAE/ipTM 可信度指标与运行日志',
      requirements: ['GPU 计算环境', 'ColabFold 运行依赖'],
      runNote: '计算量大、运行时间可能较长，并依赖外部 MSA 服务'
    })
  })

  it('removes generic SKILL.md placeholders and internal requirements', () => {
    const presentation = publicSkillPresentation({
      input: '由该技能 SKILL.md 规定的科研数据、文件、序列、参数或研究材料',
      output: '按 SKILL.md 约定生成可核验的研究产物；实际结果必须在运行后检查。',
      requirements: ['由 SKILL.md 读取运行说明', 'internet', 'native-windows'],
      runNote: '结果需结合真实研究数据与任务运行记录核验。'
    })

    expect(presentation.input).toBe('由研究问题决定的具体数据、文件或参数。')
    expect(presentation.output).toBe(
      '分析结果、图表、报告与可追溯的研究记录；具体交付物由研究任务决定。'
    )
    expect(presentation.requirements).toEqual(['internet', 'native-windows'])
    expect(presentation.runNote).toBe('')
  })

  it('falls back safely when metadata is incomplete', () => {
    expect(publicSkillPresentation({})).toEqual({
      input: '由研究问题决定的具体数据、文件或参数。',
      output: '分析结果、图表、报告与可追溯的研究记录；具体交付物由研究任务决定。',
      requirements: ['具体的输入材料由研究问题决定', '运行环境由 Soma 在加入研究时检查'],
      runNote: ''
    })
  })

  it('translates internal runtime identifiers without leaking them', () => {
    expect(requirementLabel('native-windows')).toBe('Windows 本地运行')
    expect(requirementLabel('native-windows-gpu')).toBe('Windows 本地 GPU 运行')
    expect(requirementLabel('reference-workflow')).toBe('参考工作流')
    expect(requirementLabel('ColabFold 运行依赖')).toBe('ColabFold 运行依赖')
  })
})
