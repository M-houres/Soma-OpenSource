---
name: "基因组污染检测"
displayName: "基因组污染检测"
description: "当用户需要识别测序数据或组装中的物种污染、样本混合、接头与外源序列时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0139"
    group: "测序质控"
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
    sourceId: "sequencing-contamination-detection"
    legacyId: "codar-genomics-skill-f846d6c7c02e"
---

# 基因组污染检测

> Soma 云市场技能 · SOMA-SK-0139 · 测序质控

明确预期物种、样本来源和可能污染途径，并同时检查阴性对照和同批次样本。只看一个分类器的物种名容易把近缘序列误判为污染。

读段层可用分类或比对评估污染比例；组装层结合 contig 的覆盖、GC、长度、分类和与宿主序列的连接关系判断。试剂组污染常在多批样本低丰度重复出现，样本混合则会影响等位比例或物种组成。

数据库名称和版本必须报告；低复杂度、保守基因与近缘物种命中需复核。删除 contig 前确认它不是质粒、线粒体、共生体或真实水平转移序列。

输出候选污染、证据、出现批次、保留/移除建议及处理前后统计。
