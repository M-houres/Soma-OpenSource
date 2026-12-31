---
name: "SBML生物网络建模"
displayName: "SBML生物网络建模"
description: "用于读取、检查、构建或转换SBML格式的反应网络模型；当用户处理动力学模型、代谢模型交换或模型可重复性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0534"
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
    sourceId: "compute-systems-network-modeling"
    legacyId: "codar-network-systems-biology-skill-433ba00f2db3"
---

# SBML生物网络建模

> Soma 云市场技能 · SOMA-SK-0534 · 网络与系统生物学

1. 确认SBML级别、版本、单位、区室、物种、反应和参数是否完整。
2. 运行一致性检查，定位未平衡反应、未定义符号、重复标识和缺失初值。
3. 保留注释、数据库交叉引用与单位；格式转换前建立元素映射表。
4. 模拟时明确动力学方程、边界条件和求解器容差，并用已知稳态或轨迹验证。
5. 输出验证报告、修改清单、模型文件和复现实验配置。

不得在无证据时自动补写动力学参数；修复应区分语法错误与生物学假设。
