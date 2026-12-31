---
name: "RNA编辑检测"
displayName: "RNA编辑检测"
description: "用于从RNA-seq识别A-to-I等RNA编辑候选，并排除胚系或体细胞DNA变异、链方向错误和比对伪影。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0410"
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
    sourceId: "04-transcriptomics-rna-editing"
---

# RNA编辑检测

> Soma 云市场技能 · SOMA-SK-0410 · 转录组学

## 开始前

准备高质量剪接比对、匹配DNA或可靠VCF、链特异性、参考与注释版本、重复和已知编辑数据库。没有匹配DNA时必须把“无法排除个体DNA变异”列为核心限制。

## 执行流程

1. 重新核对参考/替代碱基与转录方向，过滤低碱基质量、低映射质量、读段末端和PCR重复支持。
2. 去除匹配DNA变异、群体常见变异及可疑等位基因表达位点；对dbSNP等数据库不能简单全删或全留，需说明用途。
3. 排除剪接连接附近、旁系同源、多重比对、低复杂度和重复序列伪影；Alu区域与非重复区域采用适当的独立阈值。
4. 用REDItools或等价流程计算总覆盖、编辑读段数和编辑比例，要求生物学重复支持并控制多重检验。
5. 在浏览器中检查重点位点的链、错配位置、读段方向和局部比对，结合已知库、ADAR表达或验证实验分级。

## 交付与解释

交付候选位点、覆盖与编辑比例、每项过滤理由、DNA排除证据、数据库匹配和可视化。RNA错配不是编辑的同义词；没有DNA和正交验证时应称为候选编辑事件。
