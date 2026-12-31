---
name: "多组学联合解释与验证"
displayName: "多组学联合解释与验证"
description: "用于把多组学模型结果整理为可解释的通路、模块、标志物和验证计划；当整合模型已产生因子、网络或特征集时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0494"
    group: "多组学整合"
    phase: "validate"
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
    sourceId: "10-multi-omics-integration-late-integration"
---

# 多组学联合解释与验证

> Soma 云市场技能 · SOMA-SK-0494 · 多组学整合

1. 把每个发现追溯到原始数据层、方向、效应和样本，而不是只保留综合得分。
2. 在统一基因或通路空间做映射，处理多对多关系并区分同一证据的重复计数。
3. 用扰动、留一组学、重采样和替代标准化检验结论是否依赖单一数据层。
4. 优先验证跨方法稳定且有明确生物链条的结果；外部队列中冻结特征与阈值。
5. 输出证据矩阵、敏感性分析、可证伪假设和分阶段实验验证建议。

联合出现不等于因果链；结论要分别标明统计关联、功能推测和实验确认的等级。
