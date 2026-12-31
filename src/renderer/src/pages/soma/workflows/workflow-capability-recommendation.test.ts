import { describe, expect, it } from 'vitest'

import {
  recommendWorkflowCapabilities,
  type WorkflowCapabilityCandidate
} from './workflow-capability-recommendation'

const capability = (
  catalogKey: string,
  title: string,
  description: string,
  domain: string,
  subject: string,
  direction: string
): WorkflowCapabilityCandidate => ({
  catalogKey,
  title,
  description,
  domain,
  subject,
  direction
})

describe('workflow capability recommendations', () => {
  it('ranks a literature capability for an evidence synthesis step', () => {
    const recommendations = recommendWorkflowCapabilities(
      {
        title: '执行可复现的文献检索与证据综合',
        description: '检索、筛选并综合多来源文献，保留引用与检索记录。',
        domain: '证据综合'
      },
      [
        capability(
          'skill:literature-review',
          '文献综述',
          '检索、筛选并综合多来源文献，形成可追溯证据。',
          '证据、文献与学术传播',
          '文献研究',
          '检索与综述'
        ),
        capability(
          'skill:figure-style',
          '科研图表规范',
          '统一图表配色、字号和期刊规范。',
          '证据、文献与学术传播',
          '科学可视化',
          '期刊图表规范'
        ),
        capability(
          'skill:alphafold2',
          'AlphaFold2 蛋白质结构预测',
          '根据氨基酸序列预测三维结构。',
          '药物发现、结构与化学',
          '结构生物学',
          '结构预测'
        )
      ]
    )

    expect(recommendations[0]?.capability.catalogKey).toBe('skill:literature-review')
    expect(
      recommendations.some(({ capability: item }) => item.catalogKey === 'skill:alphafold2')
    ).toBe(false)
  })

  it('returns no recommendation when the capability text is unrelated', () => {
    const recommendations = recommendWorkflowCapabilities(
      {
        title: '检验混杂、偏倚和敏感性',
        description: '',
        domain: '临床流行病学'
      },
      [
        capability(
          'skill:proteinmpnn',
          'ProteinMPNN 蛋白序列设计',
          '根据蛋白骨架生成候选序列。',
          '药物发现、结构与化学',
          '蛋白质设计',
          '序列设计'
        )
      ]
    )

    expect(recommendations).toEqual([])
  })
})
