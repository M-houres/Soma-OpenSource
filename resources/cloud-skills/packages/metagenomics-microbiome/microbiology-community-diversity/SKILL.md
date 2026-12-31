---
name: "微生物群落多样性分析"
displayName: "微生物群落多样性分析"
description: "用于扩增子、宏基因组或物种丰度表的α多样性、β多样性及组间群落差异分析；当用户已有特征表和样本元数据时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0732"
    group: "宏基因组与微生物组"
    phase: "acquire"
    runtime: "R"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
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
    sourceId: "microbiology-community-diversity"
    legacyId: "codar-metagenomics-microbiome-skill-1bf7fdfa4f12"
---

# 微生物群落多样性分析

> Soma 云市场技能 · SOMA-SK-0732 · 宏基因组与微生物组

1. 检查特征表方向、测序深度、零值、批次、重复测量和分组样本量。
2. α多样性按问题选择丰富度、Shannon或Faith PD，并用与设计匹配的检验或混合模型比较。
3. β多样性至少选择一种组成型距离和一种生态距离；排序图必须同时给出解释度与样本量。
4. PERMANOVA加入协变量和分层置换，并用离散度检验排除“组内波动不同”造成的假差异。
5. 输出效应量、置信区间、校正后P值、距离矩阵和可复现的预处理说明。

不要只凭PCoA图形分离宣称组间显著差异，也不要把稀释曲线当成所有下游分析的唯一标准化方法。

## 计算契约

输出应同时保留每个样本的 α 多样性表、距离矩阵、排序坐标、解释度、PERMANOVA 设计式和离散度检验。简单独立组设计可使用 `scripts/run_diversity.R` 计算 Shannon、Simpson、Bray–Curtis、PCoA、PERMANOVA 和离散度；复杂设计应定制公式及置换层。使用 Faith PD、UniFrac 等系统发育指标前必须验证代表序列与树叶名称一一对应；分层置换应使用受试者、中心或批次等真实交换单元，并记录置换次数和随机种子。
