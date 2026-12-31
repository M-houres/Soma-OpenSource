---
name: "单细胞差异丰度分析"
displayName: "单细胞差异丰度分析"
description: "当用户需要比较条件间离散细胞群或连续邻域的丰度变化，以供体为重复并处理组成数据的相互依赖时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0460"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "single-cell-differential-abundance"
    legacyId: "codar-single-cell-virtual-cell-skill-8acb039f50d8"
---

# 单细胞差异丰度分析

> Soma 云市场技能 · SOMA-SK-0460 · 单细胞与虚拟细胞

## 统计单位

需要每细胞标签或邻域、供体/样本、条件、批次、协变量和每样本总细胞数。先列出每组独立供体；只有一个供体时只能描述，不能做群体推断。

## 选择分析层级

- 已有稳定细胞类型时，按供体汇总计数或比例并使用组成/计数模型。
- 表型连续且不适合硬聚类时，可用 Milo 等邻域方法。
- 多类组成可考虑 scCODA 等，但要明确参考群和先验。
- 重复测量或配对设计保留受试者结构，测序得到的细胞数不是生物重复数。

## 质量检查

评估极低细胞数、抽样深度、双细胞和过滤对组成的影响；检查一个群增加导致其他群比例被动下降的组成效应。多邻域或多类型结果控制 FDR，并在不同聚类/邻域参数下复查。

## 交付

报告每供体原始计数和比例、模型、效应与区间、FDR、参数敏感性和无法稳定估计的群，不仅提供小提琴图或细胞级 p 值。
