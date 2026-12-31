---
name: "医学影像数据准备与质量检查"
displayName: "医学影像数据准备与质量检查"
description: "当用户需要在建模前检查医学影像采集网格、方向、强度、标签、重采样、归一化、增强和数据泄漏风险时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0980"
    group: "医学影像与智能"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "medical-image-analysis"
---

# 医学影像数据准备与质量检查

> Soma 云市场技能 · SOMA-SK-0980 · 医学影像与智能

建立患者—检查—序列—标签清单，记录模态、设备、协议、spacing、方向、尺寸和标签来源。DICOM 去标识或 BIDS 整理属于各自专门流程，本 Skill 从可分析副本开始。

先按患者确定训练、验证和测试划分，再估计强度归一化、采样和增强参数。同患者的多期影像、切片或派生 mask 不得跨集合。重采样影像与标签使用不同插值，并保留原始空间信息。

查看强度范围、视野、目标占比、空/孤立标签、左右翻转、截断和采集批次。增强必须符合解剖和任务，例如方向有临床含义时不能任意翻转。

交付数据质量画像、排除/修复清单、预处理配置和划分表。发现标签与影像错位、身份冲突或严重泄漏时，应先停止建模。
