---
name: protein-complex-prediction
description: "用 AlphaFold-Multimer/Boltz 预测复合物，评估 ipTM/pTM、界面与冲突，输出可复现模型。"
license: Apache-2.0
compatibility: "Requires python>=3.10, boltz, torch, biopython. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "boltz", "torch", "biopython"]
    inputs: ["复合物序列/FASTA", "化学计量比", "MSA/模板（可选）"]
    outputs: ["结构模型", "置信度指标", "界面残基表", "评估报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id protein-complex-prediction"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "Boltz"
        url: "https://github.com/jwohlwend/boltz"
        license: "MIT"
      - name: "AlphaFold-Multimer"
        url: "https://github.com/google-deepmind/alphafold"
        license: "Apache-2.0"
---

# 蛋白复合物结构预测与评估

## 适用范围

用 AlphaFold-Multimer/Boltz 预测复合物，评估 ipTM/pTM、界面与冲突，输出可复现模型。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 复合物序列/FASTA；化学计量比；MSA/模板（可选） |
| 输出 | 结构模型；置信度指标；界面残基表；评估报告 |

## 工作流

1. 确认序列、化学计量比与物种来源。
2. 选择模型与 MSA 策略，记录版本。
3. 预测多个 seed，比较 ipTM/pTM 与界面。
4. 检查链冲突、标签与低置信区域。
5. 把模型、置信度与限制一起归档。

## 可执行命令

```bash
boltz predict complex.yaml --out_dir runs/boltz --use_msa_server
python scripts/complex_qc.py --model runs/boltz --out qc.json
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 化学计量比正确
- ipTM/pTM 报告
- 低置信界面已标注

## 常见错误

- 不要把预测结构当实验结构
- 不要忽略柔性区域与多构象

## 上游与许可

- Boltz: https://github.com/jwohlwend/boltz (MIT)
- AlphaFold-Multimer: https://github.com/google-deepmind/alphafold (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
