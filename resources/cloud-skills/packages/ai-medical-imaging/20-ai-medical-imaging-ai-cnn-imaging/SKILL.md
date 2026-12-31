---
name: "医学影像深度学习模型开发"
displayName: "医学影像深度学习模型开发"
description: "当用户需要构建可复现的医学影像分类、分割、检测或迁移学习训练流程时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0989"
    group: "医学影像与智能"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "20-ai-medical-imaging-ai-cnn-imaging"
---

# 医学影像深度学习模型开发

> Soma 云市场技能 · SOMA-SK-0989 · 医学影像与智能

先定义患者级任务、输入序列、标签来源和真实部署时可获得的信息。针对标准医学分割且希望使用自动规划时优先 nnU-Net；本 Skill 处理自定义分类、检测、分割和迁移学习。

患者级划分先于 patch/切片生成。所有归一化、采样、预训练选择和超参数只使用训练/验证数据。类别或病灶不平衡时明确采样策略，并保留反映真实患病率的测试集。

训练记录架构、初始化、损失、优化器、随机种子和 checkpoint 选择。与简单基线比较，在独立测试集给出区间、校准和按设备/中心分层结果，检查模型是否利用文字标记、床板或扫描协议等捷径。

交付可复现实验配置、模型、推理预处理、测试结果和失败案例；没有外部验证时明确限制。
