---
name: "稳定同位素示踪与代谢流分析"
displayName: "稳定同位素示踪与代谢流分析"
description: "当用户需要设计和分析 13C、15N 等示踪实验，校正天然丰度并从同位素体分布推断可识别的代谢流时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0591"
    group: "代谢组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metabolomics/0.3.0/package.tar.gz"
      commit: "3404755c5854aaacf3a0626b67aba5d14c5f8ef6e7c89af1e155eba09e168df4"
      kind: soma-import
    references: []
  source:
    package: "08 代谢组学"
    sourceId: "08-metabolomics-flux-analysis"
---

# 稳定同位素示踪与代谢流分析

> Soma 云市场技能 · SOMA-SK-0591 · 代谢组学

## 先设计示踪问题

明确要区分的通路、示踪底物与富集度、稳态或动态实验、采样时间、细胞/组织、池大小、重复和候选网络。时间点必须覆盖标记进入和接近平衡的阶段。

## 数据处理

1. 对每个代谢物确认分子式、碳/氮数、峰边界和 isotopologue 覆盖。
2. 校正天然同位素丰度、示踪物纯度及已知杂质，保留校正前后 MID。
3. 检查相邻峰、同位素串扰和质量分辨率；总 MID 与理论碳数不一致时停止解释。
4. 稳态 MFA 只用于已满足同位素稳态的设计；动态数据使用非稳态模型并包含池大小或相应假设。
5. 用重复、残差和置信区间评估通量，标记无法由当前示踪区分的反应。

## 解释边界

标记比例变化既受流量也受池大小和稀释影响。单个代谢物 MID 不能直接等同某条通路通量。

## 交付

交付校正 MID、时间曲线、模型与原子映射、通量和区间、拟合残差、假设及不可识别通量。
