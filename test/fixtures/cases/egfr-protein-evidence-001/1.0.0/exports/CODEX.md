# 在 Codex 或其他智能体中运行

```powershell
node data/fetch.mjs
node workflow/annotate-domains.mjs
node workflow/score-structures.mjs
node workflow/map-variants.mjs
node workflow/grade-evidence.mjs
node workflow/sensitivity-analysis.mjs
node workflow/report.mjs
node workflow/validate-results.mjs
```

只依赖 Node.js 20+ 内置模块。原始文件进入 `data/cache/`，不应提交回案例包。检查 `results/validation.json` 为 `passed` 后再使用结果。

## 选择性重跑

修改 `plddt-threshold` 或 `min-resolved-fraction` 后，只重跑：

```powershell
node workflow/grade-evidence.mjs
node workflow/sensitivity-analysis.mjs
node workflow/report.mjs
node workflow/validate-results.mjs
```

修改来源快照则必须更新 `data/source-lock.json`、`data/manifest.yaml`、`case.yaml` 的校验值，并重新跑全流程。不得只改报告文字。

## 不应推断的内容

结构等级、实验覆盖和 pLDDT 不能用于致病性分类、临床诊断、预后、治疗选择、药物反应或靶点优先级。需要这些结论时，必须引入新的合规证据并进行人工签核。
