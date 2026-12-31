---
name: "蛋白质单体与同源多聚体结构预测"
displayName: "蛋白质单体与同源多聚体结构预测"
description: "用于AlphaFold2或ColabFold的单体、同源多聚体结构预测和置信度解释；当用户提供蛋白序列并需要结构模型时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0593"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-alphafold2"
---

# 蛋白质单体与同源多聚体结构预测

> Soma 云市场技能 · SOMA-SK-0593 · 结构生物学

1. 检查序列、结构域、信号肽、跨膜区和低复杂区域，明确单体还是已知多聚体。
2. 记录MSA来源、模板设置、模型版本、随机种子和循环次数，保留多个模型而非只看排名第一。
3. 用pLDDT判断局部可信度，用PAE判断结构域或链间相对位置，并检查pTM/ipTM。
4. 对关键区域比较模型一致性、已知结构和保守位点；低置信尾部可单独处理但不能静默删除。
5. 输出模型、置信度图、参数和适用范围。

高pLDDT不保证复合物界面、构象状态或配体姿势正确；实验验证仍是必要环节。
