# 发布清单 · dsh-smart-planner

这个目录是**发布副本**，不会改动 `../smart-planner` 里正在使用的本地插件。

## 当前状态

- [x] 包名改为 `dsh-smart-planner`（npm 上当前未被占用）
- [x] 移除 `private: true`
- [x] 保留 `dsh.bundle.patch` → `cordis.patch.yml`
- [x] 补 `engines.dsh`、`license`、`keywords`、`publishConfig`
- [x] 补 README、LICENSE、180px 市场图标
- [x] 中英文 `meta.description` 写明「首次欢迎消耗一次模型调用」
- [x] 填入 GitHub 仓库地址（`repository` / `homepage` / `bugs`）
- [ ] npm 登录并发布
- [ ] 创建公开 GitHub 仓库并推送
- [ ] 向 awesome-dsh-plugin 提交收录 PR

## 1. 创建 GitHub 仓库

仓库名建议 `dsh-smart-planner`，公开，加 `dsh-plugin` topic；仓库创建满 1 天后才能通过市场 CI 的年龄检查。

`package.json` 已写入以下仓库信息：

```json
"repository": {
  "type": "git",
  "url": "git+https://github.com/Sophia-DuoDuo/dsh-smart-planner.git"
},
"homepage": "https://github.com/Sophia-DuoDuo/dsh-smart-planner#readme",
"bugs": {
  "url": "https://github.com/Sophia-DuoDuo/dsh-smart-planner/issues"
}
```

catalog 的 npm 映射靠 `repository` 指回这个仓库；不填会导致 npm 包和收录条目关联不上。

## 2. 发布到 npm

这台机器没有全局 `npm`，但有 DSH 自带的 pnpm：

```sh
NODE=/Users/hesy/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node
PNPM=/Users/hesy/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.mjs

"$NODE" "$PNPM" login
"$NODE" "$PNPM" pack
"$NODE" "$PNPM" publish --access public
```

发布前确认：

```sh
tar -tzf dsh-smart-planner-1.0.0.tgz
```

应至少包含 `package.json`、`index.js`、`client.js`、`cordis.patch.yml`、`locale/*.json`、`icon.svg`、`assets/icon-180.png`、`README.md`、`LICENSE`。

> 不要把 npm token 发到聊天里；在本机终端登录即可。没有 npm 账号也可以在 https://www.npmjs.com/signup 注册。

## 3. 推送 GitHub

```sh
cd /Users/hesy/Documents/deepseek-harness/default-workspace/smart-planner-publish
git init
git config user.name "Sophia-DuoDuo"
git config user.email "you@example.com"
git add .
git commit -m "feat: dsh smart planner 1.0.0"
git branch -M main
git remote add origin https://github.com/Sophia-DuoDuo/dsh-smart-planner.git
git push -u origin main
git tag v1.0.0
git push --tags
```

如果 GitHub 要求登录，按提示完成；不要把密码或 token 写进仓库。

## 4. 向 awesome-dsh-plugin 提交收录

dshmarket 的目录来自 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，**不是** dsh-market 仓库。

1. Fork `awesome-dsh-plugin/awesome-dsh-plugin`。
2. 新增 `data/plugins/Sophia-DuoDuo__dsh-smart-planner.yml`，内容使用本目录的 `market-entry.yml`，把 `Sophia-DuoDuo` 替换成你的 GitHub 用户名。
3. 提交 PR；CI 通过后由维护者审核，合并后站点和 dshmarket 目录通常一天内更新。
4. 不要手改生成的 README，也不要改别人的条目。

## 上架后

用户可以在 **Plugins → Plugin Market** 搜索「智能任务规划助手」或 `dsh-smart-planner` 安装。也可以：

```sh
dsh plugin --profile web add dsh-smart-planner
```

如果用户同时装有旧的本地 `@local/smart-planner`，建议先卸载旧的，避免两个 bundle 都插入 `smart-planner` 行。

## 可选：截图

市场卡片可以展示 1–8 张 GitHub 托管的截图。把真实截图放进 `assets/`，在仓库根添加 `screenshots.json`：

```json
["assets/shot-chat.png", "assets/shot-capacity.png", "assets/shot-fish.png"]
```

不要用旧版四视图/右下角悬浮卡的截图；需要用当前版本的固定会话、容量看板和小鱼浮层。
