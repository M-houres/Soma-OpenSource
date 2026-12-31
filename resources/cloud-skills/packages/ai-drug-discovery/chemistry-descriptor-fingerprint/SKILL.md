---
name: "分子描述符与指纹计算"
displayName: "分子描述符与指纹计算"
description: "当用户需要为QSAR、相似性检索或虚拟筛选计算理化描述符、Morgan/ECFP、MACCS及其他分子指纹时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0631"
    group: "AI 药物发现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-drug-discovery/0.3.0/package.tar.gz"
      commit: "4456c08c75f79a6e7c5962b2f07faef9e9c8aa97af64ac1cf9c937476e9f8c30"
      kind: soma-import
    references: []
  source:
    package: "22 AI药物发现"
    sourceId: "chemistry-descriptor-fingerprint"
    legacyId: "codar-ai-drug-discovery-skill-ecdcb2e8729a"
---

# 分子描述符与指纹计算

> Soma 云市场技能 · SOMA-SK-0631 · AI 药物发现

## 表征选择

从下游任务、数据量和所需可解释性反推表征：理化描述符适合性质与基线模型，位指纹适合快速相似性，计数指纹保留片段频次。不要无目的堆叠所有特征。

## 计算与检查

1. 对训练、验证和待预测分子使用同一套标准化规则，记录无法解析或含不支持元素的结构。
2. 明确每个描述符的定义与单位；指纹记录算法、半径、位长、是否计数、手性和特征不变量。
3. 检查缺失、无穷值、常量、极端值、指纹稀疏度和哈希碰撞；处理规则只在训练集拟合。
4. 用适合的基线比较表征，例如同一拆分下比较Morgan指纹、理化描述符和更复杂嵌入，不能跨拆分宣称提升。
5. 保存特征生成器、软件版本和列顺序，使新分子能够严格复算。

## 交付

交付分子×特征矩阵、结构ID、特征字典、参数、质量诊断和失败分子。描述符与标签的相关性不等于药理机制，特征选择若偷看测试集会造成数据泄漏。
