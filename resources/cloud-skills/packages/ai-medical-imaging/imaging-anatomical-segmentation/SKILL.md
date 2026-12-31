---
name: "nnU-Net医学影像分割"
displayName: "nnU-Net医学影像分割"
description: "当用户拥有标注医学影像并需要规划、训练或评估nnU-Net分割流程时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0995"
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
    sourceId: "imaging-anatomical-segmentation"
    legacyId: "codar-ai-medical-imaging-skill-17b79f53b067"
---

# nnU-Net医学影像分割

> Soma 云市场技能 · SOMA-SK-0995 · 医学影像与智能

输入需要配对影像与标签、明确标签值、模态顺序和患者级 ID。先检查方向、spacing、尺寸、空标签和影像—标签对齐，再建立 nnU-Net 数据集说明。

让 nnU-Net 规划决定常规重采样和网络配置；只有在数据或任务有明确理由时覆盖。fold 必须按患者划分，多时间点或双侧器官不能跨训练与验证。训练后比较 folds，并在独立测试集运行推理。

评价 Dice 之外的 Hausdorff/表面距离、病灶召回和体积误差，按器官大小、设备和中心分层。失败病例要查看原图与 mask，而不是只平均指标。

交付数据集配置、训练计划、模型 checkpoint、测试指标、推理结果和失败案例。此 Skill 用于 nnU-Net 分割；自定义分类/检测模型应走一般影像模型开发流程。
