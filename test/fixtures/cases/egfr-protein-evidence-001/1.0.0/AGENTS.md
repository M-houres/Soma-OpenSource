# 外部智能体执行约定

1. 先阅读 `README.md`、`data/DATA.md`、`data/source-lock.json`、`data/manifest.yaml`。
2. 运行 `node data/fetch.mjs`。脚本必须逐文件核对大小和 SHA-256；任何不符都必须停止。
3. 按 `case.yaml` 或 `workflow/steps.yaml` 的依赖顺序运行八个阶段，不得跳过 `validate-results`。
4. 只能把实际写入 `results/` 的文件当作结果；不得用记忆值补写序列、pLDDT、覆盖、变异或敏感性计数。
5. 修改 `plddt-threshold` 或 `min-resolved-fraction` 时，只重跑从 `grade-evidence` 开始的下游步骤；上游已验证输出可以复用。
6. 原始 UniProt JSON、PDB 坐标和 AlphaFold 模型不得写回案例包，也不得公开再分发。
7. PDB 编号必须经 `DBREF` 映射到 UniProt；不得把构建体编号直接当作 UniProt 残基位置。
8. 不得把结构证据等级解释为致病性、临床有效性、治疗选择、药物反应或药物靶点优先级。
