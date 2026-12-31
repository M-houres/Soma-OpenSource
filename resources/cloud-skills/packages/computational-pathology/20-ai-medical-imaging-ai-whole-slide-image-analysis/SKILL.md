---
name: "数字病理全切片分析"
displayName: "数字病理全切片分析"
description: "当用户需要对H&E或IHC全切片图像进行组织检测、切块、染色归一化、质量控制和特征提取时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1002"
    group: "计算病理"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "20-ai-medical-imaging-ai-whole-slide-image-analysis"
---

# 数字病理全切片分析

> Soma 云市场技能 · SOMA-SK-1002 · 计算病理

先读取 WSI 层级、扫描倍率、像素尺寸、染色和病例/切片关系。训练与测试按患者划分，来自同一组织块的多个切片不能跨集合。

在低分辨率建立组织 mask，排除背景、笔迹、折叠、气泡和严重失焦，再按物理尺寸而非固定像素切块。染色归一化的参考片和参数只由训练数据确定，并保留原图以供核查。

根据任务选择 patch 分类、细胞/腺体分割或多实例学习。聚合到切片/患者层评价，报告覆盖率和被丢弃区域；热图需回到原片叠加检查。

交付 tissue mask、patch 索引、质量标记、模型/特征结果和代表性叠加图。不能把 patch 数量当成独立样本量。
