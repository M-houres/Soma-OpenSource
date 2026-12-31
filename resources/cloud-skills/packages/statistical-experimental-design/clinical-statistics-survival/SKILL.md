---
name: "临床统计与生存分析"
displayName: "临床统计与生存分析"
description: "当用户需要设计或检查临床数据的描述统计、生存分析、回归模型和敏感性分析时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0081"
    group: "统计、设计与实验自动化"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "clinical-statistics-survival"
---

# 临床统计与生存分析

> Soma 云市场技能 · SOMA-SK-0081 · 统计、设计与实验自动化

## 先画时间轴

明确入组、暴露、随访开始、终点和删失分别发生在何时。若时间零点在各组不一致，先修正设计，不能靠后续模型补救。

## 选择分析

- 只描述到事件时间：Kaplan–Meier，并同时给风险表和区间。
- 估计协变量调整后的相对风险：Cox；检查比例风险，不满足时考虑时间交互或分层。
- 死亡会阻止其他终点发生：区分原因别风险和累积发生函数，按问题选择竞争风险模型。
- 重复事件、多状态或区间删失：采用能表达相应数据结构的方法，不压成普通二分类。

模型公式、连续变量形式、缺失处理和主要对比应在看结果前确定。检查事件数是否支撑参数量、极端权重、影响点、共线性及随访差异。交付效应量、置信区间、绝对风险或生存概率、假设诊断和敏感性结果；不要只交一张生存曲线。

## Cox 建模契约

输入至少包含稳定个体 ID、非负随访时间、明确的事件编码和候选协变量。先记录事件数、删失比例、缺失模式和变量编码，再拟合模型。单因素筛选不能替代预先指定的混杂控制；若使用 LASSO-Cox，特征选择和惩罚参数调优必须完全位于训练重采样内部。

对最终模型输出系数、HR、95% CI、P 值、样本数和事件数，并逐变量检查 Schoenfeld 残差或等价的比例风险诊断。违反假设时采用分层、时间交互或替代模型，并说明变化。运行记录应包含模型公式、参考水平、时间单位、缺失处理、惩罚参数、随机种子和软件版本。
