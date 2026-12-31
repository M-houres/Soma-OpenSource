---
name: totalsegmentator-organ-segmentation
description: "用 TotalSegmentator 做 CT/MR 多器官分割，校验标签、体积与异常病例，输出结构化掩膜。"
license: Apache-2.0
compatibility: "Requires python>=3.10, TotalSegmentator, SimpleITK. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "TotalSegmentator", "SimpleITK"]
    inputs: ["CT/MR NIfTI", "任务类型（total/appendicular 等）", "GPU/CPU 配置"]
    outputs: ["多器官 mask", "体积表", "失败病例清单"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id totalsegmentator-organ-segmentation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "TotalSegmentator"
        url: "https://github.com/wasserth/TotalSegmentator"
        license: "Apache-2.0"
---

# TotalSegmentator 器官分割

## 适用范围

用 TotalSegmentator 做 CT/MR 多器官分割，校验标签、体积与异常病例，输出结构化掩膜。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | CT/MR NIfTI；任务类型（total/appendicular 等）；GPU/CPU 配置 |
| 输出 | 多器官 mask；体积表；失败病例清单 |

## 工作流

1. 确认影像模态、层厚与方向。
2. 选择任务与模型版本，记录权重版本。
3. 批量推理并检查空 mask、标签缺失与体积异常。
4. 对关键器官做人工抽查。
5. 输出 mask 与体积表，保留失败原因。

## 可执行命令

```bash
TotalSegmentator -i ct.nii.gz -o seg/ --task total --ml
python scripts/segment_qc.py --seg seg/ --out qc.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 标签与任务版本一致
- 关键器官 mask 非空
- 体积单位与层厚一致

## 常见错误

- 不要用 CT 模型直接跑 MR
- 不要忽略金属伪影导致的失败

## 上游与许可

- TotalSegmentator: https://github.com/wasserth/TotalSegmentator (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
