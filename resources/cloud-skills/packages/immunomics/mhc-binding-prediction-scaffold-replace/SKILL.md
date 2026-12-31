---
name: "肽-MHC结合与呈递预测"
displayName: "肽-MHC结合与呈递预测"
description: "用于预测肽段与MHC-I/II结合、加工和呈递优先级；当用户给出蛋白序列、突变或HLA等位基因并需要筛选候选肽时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0746"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "mhc-binding-prediction-scaffold-replace"
---

# 肽-MHC结合与呈递预测

> Soma 云市场技能 · SOMA-SK-0746 · 免疫组学

1. 核对HLA命名、MHC类别、肽长、物种和蛋白/突变序列，生成野生型与突变型配对肽。
2. 使用支持相应等位基因的方法，记录模型版本与训练覆盖，优先采用百分位而非跨等位基因原始分数比较。
3. 结合结合力、加工、表达、突变特异性和正常组织表达排序。
4. 对等位基因覆盖差或结果不一致的候选标记低置信，并保留多长度、多窗口结果。
5. 输出肽、HLA、分数、百分位、证据分解和实验验证集合。

预测结合不等于细胞表面呈递，更不等于能诱导有效T细胞反应。
