---
name: "基因型与表型关联分析质控"
displayName: "基因型与表型关联分析质控"
description: "当用户交付芯片、测序基因型与病例对照/体征表，想知道能否分析、样本为何对不上、数据是否可靠，或准备寻找疾病遗传因素和基因风险评分时使用；自主识别样本和编码，不要求用户知道QC或文件格式。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0217"
    group: "群体遗传学"
    phase: "qc"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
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
    sourceId: "02-population-genetics-genotype-phenotype-qc"
---

# 基因型与表型关联分析质控

> Soma 云市场技能 · SOMA-SK-0217 · 群体遗传学

## 面向零基础用户的检查

先查看已有文件、检测报告和样本说明。只补问病例定义、配对/家系、随访时间和不能从记录核实的事实。用户只说“测完了，帮我发文章”时先输出能做与不能做的研究方案，不凭文件名猜测芯片/测序，不默认已有数据授权上传。

读取[队列质控操作](references/队列质控操作.md)，用 `scripts/inspect_samples.py`检查基因型样本ID表与表型/协变量表的键、编码、缺失和匹配。此脚本是元数据审查，不计算基因型质量；按指南用PLINK2等原生工具生成样本/位点QC、PCA和亲缘结果。参数由智能体依据分布和设计提出，不让新手选择HWE或MAC阈值。

## 交付

生成样本匹配/排除表、QC流程图、表型分布、质量分布以及已决定的纳入规则；ID去标识且产物在仓库外。控制组/病例组的HWE、稀有变异和性染色体不套统一门槛。只有元数据审查不能宣称整套QC通过；完成后将保留样本、位点、标准表型和协变量交接GWAS或PRS。删除样本须记录科学理由，不依据显著信号多少。
