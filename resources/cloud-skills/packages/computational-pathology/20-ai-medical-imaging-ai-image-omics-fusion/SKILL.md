---
name: "放射影像-病理-组学融合"
displayName: "放射影像-病理-组学融合"
description: "当用户需要整合放射影像、数字病理、组学和临床信息开展多模态研究时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0999"
    group: "计算病理"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "20-ai-medical-imaging-ai-image-omics-fusion"
---

# 放射影像-病理-组学融合

> Soma 云市场技能 · SOMA-SK-0999 · 计算病理

先建立患者级模态清单，核对影像、切片、组学与临床时间点。缺失模态、重复样本和治疗前后混杂要显式表示，不为获得完整矩阵静默丢掉大量患者。

选择融合层次：

- 早期融合适合维度受控、样本充分且特征已标准化的场景。
- 中间融合需要各模态编码器和缺失模态策略。
- 晚期融合更容易审计各模态贡献，也便于部分模态缺失。

所有特征选择、降维、批次校正和模型调参在患者级训练折内完成。与单模态基线比较增益，并检查中心、制片/扫描批次和不同缺失模式。

交付患者映射、模态预处理、融合结构、单模态与融合性能、校准及模态消融。融合相关性不能自动解释为跨尺度机制。
