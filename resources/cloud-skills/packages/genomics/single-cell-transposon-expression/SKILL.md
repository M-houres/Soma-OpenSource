---
name: "单细胞转座元件表达分析"
displayName: "单细胞转座元件表达分析"
description: "当用户需要在单细胞 RNA 数据中估计转座元件家族或位点表达，并显式处理重复序列多重比对和基因重叠时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0179"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "single-cell-transposon-expression"
    legacyId: "codar-single-cell-virtual-cell-skill-1e2432ed20a2"
---

# 单细胞转座元件表达分析

> Soma 云市场技能 · SOMA-SK-0179 · 基因组学

## 数据要求

优先使用原始 FASTQ 或保留多重比对信息的 BAM，同时取得参考基因组、RepeatMasker/重复注释版本、基因注释、条形码、样本和供体。仅有普通基因计数矩阵通常不能恢复 TE 表达。

## 计数选择

- 先决定报告家族、亚家族还是位点；读长和可比对性不足时不要承诺位点分辨率。
- 选择明确支持多重比对的 TE 计数方法，并记录随机、EM 或家族汇总等分配规则。
- 处理与基因外显子/内含子重叠的 TE，分别报告可能来自宿主基因转录的信号。
- 将 TE 计数与基因表达放在独立层，按样本评估文库深度、PCR 和批次。
- 差异分析以供体为重复；低计数家族先过滤并做分配规则敏感性。

## 质控与交付

检查 mappability、唯一/多重比对比例、读长、注释版本和家族内一致性。交付 TE 矩阵、可解释层级、分配规则、差异结果和不确定性；无法定位的重复读段不能被包装成精确位点表达。
