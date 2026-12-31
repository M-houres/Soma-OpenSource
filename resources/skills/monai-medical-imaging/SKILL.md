---
name: monai-medical-imaging
description: "用 MONAI 构建可复现的影像预处理、分割/分类训练与推理管线，记录变换、划分与随机种子。"
license: Apache-2.0
compatibility: "Requires python>=3.10, torch, monai, nibabel. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "torch", "monai", "nibabel"]
    inputs: ["NIfTI/DICOM 影像", "分割/分类标签", "数据划分"]
    outputs: ["训练配置", "模型权重", "推理结果", "评估指标"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id monai-medical-imaging"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "MONAI"
        url: "https://github.com/Project-MONAI/MONAI"
        license: "Apache-2.0"
---

# MONAI 医学影像建模

## 适用范围

用 MONAI 构建可复现的影像预处理、分割/分类训练与推理管线，记录变换、划分与随机种子。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | NIfTI/DICOM 影像；分割/分类标签；数据划分 |
| 输出 | 训练配置；模型权重；推理结果；评估指标 |

## 工作流

1. 先固定数据划分与预处理，再调模型。
2. 用 MONAI transforms 组合重采样、强度归一化与增强。
3. 训练时记录 seed、增强参数与验证指标。
4. 在独立验证集评估，不只报训练集。
5. 导出推理配置与模型卡。

## 可执行命令

```bash
python scripts/monai_train.py --config config.yaml --out runs/monai/
python scripts/monai_infer.py --model runs/monai/best.pt --input test/ --out preds/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 训练/验证/测试划分无泄漏
- 重采样间距一致
- 指标含置信区间

## 常见错误

- 不要在同一受试者上同时训练和验证
- 不要忽略影像方向与强度归一化

## 上游与许可

- MONAI: https://github.com/Project-MONAI/MONAI (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
