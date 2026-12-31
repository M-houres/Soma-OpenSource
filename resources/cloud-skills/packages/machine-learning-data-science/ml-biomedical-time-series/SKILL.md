---
name: "生物医学时间序列预测"
displayName: "生物医学时间序列预测"
description: "当用户需要使用TimesFM等基础模型预测生命体征、组学纵向指标或实验监测序列，并评估泄漏、区间和异常时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0059"
    group: "机器学习与数据科学"
    phase: "acquire"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-biological-foundation-models/0.3.0/package.tar.gz"
      commit: "12b5971f51b9cde0be9817cad4f1c14e370e531c65a45432dc3c97c38c97343c"
      kind: soma-import
    references: []
  source:
    package: "21 生物基础模型"
    sourceId: "ml-biomedical-time-series"
    legacyId: "codar-biological-foundation-models-skill-968fc835494c"
---

# 生物医学时间序列预测

> Soma 云市场技能 · SOMA-SK-0059 · 机器学习与数据科学

先明确时间单位、采样频率、预测窗、临床或科研决策点，以及同一对象是否有多条序列。随机划分会把未来信息泄漏给训练或评估阶段；必须按时间切分，并在多受试者数据中同时保护个体边界。

建立季节性朴素法、最近值或传统统计模型作为基线，再考虑 TimesFM 等零样本基础模型。输入应按真实时间排序，重复时间点、缺失、内部间断、检测下限和干预事件需要显式处理。预测区间必须检查经验覆盖率，不能只报告点预测。

需要实际预测时先读取[数据与验证规范](references/数据与验证规范.md)，再运行 `scripts/forecast_timesfm.py`。先用 `--dry-run` 检查输入与推理计划；模型权重下载、GPU 使用和网络访问必须由运行环境明确允许。维护脚本时运行 `scripts/test_forecast_timesfm.py`，该测试不下载模型。

交付预测值、分位数区间、回测指标、基线比较、数据泄漏检查和不适用说明。观察到的异常必须区分模型残差、采集错误和真实生物变化，不能自动转化为临床告警。
