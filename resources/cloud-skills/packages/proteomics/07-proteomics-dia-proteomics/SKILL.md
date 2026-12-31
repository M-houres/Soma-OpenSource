---
name: "DIA蛋白质组分析"
displayName: "DIA蛋白质组分析"
description: "当用户需要处理 DIA-PASEF、SWATH 等数据，选择谱图库或无库搜索，并获得带分层 FDR 和运行质量证据的肽段、蛋白定量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0557"
    group: "蛋白质组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-proteomics/0.3.0/package.tar.gz"
      commit: "13acc5e363444fccce5b99bf7b95eef65fdff48ff35a9142b31e535c2f02f157"
      kind: soma-import
    references: []
  source:
    package: "07 蛋白质组学"
    sourceId: "07-proteomics-dia-proteomics"
---

# DIA蛋白质组分析

> Soma 云市场技能 · SOMA-SK-0557 · 蛋白质组学

## 先决定搜索模式

确认仪器和采集窗口、是否有同平台谱图库、样本是否包含离子淌度，以及目标是发现、稳定定量还是跨队列复用。谱图库与实验的物种、修饰、色谱和窗口不兼容时，优先评估 library-free 流程。

## 输入清单

DIA 原始文件、FASTA 与污染库、窗口表、样本和运行顺序、批次、QC、可选谱图库，以及计划使用的 DIA-NN、Spectronaut 或 OpenSWATH 版本。

## 分析路径

1. 验证 raw/mzML、窗口覆盖、质心状态和样本映射，先用 QC 运行检查整个流程。
2. 固定酶切、修饰、质量容差、蛋白推断和 library-based/free 设置。
3. 在前体、肽段和蛋白层分别报告目标-诱饵 q-value；跨运行匹配必须记录作用范围。
4. 按样本设计进行归一化和蛋白汇总，统计模型使用独立样本而非前体作为重复。
5. 对关键差异回查碎片离子、峰形、保留时间和干扰，而不只看蛋白表。

## 质控与交付

检查质量误差、RT 稳定性、每次运行鉴定数、缺失率、QC CV、批次和 decoy 分布。交付前体/肽段/蛋白矩阵、搜索配置、分层 FDR、QC 与失败运行；跨不兼容谱图库得到的匹配应剔除或单独标记。
