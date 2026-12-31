---
name: "科研表格数据处理"
displayName: "科研表格数据处理"
description: "当用户需要清理、合并、核对或汇总 CSV、TSV、Excel 等科研表格数据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0020"
    group: "机器学习与数据科学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "data-processing-tables"
---

# 科研表格数据处理

> Soma 云市场技能 · SOMA-SK-0020 · 机器学习与数据科学

## 不先改原表

先识别文件编码、表头、主键、单位、缺失值表示和公式列，保留原始文件。颜色、合并单元格和列位置不是可靠的数据定义；含义不清的列先询问。

## 处理规则

- 类型转换前统计无法解析的值，日期必须说明时区和日/月顺序。
- 去重应给出业务键和保留规则，不能直接“删除重复行”。
- 表连接前检查主键唯一性，连接后报告一对多膨胀和两侧未匹配记录。
- 单位换算保留原值、原单位、目标值和公式。
- 派生列使用可重算的脚本或公式，手工修订单独记录。

交付清洁表、字段字典、异常表和处理说明。用处理前后行数、主键数、缺失率和关键数值范围对账；若对不上，先定位差异再交付。
