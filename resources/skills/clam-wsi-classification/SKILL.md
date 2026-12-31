---
name: clam-wsi-classification
description: "用 CLAM 的 attention MIL 做 WSI 分类，处理 tile 特征、弱标签、队列划分与注意力热图。"
license: Apache-2.0
compatibility: "Requires python>=3.10, torch, CLAM, openslide. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["python>=3.10", "torch", "CLAM", "openslide"]
    inputs: ["WSI tile 特征", "切片级标签", "训练/验证/测试划分"]
    outputs: ["切片预测", "注意力热图", "评估指标", "模型卡"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id clam-wsi-classification"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CLAM"
        url: "https://github.com/mahmoodlab/CLAM"
        license: "GPL-3.0"
---

# CLAM 全切片分类

## 适用范围

用 CLAM 的 attention MIL 做 WSI 分类，处理 tile 特征、弱标签、队列划分与注意力热图。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | WSI tile 特征；切片级标签；训练/验证/测试划分 |
| 输出 | 切片预测；注意力热图；评估指标；模型卡 |

## 工作流

1. 先按患者划分训练/验证/测试，避免切片泄漏。
2. 提取固定特征并保存 tile 坐标。
3. 训练 attention MIL，记录类别不平衡处理。
4. 在测试集报告 AUC、敏感度、特异度与校准。
5. 导出注意力热图并抽查。

## 可执行命令

```bash
python scripts/clam_train.py --features features/ --labels labels.csv --split split.csv --out runs/clam/
python scripts/clam_heatmap.py --model runs/clam/best.pt --slide slide.svs --out heatmap.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 按患者划分
- 特征提取与训练一致
- 测试集不参与调参

## 常见错误

- 不要按切片随机划分
- 不要把注意力热图当病理诊断

## 上游与许可

- CLAM: https://github.com/mahmoodlab/CLAM (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
