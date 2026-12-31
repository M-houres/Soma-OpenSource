---
name: "染色质状态与等位基因特异分析"
displayName: "染色质状态与等位基因特异分析"
description: "当用户需要用多种组蛋白或可及性信号分割染色质状态，或分析等位基因特异的表观调控差异时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0312"
    group: "表观基因组学"
    phase: "acquire"
    runtime: "shell"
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
    sourceId: "genomics-chromatin-allelic-state"
    legacyId: "codar-epigenomics-skill-c25f4b7b7ef7"
---

# 染色质状态与等位基因特异分析

> Soma 云市场技能 · SOMA-SK-0312 · 表观基因组学

先确定任务是多标记染色质状态分割、等位基因特异信号，还是二者联合。状态分割要求各标记在相同样本、参考版本和可比较分箱上处理；等位基因分析要求可靠基因型、相位和等位基因映射偏倚控制。

染色质状态模型需要记录输入标记、分箱、状态数、训练方式和状态命名依据。状态编号本身没有跨模型生物意义，必须根据发射概率和外部注释重新解释。等位基因特异分析应使用个体化或变异感知比对策略，过滤低覆盖、重复和可能的参考等位基因偏倚。

需要设计 ChromHMM 类流程或等位基因计数时读取[状态分割与偏倚控制](references/状态分割与偏倚控制.md)。如果运行环境已有 ChromHMM，可用 `scripts/run_chromatin_states.sh --dry-run` 生成并检查命令；维护脚本时运行 `scripts/test_run_chromatin_states.sh`。

交付状态发射矩阵、状态注释、区段文件、富集结果、等位基因计数、偏倚过滤和跨样本一致性。低覆盖下的等位基因不平衡不能单独解释为印记或顺式调控。
