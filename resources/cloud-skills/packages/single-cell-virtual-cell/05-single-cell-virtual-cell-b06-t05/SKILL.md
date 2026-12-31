---
name: "单细胞轨迹与伪时间分析"
displayName: "单细胞轨迹与伪时间分析"
description: "当用户需要在有生物学连通依据的细胞谱系内重建分支和伪时间，并检验根节点、批次和供体对轨迹的影响时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0453"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "05-single-cell-virtual-cell-b06-t05"
---

# 单细胞轨迹与伪时间分析

> Soma 云市场技能 · SOMA-SK-0453 · 单细胞与虚拟细胞

## 是否适合做轨迹

需要相关细胞子集、供体、邻居图或表达、候选起点、真实时间或谱系先验。互不相干的成熟细胞类型、只有终点横断面且无中间状态的数据，不应强行连成发育路线。

## 重建步骤

1. 去除明显由批次、细胞周期或低质量连接起来的细胞，保留每个供体的覆盖情况。
2. 根据先验显式选择根；比较 Monocle、Slingshot、Palantir 等适合的图或主曲线假设。
3. 计算伪时间与分支概率，在供体内检查顺序，再汇总跨供体一致性。
4. 沿轨迹拟合基因变化时控制细胞类型、供体和分支，避免简单相关排序。
5. 改变根、邻居、细胞子集和随机种子，记录分支与动态基因是否稳定。

## 交付边界

交付伪时间、分支、动态基因、根选择、供体覆盖和敏感性。伪时间只有相对顺序，不是实际小时/天数，也不能单独证明细胞谱系关系。
