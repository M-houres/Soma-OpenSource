# EGFR 多域结构证据地图

这是一个面向科研证据审计的 Soma 案例包。它把 UniProt P00533 的注释、RCSB PDB 1IVO/1M14/3GOP 的实验覆盖、AlphaFold AF-P00533-F1 v6 的逐残基 pLDDT 和 40 条 UniProt Natural variant 组合成一张可追溯的证据地图。

## 产物

- UniProt 六个结构/功能片段的边界和来源注释。
- 三个 PDB 构建体经 `DBREF` 映射后的 CA 覆盖与序列核对结果。
- 1,210 个 AlphaFold 残基的 pLDDT，以及各功能区的中位/均值/极值。
- 40 条自然变异到功能区、实验结构和预测置信度的映射。
- 可变阈值的 A-D 结构证据等级和九场景敏感性分析。
- 中文报告、SVG 证据图、结果清单和独立验收记录。

## 运行

要求 Node.js 20+ 和公开网络访问。原始数据约 2.4 MB，不随案例包分发。

```powershell
node data/fetch.mjs
node workflow/annotate-domains.mjs
node workflow/score-structures.mjs
node workflow/map-variants.mjs
node workflow/grade-evidence.mjs
node workflow/sensitivity-analysis.mjs
node workflow/report.mjs
node workflow/validate-results.mjs
```

Soma 使用 `case.yaml` 中的八个步骤和默认变量。`plddt-threshold` 默认 70，`min-resolved-fraction` 默认 0.5；修改任一变量会触发从 `grade-evidence` 开始的选择性重跑。

## 科学边界

- UniProt、PDB 和 AlphaFold 的条目是数据库/档案事实，但本案例的分析结果是计算产物。
- 实验覆盖不等于功能验证；AlphaFold pLDDT 不等于实验精度。
- 自然变异只获得结构语境层级，不是 ACMG/AMP 致病性分类。
- 不提供诊断、预后、治疗选择、药物反应或靶点优先级建议。

## 许可

来源许可与商业状态见 `LICENSE_REVIEW.md`。原始数据不打包；运行时下载并校验固定快照。
