# EGFR 多域结构证据地图

## 研究问题

EGFR（UniProt P00533）的多域注释、实验结构覆盖、AlphaFold 逐残基置信度和自然变异位置，能否被组合成一张可追溯的多源证据地图，并明确标出实验覆盖缺口、预测不确定性和临床解释边界？

## 数据库事实

- UniProtKB P00533：1,210 个残基，6 个结构/功能片段，40 条 Natural variant。
- 实验结构：1IVO、1M14、3GOP。PDB 残基通过 DBREF 映射到 UniProt，不直接使用构建体编号。
- 各结构接受的 CA 残基数：1IVO=511，1M14=307，3GOP=299。
- AlphaFold DB：AF-P00533-F1 model v6，1210 个残基，计算平均 pLDDT 75.95。

## 计算预测与结构覆盖

| 功能区 | 位置 | 实验覆盖 | 结构数 | 中位 pLDDT | 结构证据级 | 变异数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 信号肽 (signal-peptide) | 1-24 | 0.0% | 0 | 47.1 | D | 0 |
| 胞外域 (extracellular) | 25-645 | 82.3% | 1 | 94.0 | B | 5 |
| 跨膜螺旋 (transmembrane) | 646-668 | 0.0% | 0 | 72.1 | C | 0 |
| 近膜/激活区 (juxtamembrane) | 688-704 | 100.0% | 2 | 38.9 | C | 0 |
| 蛋白激酶域 (kinase) | 712-979 | 100.0% | 2 | 89.0 | A | 28 |
| C 端无序区 (disordered-ctd) | 1097-1137 | 0.0% | 0 | 33.2 | D | 0 |

本表将实验覆盖、AlphaFold 中位 pLDDT 和实验结构数量组合为 A-D 结构证据级。A 级要求覆盖与 pLDDT 达标且至少两个实验结构；B 级为单结构达标；C 级表示部分结构证据；D 级表示证据不足。该分级不是致病性分类。

### UniProt 功能位点

| 类型 | 配体/描述 | 位置 | 重叠功能区 |
| --- | --- | ---: | --- |
| Active site | Proton acceptor | 837 | kinase |
| Binding site | ATP | 718-726 | kinase |
| Binding site | ATP | 745 | kinase |
| Binding site | ATP | 790-791 | kinase |
| Binding site | ATP | 855 | kinase |
| Site | Important for interaction with PIK3C2B | 1016 | - |

## 自然变异的结构语境

- Natural variant 共 40 条，覆盖 29 个残基位置。
- 位于所选实验结构已解析位置的变异：36 条；仅有 AlphaFold 预测语境的变异：4 条。
- AlphaFold 置信带计数：very-high=5，confident=25，low=5，very-low=5。
- 每条变异的结构语境层级见 `results/evidence/egfr-variant-tiers.csv`。UniProt 原始描述被保留，但未在本案例中重新解释为致病性、治疗反应或临床建议。

## 敏感性分析

- 基线：pLDDT 阈值 70，最小实验覆盖 0.5。
- 扫描 3 个 pLDDT 阈值 × 3 个覆盖阈值，共 9 个场景。
- 全程稳定 A 级的功能区：无。
- 基线 A/B/C/D 计数：1/1/2/2。
- A 级功能区数量跨场景范围：0-1。

## 来源与复算

| 数据集 | 缓存路径 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| uniprot-p00533 | data/cache/P00533.json | 418,611 | `90c459656751eac791efc2f369f49145d38cc949f5b41bf628180ac0a6874b02` |
| pdb-1ivo | data/cache/1IVO.pdb | 815,346 | `379b94ebbbb3c0653c85edc13bd2d9dddda5c553e95e7558560f5153c89c6e2f` |
| pdb-1m14 | data/cache/1M14.pdb | 239,031 | `26e921115bb8a9c4b424388b92cbcbe0015abf7a10279c10ae0686e5e16d8f0a` |
| pdb-3gop | data/cache/3GOP.pdb | 235,467 | `94453578f41826c190aa841dc2851679b354138e83369aa2924b55e5d714880d` |
| alphafold-p00533-api | data/cache/alphafold-P00533.json | 12,049 | `6f0b5ba320021a23fe02e1f93bd92dfd4ce0871cdc91240fac8f5ce508ca8226` |
| alphafold-p00533-model | data/cache/AF-P00533-F1-model_v6.pdb | 772,334 | `8b381730ae157a75f2fbc78043aff7b9e605a30420dfe749a56cd61f12125cb9` |

原始文件在运行时下载；下载器逐文件核对固定大小与 SHA-256。结果表中的数值均由本地脚本从缓存快照计算，报告、图表和结果清单也由脚本生成。

## 证据边界

- **数据库事实**：UniProt 注释、PDB 实验坐标和 AlphaFold 模型版本是可引用的数据库/档案事实；本案例保留其来源与哈希。
- **计算预测**：实验覆盖、pLDDT 汇总、变异到功能区/结构语境的映射、A-D 证据级和敏感性计数是本地计算结果；AlphaFold 不是实验结构，实验覆盖也不等于功能验证。
- **临床解释**：本案例不输出致病性、诊断、预后、治疗选择、药物反应或靶点优先级结论。机器验收仅证明流程和数值一致性，不构成科学、临床或监管验证。

## 复现

在案例目录运行 `node --version`（应为 Node.js 20+），然后按 `case.yaml` 的八个依赖步骤执行。修改 `plddt-threshold` 或 `min-resolved-fraction` 时，只应重跑 `grade-evidence` 及其下游步骤。
