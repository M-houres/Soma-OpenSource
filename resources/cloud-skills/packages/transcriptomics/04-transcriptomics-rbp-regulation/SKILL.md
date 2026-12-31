---
name: "CLIP-seq与RBP结合分析"
displayName: "CLIP-seq与RBP结合分析"
description: "用于从eCLIP、iCLIP及其他CLIP-seq协议定位RNA结合蛋白位点，并评估交联事件、背景、基序和重复一致性。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0399"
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
    sourceId: "04-transcriptomics-rbp-regulation"
---

# CLIP-seq与RBP结合分析

> Soma 云市场技能 · SOMA-SK-0399 · 转录组学

## 开始前

确认CLIP协议、目标RBP、IP与input或SMInput、UMI位置、链特异性、参考基因组和转录本注释。不同协议对截断、突变和交联位点的定义不同，先固定证据单位。

## 执行流程

1. 按协议去接头、提取UMI和过滤低质量读段；先用UMI与位置联合去除PCR重复，再统计文库复杂度。
2. 采用剪接感知且保留链信息的比对，谨慎处理多重比对、重复元件和rRNA；生成交联截断或突变事件时记录具体规则。
3. 使用CLIPper、PureCLIP或协议适配方法调用位点或峰，以匹配input校正表达量、可比对性和非特异背景。
4. 在生物学重复间检查交联事件与峰重现性；低复杂度或单一重复驱动的峰降级，不用合并样本掩盖失败文库。
5. 注释5'UTR、CDS、3'UTR、内含子和非编码RNA分布，再用组成匹配背景做motif分析，并与RBP已知偏好比较。

## 交付与解释

交付交联事件、峰、支持读段、区域注释、motif、input富集和重复质控。结合峰说明RBP可能接触该RNA区域，不自动证明调控方向或功能后果。
