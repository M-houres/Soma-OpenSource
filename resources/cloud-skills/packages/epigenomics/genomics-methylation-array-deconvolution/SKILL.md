---
name: "甲基化芯片预处理与细胞组成校正"
displayName: "甲基化芯片预处理与细胞组成校正"
description: "当用户需要处理Illumina甲基化芯片、完成探针与样本质控、归一化、批次检查和细胞比例去卷积时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0300"
    group: "表观基因组学"
    phase: "qc"
    runtime: "R"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-epigenomics/0.3.0/package.tar.gz"
      commit: "2df304a2ba4107e5c06e7acc7fe9fc8125be56a33ca70d18641b9fda632aa8ca"
      kind: soma-import
    references: []
  source:
    package: "03 表观基因组学"
    sourceId: "genomics-methylation-array-deconvolution"
    legacyId: "codar-epigenomics-skill-43e96d934309"
---

# 甲基化芯片预处理与细胞组成校正

> Soma 云市场技能 · SOMA-SK-0300 · 表观基因组学

先确认芯片平台、IDAT 是否齐全、样本表、组织类型、参考基因组、性别信息和实验板布局。不能从已经丢失探针与控制信息的汇总表假装完成原始芯片质控。

从检测 P 值、珠子数、控制探针、强度分布、性别一致性和遗传指纹检查样本；处理交叉反应探针、SNP 影响探针和性染色体探针时必须根据研究问题记录规则。归一化方法应与组织、平台和下游目标匹配，不能为了消除批次而消除真实生物分组。

细胞组成估计必须选择与组织和年龄相符的参考。需要具体过滤、M/B 值使用和去卷积时读取[芯片质控与校正规范](references/芯片质控与校正规范.md)。如运行环境具备 R、EpiDISH 和相应参考数据，可运行 `scripts/cell_deconvolution.R`；维护时按脚本内置合成数据自检。

交付样本和探针排除表、归一化前后诊断、批次评估、细胞比例及其不确定性。EWAS 模型中细胞比例和技术协变量的处理必须预先说明，不能只报告校正后的显著位点。
