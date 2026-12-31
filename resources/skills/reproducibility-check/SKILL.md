---
name: reproducibility-check
description: "在隔离副本中把项目命令跑两次，比较声明输出的哈希，检查种子、输入与环境锁，输出可审计的复现报告。"
license: Apache-2.0
compatibility: "Requires Python>=3.9 (standard library only). Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.0"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["Python>=3.9"]
    inputs: ["项目目录", "运行命令", "声明的输出路径", "输入数据路径", "环境锁文件"]
    outputs: ["JSON 复现报告", "可选 Markdown 报告"]
    smoke_test: 'python scripts/reproducibility_check.py --project examples/project --command "python analysis.py" --outputs outputs/metrics.json --outputs outputs/predictions.csv --inputs data/input.csv --environment requirements.txt --seed 42 --out repro-check.json'
    workflow_smoke: 'python scripts/reproducibility_check.py --help'
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
---

# 复现检查

## 适用范围

把一个项目按声明的命令放进两份隔离副本各跑一次，核对：

- 命令是否成功退出；
- 声明的输出是否真的生成；
- 两次运行的输出哈希是否一致；
- 输入文件与环境锁文件是否存在，并记录其哈希；
- 是否显式声明随机种子。

它验证的是**软件执行与输出一致性**，不验证科学结论、统计假设或临床有效性。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 项目目录；运行命令；输出路径；输入数据；环境锁文件；可选随机种子 |
| 输出 | JSON 报告；可选 Markdown 报告 |

## 可执行命令

```bash
python scripts/reproducibility_check.py \
  --project examples/project \
  --command "python analysis.py" \
  --outputs outputs/metrics.json \
  --outputs outputs/predictions.csv \
  --inputs data/input.csv \
  --environment requirements.txt \
  --seed 42 \
  --out repro-check.json \
  --markdown repro-check.md
```

参数说明：

- `--project`：项目根目录，脚本会复制到临时目录后执行，不污染原目录。
- `--command`：在项目根目录执行的命令，必须作为一个参数传入。
- `--outputs`：相对项目根目录的输出路径，可重复。
- `--inputs`：相对项目根目录的输入路径，可重复。
- `--environment`：相对项目根目录的环境/锁文件，可重复；省略时自动探测 `requirements.txt`、`environment.yml`、`renv.lock`、`pyproject.toml`、`Pipfile.lock`、`package-lock.json`。
- `--seed`：导出为 `PYTHONHASHSEED`；R 项目请在脚本内使用 `set.seed()`。
- `--runs`：运行次数，默认 2，最少 2。
- `--timeout`：单次运行超时秒数，默认 600。

## 报告字段

```json
{
  "status": "passed",
  "checks": [
    {"id": "outputs_identical", "status": "passed", "detail": "2 output(s)"}
  ],
  "inputs": [{"path": "data/input.csv", "sha256": "..."}],
  "environment": [{"path": "requirements.txt", "sha256": "..."}],
  "outputs": [{"path": "outputs/metrics.json", "equal": true, "sha256": "..."}]
}
```

`status` 为 `passed` 仅表示上述检查全部通过。任何一项检查失败都会返回非零退出码。

## 验收检查

- 两次运行都以 0 退出；
- 所有声明的输出都存在；
- 每个输出的两次 SHA-256 完全一致；
- 输入与环境锁文件的哈希已记录；
- 随机过程有显式种子，或确认分析本身不含随机步骤。

## 常见错误

- 只比较终端输出，不比较落盘文件。
- 把时间戳、绝对路径、运行序号写进输出，导致“假不复现”。
- 输出目录被复制进下一次运行，造成自我污染；本脚本默认忽略 `outputs/`。
- 用同一进程连续跑两次，掩盖全局状态问题；本脚本每次使用全新副本。
- 把“输出一致”误当成“结论正确”。

## 边界

- 不安装依赖，不创建环境；依赖由 Soma 运行时或项目自身的锁文件提供。
- 不判断模型是否过拟合、数据是否泄漏、统计方法是否合适。
- 不替代同行评审、预注册或独立复现。

## 上游与许可

- 本 Skill 正文与脚本由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14