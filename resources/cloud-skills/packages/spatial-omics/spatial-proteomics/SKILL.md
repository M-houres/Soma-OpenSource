---
name: "空间蛋白质组分析"
displayName: "空间蛋白质组分析"
description: "当用户需要分析 CODEX、IMC、MIBI 等多通道空间蛋白数据，完成通道校正、细胞分割、表型和组织邻域定量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0484"
    group: "空间组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-spatial-omics/0.3.2/package.tar.gz"
      commit: "2f77b0ce38ce9b7ecd36109a8b11d487785ffd9d10aa1146855e49028618ea79"
      kind: soma-import
    references: []
  source:
    package: "06 空间组学"
    sourceId: "spatial-proteomics"
---

# 空间蛋白质组分析

> Soma 云市场技能 · SOMA-SK-0484 · 空间组学

## 输入和实验边界

取得原始多通道图像或像素信号、抗体 panel 与批次、像素尺寸、组织图、分割结果和样本设计。先核对每个抗体的靶标、金属/荧光通道、阳阴性对照与饱和范围。

## 从像素到细胞

1. 先做坏像素、背景、串色或同位素溢出检查；IMC/MIBI 的补偿应在像素层完成。
2. 选择代表视野调节核与膜分割，保存原始图、掩膜和细胞边界；不得只看最终细胞表。
3. 汇总细胞强度后进行变换、批次评估和表型，保留无法可靠命名的群。
4. 用实际物理距离建立邻接和生态位，条件比较以组织样本或供体为重复。

## 必须复核

- 抗体非特异、信号饱和和阴性区域
- 过分割、欠分割及组织折叠
- 不同批次和视野的强度漂移
- 细胞密度对邻域富集的影响

## 输出边界

交付像素/细胞蛋白矩阵、分割质控、细胞表型、空间邻域和物理距离换算。表型依赖有限 panel；缺少关键 marker 时应报告“未解析”，不能套用全转录组细胞标签。
