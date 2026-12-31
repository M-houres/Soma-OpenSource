---
name: "单细胞可变剪接分析"
displayName: "单细胞可变剪接分析"
description: "当用户需要从单细胞或单核RNA测序研究外显子、剪接位点、内含子保留和细胞状态相关的可变剪接时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0462"
    group: "单细胞与虚拟细胞"
    phase: "acquire"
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
    sourceId: "single-cell-alternative-splicing"
    legacyId: "codar-single-cell-virtual-cell-skill-c465911d82ad"
---

# 单细胞可变剪接分析

> Soma 云市场技能 · SOMA-SK-0462 · 单细胞与虚拟细胞

先判断数据是否具有足够的读长、测序深度和比对信息。普通 3' 端 droplet 数据对全转录本剪接的覆盖有限，不能按 bulk RNA-seq 的事件检出能力承诺结果；全长单细胞和长读长数据更适合异构体分析。

使用保留剪接连接信息的比对结果，统一基因注释和参考版本。事件量化应报告覆盖读段、可检测细胞和 PSI 或等价指标；过滤极低覆盖事件，并把供者、批次、细胞类型和测序深度纳入比较。若研究细胞状态，优先在同一细胞类型内比较，避免把细胞组成变化误认为剪接变化。

选择事件、聚合层级和统计模型时读取[数据要求与统计边界](references/数据要求与统计边界.md)。交付可检测事件清单、覆盖度、差异剪接效应、供者层重复性、功能注释和无法可靠检测的事件类别。

spliced/unspliced 计数主要服务 RNA velocity，不等同于完整可变剪接分析；两者应使用不同的统计目标和解释语言。

需要把已定量事件与长读长或跨队列异构体证据衔接时，整理供体、细胞类型、来源、注释、支持量和可测性，条件性交给“转录组学”Plugin中“可变剪接分析”的异构体证据整合分支；不在此重复维护同一脚本。相关Skill未安装时说明当前不可执行范围。局部junction、全长RNA和蛋白机制不属于同一级证据。
