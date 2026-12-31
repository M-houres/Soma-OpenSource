---
name: "治疗反应预测与异质性分析"
displayName: "治疗反应预测与异质性分析"
description: "当用户需要评估亚组治疗效应、交互作用或异质性治疗效应并识别可能的反应人群时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0950"
    group: "精准医学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-precision-medicine/0.3.0/package.tar.gz"
      commit: "9e75ce3ddd49c0af7dbcbf33863690f2abd6f200c4f6673ddfc7957a40393fcf"
      kind: soma-import
    references: []
  source:
    package: "18 精准医学"
    sourceId: "18-precision-medicine-predictive-biomarker"
---

# 治疗反应预测与异质性分析

> Soma 云市场技能 · SOMA-SK-0950 · 精准医学

明确治疗、对照、结局、随访窗和目标 estimand。随机试验可直接利用分配机制；观察性数据必须先处理治疗指征、时间依赖和选择偏倚。

判断异质性应检验治疗与预先定义特征的交互，而不是在各亚组分别看一个显著、一个不显著。数据驱动的 CATE/causal forest 等方法需要样本拆分、诚实估计和独立验证；亚组边界不能由测试集反复调整。

报告总体效应、亚组或连续特征上的绝对与相对效应、区间、交互检验和样本支持范围。重点检查极端倾向分数、小亚组、多重搜索和模型外推。探索性亚组应明确标记，不能包装成已验证治疗适应人群。
