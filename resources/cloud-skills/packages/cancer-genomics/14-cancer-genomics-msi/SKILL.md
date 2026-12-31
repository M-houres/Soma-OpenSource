---
name: "MSI检测与解释"
displayName: "MSI检测与解释"
description: "用于WES、WGS或靶向测序的微卫星不稳定性检测及MSI-H解释；当用户需要免疫治疗相关MSI标志物时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0800"
    group: "肿瘤基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "14-cancer-genomics-msi"
---

# MSI检测与解释

> Soma 云市场技能 · SOMA-SK-0800 · 肿瘤基因组学

1. 确认平台、肿瘤—正常配对、目标位点、肿瘤纯度和检测方法验证范围。
2. 评估微卫星位点覆盖、长度分布和肿瘤相对正常的移位，使用平台特异模型。
3. 检查低纯度、FFPE、特定癌种和无配对模式对灵敏度的影响。
4. 与MMR蛋白免疫组化或PCR结果不一致时列出可能原因并建议复核。
5. 输出MSI分数、分类、可用位点、质控和临床适用边界。

不同算法分数不可直接横比；临床MSI结论需使用经过验证的检测与阈值。
