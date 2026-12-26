# 原生登录和既有管理员入口

默认使用 Casdoor 原生登录、原生 MFA 和原生用户编辑页。北京的 `/login/identity` 通过 `GET /api/get-default-application?id=admin/identity` 取得组织默认应用 `app-account-center`。旧书签 `/login/center-admin` 自动替换为原生入口，默认返回应用列表，只接受原有白名单中的会话策略页面。只传入路由状态中的站内目标，不沿用旧链接其余参数。

唯一开关在服务端。只有 `CASDOOR_IDC_CENTER_ADMIN_LOGIN_ENABLED=true` 才应返回 `data2.idcCenterAdminLoginEnabled` 布尔真值。前端只接受来自上述接口的成功响应，并要求应用所有者为 `admin` 且所属组织为 `identity`。加载失败、标记缺失、字符串值或其他应用都不启用旧流程。入口不读取前端环境变量、URL 或浏览器缓存决定模式。服务端仍需按实际配置执行规则。

显式启用时，旧入口继续使用原实现，原生用户编辑页和“我的账户”中仅 `identity` 组织已保存的管理员无法关闭多因素认证。其他组织以及应用自己的独立认证要求不变。本补丁不修改绑定或删除 API，不增加个人策略、独立登录页或管理菜单。

## 在原生构建链使用

先执行上层 `global-access/overlay.py`，再运行下列命令。第一条在 Vite 构建前执行，第二条在构建成功后执行。`here` 指向 `web/ci/global-access`，`out` 指向含 `web/` 及 `tmp/` 的独立输出目录。

```bash
python3 -IB "$here/admin-ui/overlay.py" "$out/web"
TMPDIR="$out/tmp" node "$here/admin-ui/smoke.mjs" "$out"
```

## 离线重放

使用外置盘上的上版原生源副本和一个尚不存在的新目录。需要现有 Vite 依赖、Chrome 和可以解析 `@playwright/test` 的本地 package.json。

```bash
export HOSTED_PLAYWRIGHT_PACKAGE=/Volumes/Work/Dev/developer/superchat/frontend/package.json
bash web/ci/global-access/admin-ui/build.sh "$PREVIOUS_NATIVE_WEB" "$NEW_OUTPUT"
```

`baseline.sha256` 限定补丁输入。工具只在副本中执行类型检查、构建和页面测试。输出完整 `build.tar.gz`、压缩包 SHA-256、逐文件清单及两组浏览器日志。浏览器拦截所有请求，仅使用本地页面和虚构数据。测试覆盖原生密码登录、原生动态码、服务失败、错误提示、旧链接返回、原管理入口及 MFA 设置，成功必须同时回读登录后账号并显示所属组织的应用。正式服务状态和实际账号权限需在发布时单独核验。
