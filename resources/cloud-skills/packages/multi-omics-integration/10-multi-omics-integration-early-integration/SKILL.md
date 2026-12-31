---
name: "多组学数据对齐与标准化"
displayName: "多组学数据对齐与标准化"
description: "用于多组学整合前的样本映射、特征统一、尺度变换、批次处理和缺失审计；当不同平台数据无法直接对齐时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0496"
    group: "多组学整合"
    phase: "qc"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-multi-omics-integration/0.3.0/package.tar.gz"
      commit: "ed72e77cae2f5e3bb961bf97007bbf4bdfe0bf61027c78d681de2743d6c9d352"
      kind: soma-import
    references: []
  source:
    package: "10 多组学整合"
    sourceId: "10-multi-omics-integration-early-integration"
---

# 多组学数据对齐与标准化

> Soma 云市场技能 · SOMA-SK-0496 · 多组学整合

1. 建立唯一受试者—样本—时间点映射表，先解决重复ID、错配和不完整配对。
2. 对每种组学分别完成技术质控和合理标准化，不用同一种变换处理所有数据层。
3. 统一特征标识与参考版本，记录一对多映射、无法映射项和聚合规则。
4. 批次校正时保护生物分组，训练集拟合的参数不得借用测试集信息。
5. 显式描述结构性缺失与随机缺失，除非方法要求且可验证，不默认均值填补。

输出样本对齐表、处理后矩阵、转换参数、缺失图和批次前后诊断图。
