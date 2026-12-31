---
name: "肿瘤拷贝数变异与驱动事件"
displayName: "肿瘤拷贝数变异与驱动事件"
description: "用于肿瘤CNV检测、纯度倍性校正、复发性区域和候选驱动基因分析；当用户有WGS/WES、芯片或面板深度数据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0811"
    group: "肿瘤基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "oncology-cnv-drivers"
    legacyId: "codar-cancer-genomics-skill-0f1a67cb337a"
---

# 肿瘤拷贝数变异与驱动事件

> Soma 云市场技能 · SOMA-SK-0811 · 肿瘤基因组学

1. 明确平台、是否配对正常、捕获区、肿瘤纯度和样本质量。
2. 联合深度与等位基因频率估计分段、绝对拷贝数、纯度和倍性。
3. 检查全基因组加倍、亚克隆事件、基线漂移和FFPE噪声。
4. 队列中识别复发扩增/缺失时纳入臂级背景、峰宽和多重检验，再定位候选驱动基因。
5. 输出分段、基因级CNV、纯度倍性、复发峰和不确定区间。

面板数据对全基因组CNV能力有限；广泛染色体事件不能只按单基因放大解释。
