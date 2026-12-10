# 智能任务规划助手 · dsh-smart-planner

A quiet task planner for DeepSeek Harness. It combines a manual weekly timetable, date-ordered staged projects, a fixed assistant chat and a small bird entry beside every conversation title. A/B/C levels, catch-up review and two editable personas keep the plan practical.

## 安装

在 DeepSeek Harness 的 **Plugins → Plugin Market** 中搜索「智能任务规划助手」或 `dsh-smart-planner`，点击安装。也可以使用 CLI：

```sh
dsh plugin --profile web add dsh-smart-planner
```

要求：DSH `>=0.2.2-rc.3`，Web UI。

## 功能

- **本周航线**：手动录入课程与固定安排；早/午/晚 + 三个休息段；上一周/下一周切换，左右滑动；点空白格添加，点条目编辑。
- **任务舱单**：新建项目；按论文、英语备考、汇报、事务、其他类型拆阶段；A/B/C 三级；可改标题、时长、固定日期；项目与阶段都按日期自动排序。
- **今日航迹 / 行囊**：逐日查看已排/上限/剩余、高优先级数量；未完成任务可勾选完成；容量超限会提示。
- **航程**：项目完成率、剩余天数、阶段完成情况；已完成项目三天后自动清理。
- **归航复盘**：晚间复盘；支持补昨日复盘、周回顾、月回顾；复盘建议会参考双人格设置；复盘与早间提醒采用横向两行排版。
- **果实补给**：每完成一个项目，收获一枚手绘果实；果实与飞鸟使用同一套赭黄 / 青绿 / 墨褐三色。
- **等级说明**：A 重要且紧急，B 重要但不紧急，C 不重要但紧急；悬停或键盘聚焦显示完整解释。
- **纸色/皮肤**：暖纸、无心绿、余白、雀梅、无五种纸色；另有环雾青柠绿皮肤，只用青柠绿与粉。作用范围可选仅插件、整个 DSH，或全皮肤统一所有对话。
- **双人格**：机器人（默认名“机器人”）与客户（默认名“老大”）各有 I/E、N/S、T/F、J/P 四组选择；会影响助手的表达方式、复盘语气和排期间隔。
- **固定会话**：首次打开查找或创建固定会话；多个同名会话时请你选择；设置里可重新选择。
- **飞鸟入口**：每个对话标题前有一只飞鸟。单击展开今日任务，勾选即完成；双击打开固定会话。
- **缓冲**：新建/编辑项目可设 0–14 天缓冲；同日重复可选，勾选后同一天可拆多段。
## 首次打开会发生什么

- 插件会查找标题为「智能任务规划助手」的会话；找到就复用并置顶，找不到才新建。
- 如果该会话是空白会话，插件会发出一条欢迎请求，让助手回复问候和输入格式。这会消耗**一次模型调用**。
- 固定会话是普通 DSH 会话，不是操作系统级独立窗口。
- 飞鸟来自 `conversation.header.leading`；任务浮层只覆盖一小块区域，单击外部或再次点鸟即可收起。

## 数据与隐私

- 计划和复盘数据保存在本机 `~/.dsh/smart-planner/data.json`。
- 纸色、页签顺序、固定会话选择保存在浏览器本地存储。
- 插件没有第三方遥测或上传；欢迎问候通过 DSH 当前配置的模型完成。
- 固定会话和任务勾选使用 DSH 的 Session/Workspace 服务。

## 限制

- 提醒和复盘需要 DSH Web 页面处于打开状态。
- 首次欢迎会消耗一次模型调用；如果模型不可用，会退回到会话上方的提示条。
- 缓冲天数可设 0–14 天；截止太近时不会创建缓冲日。
- 自动排期会尊重人工固定日期；固定日期优先于每日容量上限。
- 补复盘依赖当天保存的 `dayPlans` 快照，早于启用该功能的日期无法补。

## 开发

这个包是纯 JavaScript 的 DSH bundle：

- `dsh.bundle.patch` → `cordis.patch.yml`
- `index.js`：Host 工具、数据 API、排期逻辑
- `client.js`：七个视图、固定会话、飞鸟、任务浮层
- `locale/*.json`：中英文文案
- `icon.svg` / `assets/icon-180.png`：插件与市场图标

无需构建步骤。

## License

MIT
