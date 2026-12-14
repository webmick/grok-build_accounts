# Grok Build Accounts

作者：Mick  
版本：**1.1.0**

本机保存多个 Cursor 登录会话，侧栏一键换号，顺带看每个号的用量和重置时间。  
数据只写在 `%USERPROFILE%\.grok_build_accounts\`，不上传。

> 若本机还有旧目录 `%USERPROFILE%\.cursor-account-manager\`，首次启动会自动迁到新目录。

## 安装

1. 先装 [Node.js](https://nodejs.org/) **22+**（扩展要用它读写 Cursor 的状态库）。确认：

   ```bash
   node -v
   ```

2. 拿到仓库里的 `grok-build-accounts-1.1.0.vsix`，任选一种方式安装：

   - **界面**：扩展面板 → 右上角 `···` → **Install from VSIX…**
   - **命令行**：

     ```bash
     cursor --install-extension grok-build-accounts-1.1.0.vsix --force
     ```

3. `Ctrl+Shift+P` → **Developer: Reload Window**。左侧应出现 **Grok Build Accounts**。

若以前装过旧版「Cursor 账号管理器」，可先卸掉再装本包，避免两个扩展并存。

若图标还是白块或版本没变，完全退出 Cursor 再开一次（软重载有时刷不掉活动栏图标）。

一般不用填路径。只有「新增账号」弹窗起不来时，再到设置里搜 `grokBuildAccounts.cursorPath`。

## 第一次使用

1. 打开 **Grok Build Accounts**，点 **新增账号**。
2. 会另开一个 Cursor 窗口，在那边登录要存的号；当前窗口不用退出。
3. 登好后回到原窗口，点 **已登录**，起个备注名。
4. 其它号重复即可。之后用 **切换账号** 换号。

也可以 **添加当前账号**，直接把现在这个窗口的登录存下来。

会话过期：用对应邮箱重新登录，再对该账号执行 **用当前登录更新此账号**。

## 侧栏

每个号会显示备注、邮箱、套餐、已用比例或剩余金额、token 合计、距离重置多久、是不是当前登录。

- 用量来自 Cursor 当前周期接口；刷新时会尽量带上按模型汇总的 token。
- 启动时会刷新全部已存账号；非当前号看的是上次结果，不用先切过去。
- 默认已用 ≥ 80%，或距重置不足 24 小时，会提醒一次（设置里搜「Grok Build Accounts」可改）。
- 接口挂了可以用 **手动设置重置日**，格式 `YYYY-MM-DD`（北京时间 0 点）。有自动结果时优先自动。

## 切换账号

切换前会：

- 把当前登录键备份到 `backups\`（只备份登录相关键，不复制整份状态库）
- 若当前邮箱已在列表里，顺手更新它的会话

只动 `cursorAuth/*` 和 `glass.lastSignedInAuthId`。不改机器码，也不动聊天和普通设置。

只重载窗口不够，主进程可能还握着旧登录；扩展会等 Cursor 退出后再写入并拉起。

失败了就跑 **恢复切换前的会话**。状态库被占用时，先关掉多余窗口再切。

## 命令

命令面板分类：**Grok Build Accounts**

| 命令 | 作用 |
|------|------|
| 新增账号 | 另开窗口登录并保存 |
| 添加当前账号 | 保存当前窗口登录 |
| 切换账号 | 换号并重启 Cursor |
| 刷新全部用量 | 拉用量 / token |
| 用当前登录更新此账号 | 过期后更新令牌 |
| 重命名账号 | 改备注 |
| 手动设置重置日 | 补重置日 |
| 删除账号 | 只删本机档案 |
| 恢复切换前的会话 | 切换失败时回滚 |
| 查看账号详情 | 输出面板（不含密钥） |

## 隐私

会话文件里有登录令牌，等价于这台电脑上的 Cursor 登录。别把 `%USERPROFILE%\.grok_build_accounts\` 拷给别人，也别提交进仓库。

不做注册、不绕过计费。新增账号时会临时用独立数据目录登录，存完就关；日常仍是一次一个登录态。

## 开发

```bash
npm install
npm run check
npm run package
```

`npm run check` 在临时库上验证读写，不会动你正在用的登录。  
`npm run package` 打出 `.vsix`。
