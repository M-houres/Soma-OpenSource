---
name: "靶向测序分析"
displayName: "靶向测序分析"
description: "当用户需要分析基因面板、扩增子或捕获式靶向测序，并处理 UMI、低频变异和目标区覆盖时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0187"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "01-genome-target-sequencing"
---

# 靶向测序分析

> Soma 云市场技能 · SOMA-SK-0187 · 基因组学

开始前取得面板版本、目标 BED/扩增子、引物或捕获方式、UMI 结构、样本类型和经验证的检测限。

UMI 必须在比对或共识流程要求的阶段提取，家族构建和错误校正规则需报告。扩增子数据要剪除/屏蔽引物，避免引物序列支持假变异。低频调用使用与样本类型匹配的背景错误模型和阳阴性对照。

逐目标检查原始深度、唯一分子深度、链与位置偏倚、UMI 家族大小和低覆盖。面板外、引物结合位点和低可比区域不能按常规灵敏度解释。

交付共识 BAM、变异结果、逐位点覆盖、对照表现、检测限口径和失败区域。
