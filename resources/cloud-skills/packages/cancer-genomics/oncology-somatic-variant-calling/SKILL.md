---
name: "肿瘤单样本体细胞变异检测"
displayName: "肿瘤单样本体细胞变异检测"
description: "当用户只有肿瘤样本而缺少匹配正常样本，需要检测体细胞SNV和Indel并控制胚系与技术伪阳性时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0794"
    group: "肿瘤基因组学"
    phase: "qc"
    runtime: "shell"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "oncology-somatic-variant-calling"
    legacyId: "codar-cancer-genomics-skill-8d1334cb7465"
---

# 肿瘤单样本体细胞变异检测

> Soma 云市场技能 · SOMA-SK-0794 · 肿瘤基因组学

先确认样本确实没有可用的匹配正常对照，并记录测序类型、参考基因组、肿瘤类型、肿瘤纯度估计、建库方式和捕获区域。若能获得匹配正常样本，应转用肿瘤—正常配对流程；单样本模式的胚系污染和测序伪影风险更高，不能把全部候选直接视为体细胞变异。

优先采用肿瘤单样本调用、正常样本面板（PoN）、群体胚系资源和污染估计组成的流程。调用前检查 read group、重复标记、碱基质量校正、参考 contig 和样本名；调用后进行模型过滤、方向偏倚与污染过滤，并根据捕获区域、测序深度和最低可检出 VAF 评估阴性结果。

需要生成可复现命令时，先阅读[参数与质控](references/参数与质控.md)，再运行 `scripts/run_tumor_only_mutect2.sh`。该脚本负责参数检查和命令编排，不会替代 PoN、胚系资源或人工审查；用 `--dry-run` 可在没有 GATK 时审查命令。维护脚本时运行 `scripts/test_run_tumor_only_mutect2.sh`。

交付原始候选、过滤后 VCF、过滤原因统计、可检出范围、疑似胚系标记和人工复核清单。结论必须使用“候选体细胞变异”，除非已有正交验证或可靠的配对证据。
