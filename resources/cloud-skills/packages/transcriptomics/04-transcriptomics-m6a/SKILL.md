---
name: "RNA修饰位点分析"
displayName: "RNA修饰位点分析"
description: "用于分析m6A、m5C等RNA修饰的富集区或候选位点；支持抗体富集、化学转换、交联和Nanopore直接RNA等不同证据。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0411"
    group: "转录组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-transcriptomics/0.3.2/package.tar.gz"
      commit: "5b55cdee32fec2c3c4595a7e980f8e1158736e91acf8993a7aa24f4661557975"
      kind: soma-import
    references: []
  source:
    package: "04 转录组学"
    sourceId: "04-transcriptomics-m6a"
---

# RNA修饰位点分析

> Soma 云市场技能 · SOMA-SK-0411 · 转录组学

## 开始前

先确认修饰类型和实验协议，以及是否有input、未修饰对照、敲除/敲低、合成RNA或匹配表达数据。协议决定可报告的是区域富集、错配/转换位点还是模型概率，不能跨协议混称单碱基位点。

## 执行流程

1. 按协议处理接头、UMI、链方向和比对，核对参考转录本版本；记录每个位点或窗口的有效覆盖。
2. MeRIP类数据使用IP与input联合模型调用富集峰；miCLIP等使用协议定义的交联事件；化学转换方法显式估计转换与背景错误率。
3. Nanopore直接RNA分析锁定basecaller与修饰模型版本，并使用匹配未修饰对照校准；不同模型概率不能直接拼接比较。
4. 控制基因表达量、覆盖、抗体背景、序列组成和批次，要求生物学重复间方向与位置一致。
5. 对重点结果检查已知motif、转录本异构体与局部比对，优先用独立协议或扰动实验验证。

## 交付与解释

交付修饰峰或位点、覆盖与效应、协议特异质控、重复证据、模型版本和验证优先级。富集或模型分数不是化学修饰比例，除非所用实验与校准确实支持定量。
