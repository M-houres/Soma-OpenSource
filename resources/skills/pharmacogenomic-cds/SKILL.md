---
name: pharmacogenomic-cds
description: "把 PGx 结果接入 CDS 规则：触发条件、推荐动作、证据链接与忽略理由，避免硬编码到界面。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pydantic, jsonlogic. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pydantic", "jsonlogic"]
    inputs: ["PGx 结果", "药物订单", "CDS 规则库"]
    outputs: ["CDS 触发日志", "推荐动作", "规则版本"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pharmacogenomic-cds"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC"
        url: "https://cpicpgx.org/"
        license: "CC-BY-4.0"
      - name: "HL7 CDS Hooks"
        url: "https://cds-hooks.hl7.org/"
        license: "CC0-1.0"
---

# PGx 临床决策支持规则接入

## 适用范围

把 PGx 结果接入 CDS 规则：触发条件、推荐动作、证据链接与忽略理由，避免硬编码到界面。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | PGx 结果；药物订单；CDS 规则库 |
| 输出 | CDS 触发日志；推荐动作；规则版本 |

## 工作流

1. 把规则写成可测试的 JSON/YAML，不写在 UI 里。
2. 定义触发条件、适用人群、推荐动作与证据链接。
3. 为每条规则写单元测试与阴性案例。
4. 记录医生忽略理由与规则版本。
5. 定期用新指南回归测试。

## 可执行命令

```bash
python scripts/cds_rules.py --rules cds.yaml --pgx pgx.json --order order.json --out cds.json
python scripts/cds_test.py --rules cds.yaml --cases cases/ --out test-report.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每条规则可追溯到指南
- 阴性案例不触发
- 规则版本与指南版本绑定

## 常见错误

- 不要把 CDS 建议写成强制医嘱
- 不要在没有证据链接时弹窗

## 上游与许可

- CPIC: https://cpicpgx.org/ (CC-BY-4.0)
- HL7 CDS Hooks: https://cds-hooks.hl7.org/ (CC0-1.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
