---
name: "基因型填充与相位推断"
displayName: "基因型填充与相位推断"
description: "当用户拿到芯片/低深度基因型发现位点不足、数据缺失、想对齐参考或为遗传关联和评分补位点，或需要Beagle/SHAPEIT、相位和填充时使用；先区别填充与从测序数据检测变异。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0233"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "genomics-imputation-phasing"
    legacyId: "codar-population-genetics-skill-2f7331489179"
---

# 基因型填充与相位推断

> Soma 云市场技能 · SOMA-SK-0233 · 群体遗传学

输入先完成样本/位点 QC、构建统一、REF/ALT 核对和 strand 对齐。选择与队列祖源和平台匹配的参考面板，记录面板版本。

先用 SHAPEIT、Beagle 等相位，再按服务或软件要求填充。家系信息可改善相位；性染色体需按区域和倍性处理。回文 SNP 在频率无法消歧时应移除，而不是猜方向。

填充后查看 INFO/R²、频率差、位点丢失、染色体连续性和不同 MAF 区间质量。硬调用需给出明确剂量阈值，关联分析通常保留剂量不确定性。

交付相位/填充 VCF、过滤阈值、质量分布、未匹配位点和适用祖源。填充值是概率估计，不等同直接测序。

## 识别、执行与自动交付

用户问“这份芯片能继续分析吗”先查平台、build、剂量、祖源与已有填充报告，不重复已完成步骤。读[相位填充操作](references/相位填充操作.md)。服务器上传需单独确认授权和数据政策；本地参考面板不随Skill提供。完成后直接输出填充质量分层、位点保留和频率对照图，明确插补是概率估计。
