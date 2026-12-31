---
name: "GWAS荟萃与跨祖源分析"
displayName: "GWAS荟萃与跨祖源分析"
description: "当用户有多个队列或公开遗传关联结果想合并、增加证据、比较中国与其他人群、解释方向不一致或补外部复现时使用，包括GWAS meta-analysis与跨祖源分析；只有基因清单时先说明缺少效应数据。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0226"
    group: "群体遗传学"
    phase: "validate"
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
    sourceId: "02-population-genetics-gwas-meta-analysis"
---

# GWAS荟萃与跨祖源分析

> Soma 云市场技能 · SOMA-SK-0226 · 群体遗传学

## 明确整合目标

“这几篇能合起来发文章吗”“中国人和欧洲人结果为什么不同”先检查性状定义、单位、祖源、版本和参与队列。不要把不同发布版本的相同样本当独立研究。共享对照/样本重叠未知时说明风险，不因数据集名字不同就当独立。用户确认生物问题，不需要挑meta算法。

读取[荟萃操作与图件](references/荟萃操作与图件.md)。`scripts/meta_fixed.py`仅对已协调、同尺度且独立研究做固定效应逆方差合并，输出研究数、效应、SE、Q和I²；非独立研究或跨祖源异质性分析按METAL/MR-MEGA等专门原生流程处理，不冒充已封装。

分析后直接生成位点森林图、全量曼哈顿/QQ及研究间异质性检查；展示所有预设研究，不只显示方向一致者。合并增强精度，不消除共同偏倚。为复现而选择验证数据必须独立于发现数据，不反复挑最显著发布版本。
