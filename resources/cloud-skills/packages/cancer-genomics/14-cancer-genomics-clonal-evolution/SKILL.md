---
name: "肿瘤克隆结构与进化"
displayName: "肿瘤克隆结构与进化"
description: "用于单样本、多区域或纵向肿瘤样本的克隆聚类、系统发育和治疗前后演化分析；当用户研究亚克隆结构时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0812"
    group: "肿瘤基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "14-cancer-genomics-clonal-evolution"
---

# 肿瘤克隆结构与进化

> Soma 云市场技能 · SOMA-SK-0812 · 肿瘤基因组学

1. 对所有样本统一调用和可调用区域，校正纯度、局部拷贝数与全基因组加倍。
2. 计算突变癌细胞分数并保留不确定性，再聚类为候选克隆。
3. 多区域或纵向样本构建满足祖先约束的克隆树，比较多个近似可行解。
4. 将治疗、取样时间和部位叠加到克隆变化上，区分选择与检测限变化。
5. 输出克隆组成、进化树、共享/私有事件和模型不确定性。

克隆树通常不是唯一解；没有时间或多区域数据时对进化方向保持保守。
