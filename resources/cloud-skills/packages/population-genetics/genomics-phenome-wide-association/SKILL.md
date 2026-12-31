---
name: "PheWAS全表型关联分析"
displayName: "PheWAS全表型关联分析"
description: "当用户想知道一个变异、基因或遗传评分还关联哪些疾病、寻找潜在副作用、在大量病历表型中筛关联，或需要PheWAS图时使用；区分查询已有门户与对自己的队列重新建模。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0264"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "genomics-phenome-wide-association"
    legacyId: "codar-population-genetics-skill-bcd4e831d390"
---

# PheWAS全表型关联分析

> Soma 云市场技能 · SOMA-SK-0264 · 群体遗传学

先定义暴露对象、表型本体、观察时间窗、病例/对照规则和最小病例数。电子病历代码需要清楚的 phecode/本体映射，单次代码通常不足以定义疾病。

按表型类型选择线性、逻辑、生存或混合模型，亲缘和重复测量需进入相应模型。表型高度相关，多重检验方案应在分析前确定并同时展示效应和病例数。

检查医疗利用频率、诊断机会、祖源、批次、药物指征和幸存者偏倚。对显著关联回查原始表型定义及时间顺序。

交付全表型结果、病例数、模型、校准图、显著表型的定义审计和复现建议。PheWAS 适合发现关联谱，不直接建立病因。

## 识别、执行与自动交付

“这个靶点还影响别的病吗”先问清是在查公开关联还是用自己的样本。读[PheWAS操作](references/PheWAS操作.md)，检测病例定义、表型数和观察窗。实际结果直接画全表型关联图、效应区间与病例数；公开门户的区域最佳SNP不等于基因负担分析，关联谱不能直接判定药物副作用。
