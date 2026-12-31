---
name: "肿瘤纯度与瘤内异质性"
displayName: "肿瘤纯度与瘤内异质性"
description: "用于估计肿瘤纯度、癌细胞分数和总体瘤内异质性；当VAF需要纯度校正或用户希望量化异质性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0810"
    group: "肿瘤基因组学"
    phase: "report"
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
    sourceId: "14-cancer-genomics-intratumor-heterogeneity"
---

# 肿瘤纯度与瘤内异质性

> Soma 云市场技能 · SOMA-SK-0810 · 肿瘤基因组学

1. 综合等位基因频率、拷贝数和病理纯度形成多个候选纯度解，检查模型可辨识性。
2. 检查正常污染、低覆盖、样本坏死和取样区域对异质性结果的影响。
3. 将VAF转换为癌细胞分数时纳入局部拷贝数、突变多重性和纯度。
4. 异质性指标需与测序深度、可调用突变数和取样部位一起解释。
5. 输出候选纯度解、CCF、异质性指标和敏感性分析。

单一区域测序只能观察取样到的异质性；模型低置信时不得强行给出唯一克隆比例。
