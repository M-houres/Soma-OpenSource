---
name: tacrolimus-cyp3a5
description: "按 CYP3A5 expresser/non-expresser 表型评估他克莫司起始剂量与谷浓度监测，结合移植类型与合并用药。"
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
    inputs: ["CYP3A5 genotype", "移植类型", "体重与肝肾功能", "合并用药"]
    outputs: ["起始剂量参考", "TDM 计划", "解释说明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id tacrolimus-cyp3a5"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC tacrolimus"
        url: "https://cpicpgx.org/guidelines/"
        license: "CC-BY-4.0"
---

# 他克莫司 CYP3A5 剂量评估

## 适用范围

按 CYP3A5 expresser/non-expresser 表型评估他克莫司起始剂量与谷浓度监测，结合移植类型与合并用药。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | CYP3A5 genotype；移植类型；体重与肝肾功能；合并用药 |
| 输出 | 起始剂量参考；TDM 计划；解释说明 |

## 工作流

1. 确认 CYP3A5*3 等位基因与表型。
2. 按移植类型与体重确定起始剂量区间。
3. 列出唑类抗真菌药、钙通道阻滞剂等相互作用。
4. 设定谷浓度目标与监测时点。
5. 把基因型、剂量与 TDM 结果一起解释。

## 可执行命令

```bash
python scripts/tacrolimus_dose.py --cyp3a5 '*1/*3' --transplant kidney --weight 70 --out dose.csv
python scripts/tdm_plan.py --dose dose.csv --out tdm-plan.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 表型判定与基因型一致
- 剂量按体重/移植类型分层
- TDM 时点符合稳态

## 常见错误

- 不要忽略他克莫司的窄治疗窗
- 不要用基因型替代 TDM

## 上游与许可

- CPIC tacrolimus: https://cpicpgx.org/guidelines/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
