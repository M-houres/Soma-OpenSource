---
name: "泛基因组与共线性分析"
displayName: "泛基因组与共线性分析"
description: "当用户需要比较多个基因组的核心/可变序列、结构差异、基因家族和共线性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0269"
    group: "比较基因组与进化"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "genomics-pangenome-synteny"
    legacyId: "codar-genomics-skill-c603eced80b6"
---

# 泛基因组与共线性分析

> Soma 云市场技能 · SOMA-SK-0269 · 比较基因组与进化

只有质量和注释流程可比的组装才能直接比较。先统一基因/转录本选择、重复处理和同源判定，记录哪些差异可能来自组装或注释批次。

根据问题选择序列图泛基因组、基因家族 presence/absence，或基于基因顺序的共线性分析。核心/可变基因的阈值、一个样本含多个旁系同源时的规则必须明确。

共线性区块结合方向、基因顺序和覆盖解释；断裂处用原始组装图、覆盖或长读证据区分真实重排和错组装。参考基因组只作为坐标框架，不能让“参考缺失”自动等同其他样本获得。

输出泛基因组图或矩阵、核心/可变集合、共线区块、结构差异和质量敏感性分析。
