---
name: "网络药理学分析"
displayName: "网络药理学分析"
description: "用于整合药物、靶点、疾病基因和通路形成可审计的网络药理学假设；当用户需要候选机制或联合靶点优先级时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0526"
    group: "网络与系统生物学"
    phase: "validate"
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
    sourceId: "drug-network-pharmacology"
    legacyId: "codar-network-systems-biology-skill-61b4f081a8ba"
---

# 网络药理学分析

> Soma 云市场技能 · SOMA-SK-0526 · 网络与系统生物学

1. 明确药物实体、疾病表型、物种与证据等级，规范化化合物和基因标识。
2. 靶点信息区分实验测定、临床已知和计算预测，不把预测值当作同等级证据。
3. 疾病基因设定客观纳排标准，构建药物—靶点—疾病网络并记录每条边来源。
4. 拓扑、富集和表达证据联合排序，检查数据库热门基因造成的偏倚。
5. 输出证据表、候选子网络、可验证假设和实验优先级。

网络重叠与中心性不能证明药效或安全性；结论应明确是机制生成而非临床推荐。
