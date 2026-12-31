---
name: "TMB计算与平台换算"
displayName: "TMB计算与平台换算"
description: "用于计算肿瘤突变负荷、定义可计数区域并比较WES与靶向面板结果；当用户需要TMB数值或阈值解释时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0803"
    group: "肿瘤基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "14-cancer-genomics-tmb"
---

# TMB计算与平台换算

> Soma 云市场技能 · SOMA-SK-0803 · 肿瘤基因组学

1. 明确样本类型、肿瘤纯度、检测面板、可调用编码区和试验对应的适用阈值。
2. 规定计入的体细胞变异类型、VAF、深度和种系过滤方式，记录实际有效兆碱基数。
3. 计算每Mb突变数并给出置信区间或低计数不确定性。
4. 跨平台比较必须用共同样本或经验证换算模型，不能直接套用其他平台阈值。
5. 输出原始计数、分母、过滤流程、TMB和适用的证据背景。

TMB是平台依赖的连续指标；高低分类仅在特定癌种、药物和经验证试验中有意义。
