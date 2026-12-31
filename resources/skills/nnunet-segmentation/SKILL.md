---
name: nnunet-segmentation
description: "按 nnU-Net 数据格式组织影像与标签，跑 plans/preprocess/train/predict，记录 fold 与后处理。"
license: Apache-2.0
compatibility: "Requires python>=3.10, nnunetv2, torch, SimpleITK. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "nnunetv2", "torch", "SimpleITK"]
    inputs: ["NIfTI 影像与标签", "数据集 ID", "5-fold 划分"]
    outputs: ["预处理数据", "fold 模型", "分割结果", "Dice/HD95"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id nnunet-segmentation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "nnU-Net"
        url: "https://github.com/MIC-DKFZ/nnUNet"
        license: "Apache-2.0"
---

# nnU-Net 分割训练与推理

## 适用范围

按 nnU-Net 数据格式组织影像与标签，跑 plans/preprocess/train/predict，记录 fold 与后处理。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | NIfTI 影像与标签；数据集 ID；5-fold 划分 |
| 输出 | 预处理数据；fold 模型；分割结果；Dice/HD95 |

## 工作流

1. 按 nnU-Net 命名规范组织 imagesTr/labelsTr。
2. 运行 plan_and_preprocess，检查 spacing 与类别分布。
3. 训练 5 fold，记录 GPU、批大小与 epoch。
4. 推理时用相同预处理与后处理。
5. 在独立测试集报告 Dice、HD95 与失败案例。

## 可执行命令

```bash
nnUNetv2_plan_and_preprocess -d 501 --verify_dataset_integrity
nnUNetv2_train 501 3d_fullres 0 --npz
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 数据集完整性检查通过
- fold 划分按受试者
- 推理与训练预处理一致

## 常见错误

- 不要用测试集调超参
- 不要忽略小结构的分割失败

## 上游与许可

- nnU-Net: https://github.com/MIC-DKFZ/nnUNet (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
