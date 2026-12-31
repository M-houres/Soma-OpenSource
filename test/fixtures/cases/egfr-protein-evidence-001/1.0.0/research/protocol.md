# 研究方案

## 数据获取

`data/fetch.mjs` 从 `data/source-lock.json` 读取六个固定下载契约。每个文件先核对大小和 SHA-256，再原子写入 `data/cache/`。上游版本变化会使运行失败，而不是静默接受。

## 多域注释与 PDB 映射

1. 从 UniProt feature 中按类型和描述定位六个结构/功能片段。
2. 读取每个 PDB 文件的 `DBREF`，建立 `PDB 残基编号 -> UniProt 位置` 的链级映射。
3. 解析 `ATOM` 中的 CA 原子，只保留映射链、DBREF 范围和与 UniProt 序列一致的三字母残基。
4. 汇总实验覆盖；构建体编号偏移不得被当作 UniProt 位置。

## 置信度评分

1. 从 AlphaFold model v6 PDB 的 CA B-factor 读取逐残基 pLDDT。
2. 核对 1,210 个残基、残基编号 1-1210 和模型序列。
3. 计算每个功能区的中位、均值、最小和最大 pLDDT，以及高置信残基比例。

## 变异映射

1. 读取每条 Natural variant 的位置、原始/替代氨基酸和 UniProt 描述。
2. 映射到重叠功能区、实验解析残基和 AlphaFold 置信度。
3. 保留来源描述；只生成纯结构语境层级，不把描述重新解释为致病性。

## 证据分级与敏感性

- A：实验覆盖达到变量阈值、中位 pLDDT 达到变量阈值，且至少两个实验结构。
- B：覆盖和 pLDDT 达标，但只有一个实验结构。
- C：存在部分实验覆盖或中位 pLDDT >= 50，但未达到 A/B。
- D：没有实验覆盖且中位 pLDDT < 50。

扫描 pLDDT 50/70/90 与最小覆盖 25%/50%/75% 的九个场景，报告稳定 A 区和阈值依赖。

## 验证

`workflow/validate-results.mjs` 独立重读来源，重新解析 PDB `DBREF`/CA、AlphaFold pLDDT 和变异映射，重算等级与敏感性，并核对报告、图、CSV/JSON 和结果清单哈希。自动化验证通过不构成科学、临床或监管结论。
