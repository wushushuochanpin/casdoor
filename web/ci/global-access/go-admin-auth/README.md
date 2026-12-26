# 管理员原生登录

此补丁叠加在上次已核验的 global-access 版本上。它保留 Casdoor 的原生会话、组织策略、MFA 设置、密码校验与记住设备逻辑，无新增表、迁移、个人策略、客户端参数或路由。

默认使用 `/login/identity`。原生请求的 `type=login` 独立于同客户端的 OIDC `type=code`。后端只在已登录用户仍是有效的 identity 管理员、实际非共享应用为组织默认的 `admin/app-account-center`、会话及应用登记均有效时，向该会话的 `/api/get-account` 提供 `data.idcCenterAdminAuth`。其 `method=native` 仅代表已完成登录，不能作为强认证依据。服务端记录登录时刻和原生会话截止时间，均为 Unix 秒。

仅在明确设置 `CASDOOR_IDC_CENTER_ADMIN_LOGIN_ENABLED=true` 时启用原有定制管理员登录和强制验证，阻止 identity 管理员关闭动态码。原有 `/api/get-default-application?id=admin/identity` 的 `data2.idcCenterAdminLoginEnabled` 是同一设置的布尔值。该模式的管理员会话证明要求原有有效的强认证，`application=identity/center-admin`，`method=pwd-totp`。

强认证继续由独立的 `idcCenterAdminStrongAuth` 表示，原生模式下仅认可真实本人本地密码和已成功校验的 TOTP。组织通用验证码、记住设备和恢复码不提供此证明。租户管理二次确认仍单独校验。管理员设置摘要只通过已有受信服务会话访问的 `GET /api/get-user?owner=identity&userId=...` 返回。切换前建立的会话不补发管理员证明，需要一次原生登录。

## 离线复放

在具备 APFS 克隆、Go 1.27.3 和已缓存模块的 Mac 上，从 Casdoor 仓库执行。第一个参数是旧版已核验目录，需含 `source/` 和 `casdoor`。第二个目录需含 `go/bin/go` 和 `gopath/pkg/mod`。第三个目录须尚未创建。`IDC_GO_CACHE` 可选，指定已有 Go 缓存时仅克隆副本。

```bash
IDC_GO_CACHE="$sealed/cross" bash web/ci/global-access/go-admin-auth/replay.sh "$sealed" "$sdk" "$output"
```

脚本先在副本重编并核验旧版二进制，再应用补丁，运行控制器和对象层回归，输出 Linux amd64 二进制和摘要。测试仅使用临时 SQLite 和合成身份。脚本不访问网络、不发布、不处理 UI。
