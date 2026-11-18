# 智能任务规划助手 · dsh-smart-planner

A task planner for DeepSeek Harness. It turns a project name, due date, task type, level, total hours, and buffer choice into staged tasks scheduled onto daily plans, then checks in each evening.

## 安装

在 DeepSeek Harness 的 **Plugins → Plugin Market** 中搜索「智能任务规划助手」或 `dsh-smart-planner`，点击安装。也可以使用 CLI：

```sh
dsh plugin --profile web add dsh-smart-planner
```

要求：DSH `>=0.2.2-rc.3`，Web UI。

## 功能

- **任务列表**：新建项目；按论文、英语备考、汇报、事务、其他类型拆阶段；可改标题、时长、固定日期。
- **每日计划**：按天查看排期、当日已排/上限/剩余与高优先级数量。
- **容量看板**：从今天起逐日显示日期、星期、已排/上限、剩余、内容；支持未来 7 天、未来一个月、全部；缓冲日有标记。
- **项目看板**：项目完成率、剩余天数、每个阶段的完成情况。
- **复盘**：每天 21:30 复盘；未完成任务可挪到缓冲日、剩余空档，或暂时不调整；支持周回顾、月回顾。
- **缓冲**：创建项目时选择「留 1 天」；截止日前一天成为缓冲日，自动排期不会往缓冲日放非固定任务。
- **固定会话**：首次打开会创建或复用置顶会话「智能任务规划助手」，并打开它。
- **小鱼入口**：每个对话标题前有一条淡蓝色小鱼。单击展开今日任务，勾选即完成；双击打开固定会话。

## 首次打开会发生什么

- 插件会查找标题为「智能任务规划助手」的会话；找到就复用并置顶，找不到才新建。
- 如果该会话是空白会话，插件会发出一条欢迎请求，让助手回复问候和输入格式。这会消耗**一次模型调用**。
- 固定会话是普通的 DSH 会话，不是操作系统级独立窗口。
- 每个对话标题前的小鱼来自 `conversation.header.leading`；任务浮层只覆盖一小块区域，单击外部或再次点小鱼即可收起。

## 数据与隐私

- 计划和复盘数据保存在本机 `~/.dsh/smart-planner/data.json`。
- 插件没有第三方遥测或上传；欢迎问候通过 DSH 当前配置的模型完成。
- 固定会话和任务勾选使用 DSH 的 Session/Workspace 服务。

## 限制

- 提醒和复盘需要 DSH Web 页面处于打开状态。
- 首次欢迎会消耗一次模型调用；如果模型不可用，会退回到会话上方的提示条。
- 「留 1 天缓冲」只在截止日期前至少还有一天时生效；截止太近时不会创建缓冲日。
- 自动排期会尊重人工固定的日期；固定日期优先于每日容量上限。

## 开发

这个包是纯 JavaScript 的 DSH bundle：

- `dsh.bundle.patch` → `cordis.patch.yml`
- `index.js`：Host 工具、数据 API、排期逻辑
- `client.js`：五个视图、固定会话、小鱼、任务浮层
- `locale/*.json`：中英文文案
- `icon.svg` / `assets/icon-180.png`：插件与市场图标

无需构建步骤。

## License

MIT
