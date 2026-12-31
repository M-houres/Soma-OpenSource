---
name: "细胞状态与周期评分"
displayName: "细胞状态与周期评分"
description: "当用户需要为细胞周期、应激、干扰素、耗竭等连续程序评分，并区分状态变化与细胞类型组成变化时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0457"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "05-single-cell-virtual-cell-b05-t02"
---

# 细胞状态与周期评分

> Soma 云市场技能 · SOMA-SK-0457 · 单细胞与虚拟细胞

## 定义状态而非标签

需要合适的归一化表达、物种匹配的基因集、细胞类型、供体、条件和批次。先检查基因集覆盖和方向，明确分数代表激活、抑制还是相对排序。

## 评分与比较

1. 在主要细胞类型内部计算模块分数或 S/G2M 周期分数，使用表达量匹配的背景基因。
2. 保留连续分数；只有阈值有独立依据时才转为阳性/阴性标签。
3. 比较多个已发表或数据驱动基因集，识别应激、干扰素和细胞周期间的重叠。
4. 条件差异在供体层建模，控制细胞组成、批次和必要协变量。
5. 需要回归周期/状态时，同时保留未回归结果，确认真实生物信号没有被删除。

## 解释边界

高分可能来自测序深度、特定细胞类型或相关程序。交付分数、基因集版本、供体效应、敏感性和冲突状态；状态分数不能直接当作新的细胞类型或功能实验证据。
