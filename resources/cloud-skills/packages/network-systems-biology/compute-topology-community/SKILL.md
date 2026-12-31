---
name: "生物网络拓扑与社区分析"
displayName: "生物网络拓扑与社区分析"
description: "用于计算生物网络中心性、连通结构、社区和稳健性；当用户已有节点边表并希望寻找模块或关键节点时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0515"
    group: "网络与系统生物学"
    phase: "analyze"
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
    sourceId: "compute-topology-community"
    legacyId: "codar-network-systems-biology-skill-95b7e261987a"
---

# 生物网络拓扑与社区分析

> Soma 云市场技能 · SOMA-SK-0515 · 网络与系统生物学

1. 明确网络是有向、加权、二部还是多层，并检查自环、重复边和断开分量。
2. 选择与网络含义匹配的度、介数、PageRank或特征向量中心性，不混合不可比指标。
3. 使用Louvain、Leiden等方法发现社区，并对分辨率和随机种子做稳定性分析。
4. 用保度随机网络或合适零模型判断拓扑特征是否超出规模效应。
5. 输出节点指标、社区成员、稳定性、零模型比较和异常结构说明。

“枢纽”只是网络定义下的统计角色，不能直接等同于生物必需基因或药物靶点。
