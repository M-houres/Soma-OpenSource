---
name: "生物大分子复合物结构预测"
displayName: "生物大分子复合物结构预测"
description: "用于预测蛋白质—蛋白质、蛋白质—核酸等生物大分子复合物；当用户需要提出多链或多实体相互作用结构假设时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0594"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-alphafold3"
---

# 生物大分子复合物结构预测

> Soma 云市场技能 · SOMA-SK-0594 · 结构生物学

1. 明确各蛋白质或核酸实体的序列、化学计量、修饰、寡聚状态和已知界面约束，避免实体身份或拷贝数错误。
2. 按蛋白质同源/异源复合体、蛋白质—核酸复合体或多亚基装配体选择方法，记录模型版本、模板、MSA和随机种子。
3. 生成多个候选并检查界面置信、链间PAE、空间碰撞、链拓扑和重复运行一致性。
4. 与突变、交联、共进化或已知结构证据核对，识别由模板泄漏或同源复合物驱动的结果。
5. 输出候选排名、界面残基、置信度和冲突证据。

小分子、离子或辅因子只能作为大分子装配体的已知环境信息；若目标是预测蛋白质—小分子结合姿势或共折叠结构，转用 AI药物发现的“AI蛋白质-配体对接”。预测构象用于提出假设；没有物理或实验支持时不得宣称结合亲和力、活性或唯一结合模式。
