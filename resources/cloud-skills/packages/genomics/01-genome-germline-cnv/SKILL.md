---
name: "生殖系CNV检测"
displayName: "生殖系CNV检测"
description: "当用户需要从 WGS、WES 或靶向数据检测生殖系拷贝数变异并评估质量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0192"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "01-genome-germline-cnv"
---

# 生殖系CNV检测

> Soma 云市场技能 · SOMA-SK-0192 · 基因组学

先按 WGS、WES 或面板分流。WGS 可用稳定窗口深度并结合 BAF；捕获数据需要技术匹配的参考样本或 panel of normals，不能跨 kit/批次拼参考。

按 GC、mappability 和批次校正覆盖，分段后估计拷贝数并结合杂合 SNP 的 BAF。性染色体基线依据样本核型/声明性别单独设置。

评价每个事件的长度、探针/窗口数、幅度、质量分、重复区和邻近片段一致性。噪声大的样本不应靠放宽阈值“找回事件”。

交付 CNV 区段、样本噪声、基因/区域注释和覆盖/BAF 图。临床或边界事件建议用 qPCR、MLPA、芯片或其他正交方法验证。
