---
name: "融合转录本检测"
displayName: "融合转录本检测"
description: "用于从RNA-seq检测基因融合或嵌合转录本，整理断点、分裂读段、跨越读段、阅读框和假阳性证据。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0378"
    group: "转录组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-transcriptomics/0.3.2/package.tar.gz"
      commit: "5b55cdee32fec2c3c4595a7e980f8e1158736e91acf8993a7aa24f4661557975"
      kind: soma-import
    references: []
  source:
    package: "04 转录组学"
    sourceId: "04-transcriptomics-fusion-transcript-detection"
---

# 融合转录本检测

> Soma 云市场技能 · SOMA-SK-0378 · 转录组学

## 开始前

确认成对读长、建库类型、样本类型、参考FASTA/GTF、肿瘤纯度和可用的正常对照。低输入、FFPE和免疫受体丰富样本需预先提高伪影警惕。

## 执行流程

1. 使用STAR-Fusion、Arriba或与数据适配的调用器，保存版本、索引和完整参数；多工具结果先统一基因与断点坐标再比较。
2. 要求明确的分裂读段与跨越读段支持，检查读段质量、唯一比对、断点位置、链方向和重复家族。
3. 过滤读穿转录、旁系同源、线粒体、核糖体、免疫位点及正常样本常见嵌合事件；保留每项过滤理由而非只给黑盒分数。
4. 注释是否保持阅读框、保留哪些结构域和启动子方向，并与DNA结构变异、拷贝数和已知融合库交叉验证。
5. 在浏览器中查看重点断点的原始读段；为临床或机制候选提出RT-PCR、靶向RNA或DNA层验证。

## 交付与解释

交付融合对、精确断点、支持读段、过滤证据、阅读框/结构域、质量等级和验证建议。RNA融合可由转录读穿或剪接伪影产生，不能自动推断存在基因组重排。
