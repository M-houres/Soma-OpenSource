---
name: "微生物组公共数据检索"
displayName: "微生物组公共数据检索"
description: "用于检索公开微生物组研究、样本、原始测序、组装和分析结果；当用户需要复用公共数据或建立外部验证队列时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0737"
    group: "宏基因组与微生物组"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "microbiology-public-data"
    legacyId: "codar-metagenomics-microbiome-skill-98577461ac21"
---

# 微生物组公共数据检索

> Soma 云市场技能 · SOMA-SK-0737 · 宏基因组与微生物组

1. 把生物问题转换为生境、宿主、测序策略、时间和数据类型等条件，在MGnify及适合的原始数据归档中检索。
2. 收集研究、样本、运行和分析的稳定标识，保留分页与筛选条件。
3. 审核样本元数据完整性、同一研究内处理流程和许可条件，识别重复提交。
4. 下载前列出原始数据与派生结果的对应关系，不把不同流程产物直接合并。
5. 输出可复查的数据清单、纳排理由、访问日期和建议的统一再分析方案。

公共数据库注释可能滞后或不完整；关键分组应回到原始论文和样本记录核实。
