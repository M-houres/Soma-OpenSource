---
name: "单细胞CNV推断"
displayName: "单细胞CNV推断"
description: "当用户需要从 scRNA-seq 或 scDNA-seq 推断细胞拷贝数轮廓与克隆结构，并评估恶性细胞判定对正常参考的依赖时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0466"
    group: "单细胞与虚拟细胞"
    phase: "report"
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
    sourceId: "01-genome-single-cell-cnv"
---

# 单细胞CNV推断

> Soma 云市场技能 · SOMA-SK-0466 · 单细胞与虚拟细胞

## 先按数据类型分流

scRNA-seq 的 CNV 是表达平滑得到的相对信号；scDNA-seq 应走专门的分箱、GC/覆盖校正和分段流程。需要参考基因组、按染色体排序的基因或 bin、样本、正常参考、倍性假设和可选 bulk CNV。

## 推断路线

- scRNA 用 inferCNV、CopyKAT 等时，在每个样本内选择可信正常细胞并检查参考是否被肿瘤污染。
- scDNA 先评估覆盖均匀性和扩增偏差，再分段与估计拷贝状态。
- 将细胞按稳定的大段改变聚类为候选克隆，避免用单个噪声片段定义亚克隆。
- 恶性判定同时参考 CNV、谱系 marker、样本来源和独立 DNA/bulk 证据。
- 比较不同正常参考、平滑窗口和分段参数，记录边界不稳定区域。

## 风险信号

细胞周期、干扰素等表达程序、染色体基因密度和批次都可能产生假 CNV。无可靠正常参考或只见局部弱信号时，应报告“不确定”。

## 交付

提供细胞 CNV 轮廓、克隆、参考选择、参数敏感性、恶性证据及与独立数据的一致性；不把 scRNA 推断当作测序确认的拷贝数。
