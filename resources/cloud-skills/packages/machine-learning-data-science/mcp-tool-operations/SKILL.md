---
name: "MCP工具发现与故障处理"
displayName: "MCP工具发现与故障处理"
description: "当用户需要发现本插件已配置的 MCP 工具、选择合适工具或排查连接与调用错误时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0026"
    group: "机器学习与数据科学"
    phase: "analyze"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "mcp-tool-operations"
---

# MCP工具发现与故障处理

> Soma 云市场技能 · SOMA-SK-0026 · 机器学习与数据科学

先读取当前会话真实暴露的服务器、工具名和参数模式；配置文件里出现过的名字不代表当前可调用，不能凭记忆补全工具。

## 定位故障

- 看不到服务器：检查进程、地址和连接状态。
- 看得到服务器但没有工具：检查初始化与工具枚举响应。
- 参数错误：对照当前 schema，先做最小只读调用。
- 超时或服务端错误：记录请求范围和错误码，缩小请求后重试。
- 写入结果不确定：先查询外部状态，未确认幂等前不得重复写入。

输出应包括实际可见工具、最小复现、故障所在层和下一步。这个 Skill 只负责发现与排障，不修改 MCP 服务器、组件 ID、地址、权限或协议契约。
