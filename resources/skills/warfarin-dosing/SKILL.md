---
name: warfarin-dosing
description: "结合 CYP2C9、VKORC1、年龄、体重与合并用药评估华法林起始剂量，强调 INR 监测优先。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["CYP2C9/VKORC1 结果", "年龄/体重/身高", "合并用药与 INR"]
    outputs: ["剂量参考区间", "监测计划", "解释说明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id warfarin-dosing"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC warfarin"
        url: "https://cpicpgx.org/guidelines/"
        license: "CC-BY-4.0"
      - name: "PharmGKB warfarin"
        url: "https://www.pharmgkb.org/"
        license: "CC-BY-SA-4.0"
---

# 华法林基因导向剂量评估

## 适用范围

结合 CYP2C9、VKORC1、年龄、体重与合并用药评估华法林起始剂量，强调 INR 监测优先。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | CYP2C9/VKORC1 结果；年龄/体重/身高；合并用药与 INR |
| 输出 | 剂量参考区间；监测计划；解释说明 |

## 工作流

1. 确认基因结果与临床变量完整。
2. 用经验证算法或 CPIC 推荐估算起始剂量，不自行拟合。
3. 列出影响 INR 的合并用药与饮食因素。
4. 设定 INR 监测频率与调整规则。
5. 把基因解释与剂量建议分开写。

## 可执行命令

```bash
python scripts/warfarin_dose.py --cyp2c9 '*1/*2' --vkorc1 GA --age 72 --weight 68 --out dose.csv
python scripts/inr_plan.py --dose dose.csv --out inr-plan.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 算法来源与版本可追溯
- 未把起始剂量写成固定值
- INR 监测计划明确

## 常见错误

- 不要用基因型替代 INR 监测
- 不要忽略胺碘酮等强相互作用药物

## 上游与许可

- CPIC warfarin: https://cpicpgx.org/guidelines/ (CC-BY-4.0)
- PharmGKB warfarin: https://www.pharmgkb.org/ (CC-BY-SA-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
