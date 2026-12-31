# Soma 4.6.3

## 重点更新

- 修复部分 Windows 安全软件允许普通文件写入、却阻止 micromamba 解包 DLL 时，Python 和 R 科研环境持续准备失败的问题。
- 遇到 `Can't create *.dll`、`Error when extracting package` 和 `incorrect downloads` 组合错误时，Soma 会校验已锁定包，再由应用侧按 micromamba 的缓存布局安全解包。
- 回退解包完成后，micromamba 继续执行离线环境链接和解释器验证，不需要关闭 360、金山毒霸或其他安全软件。
- 保留 4.6.2 的科研引擎复制发布、单数据目录实例守卫、包缓存重建，以及 4.6.1 的长路径和网络恢复修复。

## 验证

- Windows 安装器冒烟、真实 Python 环境创建、MCP RPC、数据库迁移和重复启动测试通过。
- 在启用 360 与金山毒的 Windows 10 实机上，应用侧解包 100 个已验证 conda 包后成功创建 Python 环境，并执行输出 `42`。
- 环境引擎完整测试通过：45 个测试文件，1107 个测试通过，70 个跳过。

## 已知限制

- 这是 Windows 内部未签名例外版本。Windows 可能显示未知发布者或 Smart App Control 提示。
- 如果安全软件阻止 Soma、micromamba 或 Node 写入整个数据目录，仍需将 Soma 加入信任区。
