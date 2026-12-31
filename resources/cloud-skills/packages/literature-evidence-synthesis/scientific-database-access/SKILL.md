---
name: "生物医学数据库检索"
displayName: "生物医学数据库检索"
description: "当用户需要查询基因、变异、表达、药物、通路、结构或临床研究数据库并解释结果时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1020"
    group: "文献与证据综合"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "scientific-database-access"
---

# 生物医学数据库检索

> Soma 云市场技能 · SOMA-SK-1020 · 文献与证据综合

## 先做实体消歧

确认名称对应的物种、稳定 ID、基因组版本、转录本或化合物结构。一个基因符号、rsID 或药物商品名可能在不同版本中指向不同对象，查询前先列出歧义。

选择最直接支持问题的数据库，记录数据库版本或访问日期、查询字段和过滤条件。坐标查询明确 0/1 基、闭合区间及 contig 命名；跨库映射保留原 ID 和映射状态。

结果中区分数据库直接返回、多个数据库的一致结论和自己的解释。对冲突记录并列展示发布日期、证据类型和版本，不强行合并。

交付规范化结果表、查询条件、未命中/多重命中和冲突说明。数据库“收录”只能证明有记录，不能单独证明功能、因果或临床有效性。
