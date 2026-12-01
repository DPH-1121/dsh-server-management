# dsh-server-management

- 安装、配置和验证方式见 [README.md](README.md)。
- `src/index.js` 注册 Harness 工具，`src/inventory.js` 维护清单格式，`src/ssh.js` 实现固定的 SSH 检查。
- 验证使用隔离的 `DSH_HOME` 和占位或回环地址。真实服务器清单、私钥和认证信息保存在版本库外。
