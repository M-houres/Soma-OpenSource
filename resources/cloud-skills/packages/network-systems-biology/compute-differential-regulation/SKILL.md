---
name: "差异调控网络"
displayName: "差异调控网络"
description: "用于比较疾病与对照、处理前后或细胞状态之间的网络重连；当用户关注边或模块如何变化而非单基因差异时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0511"
    group: "网络与系统生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "compute-differential-regulation"
    legacyId: "codar-network-systems-biology-skill-8f502e94e312"
---

# 差异调控网络

> Soma 云市场技能 · SOMA-SK-0511 · 网络与系统生物学

1. 各条件采用一致的预处理、候选节点和网络推断参数，确认样本量可比。
2. 区分节点表达变化、边权变化和社区结构变化，避免把差异表达误写成网络重连。
3. 对边权差异使用置换或自助法估计不确定性，并统一校正多重比较。
4. 对关键重连边检查是否由离群样本、方差差异或细胞组成改变驱动。
5. 输出增益边、丢失边、差异模块、效应量和稳健性分析。

只有在相同数据生成机制下网络差异才可直接比较；批次与平台差异需单独控制。
