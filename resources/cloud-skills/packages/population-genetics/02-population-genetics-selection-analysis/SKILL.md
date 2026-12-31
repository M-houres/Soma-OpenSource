---
name: "自然选择信号分析"
displayName: "自然选择信号分析"
description: "当用户需要检测近期或长期自然选择信号并整合频率谱、单倍型和群体分化证据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0244"
    group: "群体遗传学"
    phase: "acquire"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "02-population-genetics-selection-analysis"
---

# 自然选择信号分析

> Soma 云市场技能 · SOMA-SK-0244 · 群体遗传学

若样本来自环境梯度、地理网格或多个相关群体，先读取[景观基因组学与物种界定](references/景观基因组学与物种界定.md)，先分离空间结构、环境关联与物种边界问题。

依据时间尺度和数据条件选统计量：iHS/XP-EHH 依赖相位和单倍型，FST/PBS 比较群体分化，SFS 方法需要祖先等位基因和人口史背景。

每个统计量在合适的频率、重组和群体范围内标准化。候选阈值优先来自匹配的基因组背景或中性模拟，而不是跨研究照搬。长程 LD、背景选择、瓶颈和局部低重组都可产生类似信号。

整合不同原理证据，并检查相位、样本量、祖先状态、基因组可比性和注释密度。交付候选区域、统计量、经验/模拟分位、重叠基因和人口史敏感性。极端统计量是选择候选，不等于已证明适应机制。
