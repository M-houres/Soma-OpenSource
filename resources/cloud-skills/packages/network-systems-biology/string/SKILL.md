---
name: "蛋白质互作网络构建"
displayName: "蛋白质互作网络构建"
description: "用于从基因或蛋白列表构建、筛选和解释蛋白质互作网络；当用户需要分析PPI、枢纽蛋白或功能模块时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0522"
    group: "网络与系统生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "string"
---

# 蛋白质互作网络构建

> Soma 云市场技能 · SOMA-SK-0522 · 网络与系统生物学

1. 统一物种、基因标识和参考版本，记录未映射与一对多映射。
2. 按问题选择证据源：STRING需区分实验、数据库、共表达和文本挖掘等通道；BioGRID需区分物理互作与遗传互作，也可加入其他有明确证据类型的数据库。
3. 按研究目的设置信度与证据类型，避免仅靠文本共现生成循环论证。
4. 构建网络后报告输入覆盖率、背景网络、孤立节点和多重边处理规则。
5. 输出边表、节点表、证据来源、网络摘要与可复现查询参数。

数据库互作不代表当前组织或条件下实际发生；关键边应由原始实验或正交证据确认。
