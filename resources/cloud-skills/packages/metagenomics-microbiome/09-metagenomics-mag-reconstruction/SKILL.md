---
name: "宏基因组组装与MAG重建"
displayName: "宏基因组组装与MAG重建"
description: "用于宏基因组读段组装、分箱、MAG质量控制、去冗余和分类；当目标是恢复微生物基因组或新物种时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0710"
    group: "宏基因组与微生物组"
    phase: "qc"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "09-metagenomics-mag-reconstruction"
---

# 宏基因组组装与MAG重建

> Soma 云市场技能 · SOMA-SK-0710 · 宏基因组与微生物组

1. 依据样本数量和研究目标选择单样本或联合组装，质控并去除宿主与明显污染读段。
2. 组装后评估N50、总长度、短contig比例与回贴率；不能只凭N50判断质量。
3. 联合覆盖、序列组成和多种分箱器生成候选bin，再进行精炼。
4. 用完整度、污染度、rRNA/tRNA和嵌合信号评价MAG，按明确标准分级。
5. 去冗余、分类并计算平均核苷酸一致性，输出MAG、丰度、分类和质量清单。

所有结论应可追溯到样本和组装版本；低质量MAG不得用于物种命名或精细代谢结论。
