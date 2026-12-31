---
name: "基因组结构与功能注释"
displayName: "基因组结构与功能注释"
description: "当用户需要为新组装基因组识别重复序列、基因结构、非编码 RNA 和功能，并形成可发布注释集时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0173"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "01-genome-gene-annotation"
---

# 基因组结构与功能注释

> Soma 云市场技能 · SOMA-SK-0173 · 基因组学

输入组装应先完成污染和冗余检查。根据物种准备重复库、同物种转录证据、近缘蛋白和必要的 RNA-seq 比对。

## 注释顺序

1. 建立并屏蔽重复序列，同时保留重复分类结果。
2. 整合从头预测、转录本和同源证据生成基因模型。
3. 识别 tRNA、rRNA 和其他非编码 RNA。
4. 用蛋白域、同源、GO 和通路数据库注释功能；原始证据与综合名称分开保存。
5. 稳定化 gene/transcript/protein ID，并验证 GFF3 父子关系和 CDS phase。

用 BUSCO、转录支持率、完整 ORF、AED、基因长度和异常高拷贝评估质量。交付 GFF3/GTF、转录本/CDS/蛋白 FASTA、功能表和未支持模型清单。
