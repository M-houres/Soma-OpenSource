---
name: "DDA与DIA质谱采集方案设计"
displayName: "DDA与DIA质谱采集方案设计"
description: "当用户需要为代谢组和小分子 LC-MS/MS 选择 DDA 或 DIA，并依据色谱峰宽设计循环时间、TopN、窗口与碰撞能时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0570"
    group: "代谢组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metabolomics/0.3.0/package.tar.gz"
      commit: "3404755c5854aaacf3a0626b67aba5d14c5f8ef6e7c89af1e155eba09e168df4"
      kind: soma-import
    references: []
  source:
    package: "08 代谢组学"
    sourceId: "metabolomics-acquisition-design"
    legacyId: "codar-metabolomics-skill-fd0b2c1e9e67"
---

# DDA与DIA质谱采集方案设计

> Soma 云市场技能 · SOMA-SK-0570 · 代谢组学

## 先确定目标

说明优先追求广泛发现、低丰度 MS/MS 覆盖、定量稳定性还是已知目标物确认。需要仪器能力、LC 峰宽、质量范围、样本复杂度、极性、排除表、可用循环时间和计划软件。

## 方法设计

- 由最窄代表峰的宽度和每峰所需采样点反推最大 cycle time。
- DDA 设计 TopN、强度阈值、动态排除、同位素排除和分段碰撞能；关注高丰度峰被重复碎裂。
- DIA 设计质量覆盖和固定/可变窗口；复杂区用窄窗，稀疏区可放宽，但要确认下游能解析该窗口表。
- 极性切换会减少每个峰的采样点，达不到循环要求时采用分针或分方法采集。
- 用 pooled QC 和代表样试运行，再根据 MS1 点数、MS2 覆盖及干扰迭代。

## 验收指标

报告每峰采样点、触发/窗口覆盖、重复碎裂率、低丰度覆盖、质量精度和空白污染。方法参数必须与原始数据一起保存。

## 交付

给出可录入仪器的方法参数、设计计算、试运行结果和覆盖—选择性权衡；不把理论设置描述成已经验证的仪器性能。
