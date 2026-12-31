---
name: "CYP450星等位基因与代谢表型"
displayName: "CYP450星等位基因与代谢表型"
description: "用于从基因型、VCF或拷贝数结果推断CYP2D6、CYP2C19等药物代谢基因星等位基因和表型；当用户需要PGx单倍型解释时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0866"
    group: "药物基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-pharmacogenomics/0.3.0/package.tar.gz"
      commit: "1990dbaff1d87043c6dc4ab01d9d7470587db43676ed5500b0e5ba1d3c2aa086"
      kind: soma-import
    references: []
  source:
    package: "17 药物基因组学"
    sourceId: "17-pharmacogenomics-cyp450-analysis"
---

# CYP450星等位基因与代谢表型

> Soma 云市场技能 · SOMA-SK-0866 · 药物基因组学

处理 CYP2D6 复制、杂合基因、多解或从表型延伸到联合用药时，读取[复杂位点与药物相互作用边界](references/复杂位点与药物相互作用边界.md)。星等位基因转换与多药 PK/PD 分析是相邻但不同的任务。

1. 核对参考版本、检测平台、覆盖、目标基因和是否能检测CNV、杂合融合或相位。
2. 使用当前等位基因定义匹配变异组合，保留多个可能双倍型与未覆盖判定位点。
3. 对CYP2D6等复杂位点检查拷贝数、结构变异、杂合基因和相位，必要时建议专门检测。
4. 按权威指南把双倍型转换为活性分数和代谢表型，记录版本与例外规则。
5. 输出星等位基因、表型、置信度、技术盲区和需复核事项。

缺失变异不等于参考等位基因；低分辨率结果不得强行指定唯一星等位基因。
