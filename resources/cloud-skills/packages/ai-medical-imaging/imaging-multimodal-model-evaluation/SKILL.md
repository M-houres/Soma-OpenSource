---
name: "临床多模态LLM评估"
displayName: "临床多模态LLM评估"
description: "当用户需要评估放射报告生成、医学视觉问答或临床多模态LLM的正确性、忠实度和安全性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0987"
    group: "医学影像与智能"
    phase: "validate"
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
    sourceId: "imaging-multimodal-model-evaluation"
    legacyId: "codar-ai-medical-imaging-skill-691a6cadf29b"
---

# 临床多模态LLM评估

> Soma 云市场技能 · SOMA-SK-0987 · 医学影像与智能

先固定任务、输入模态、目标用户和允许模型回答的范围。报告生成、视觉问答和病例推理使用不同评价集，训练资料中出现的病例不能进入测试。

自动文本相似指标只作辅助。临床评价应覆盖病灶存在与位置、大小/变化、否定信息、遗漏、无图依据的幻觉、建议是否越界和不确定性表达。由合格评审者盲评，并记录分歧与裁决。

测试集应包含正常、罕见、低质量、设备变化、矛盾文本和域外输入。比较没有图像的文本基线，判断模型是否真正使用视觉信息。

交付逐项错误分类、严重度、患者/检查级指标、亚组结果和典型失败。模型生成内容在验证和治理完成前不能直接进入临床记录或面向患者。
