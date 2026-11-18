/**
 * 智能任务规划助手 — 浏览器端。五个视图 + 全局复盘弹窗 + 次晨清单。
 * 只做渲染与交互；排期与数据存储在 Host（./index.js）。
 */
window.__ModuleLoader__.load({
  id: '@local/smart-planner',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useRef, useMemo } = React
    const e = React.createElement
    const useSyncExternalStore = React.useSyncExternalStore

    const API = '/api/smart-planner'
    const NS = 'smartPlanner'
    const DAYS = [1, 2, 3, 4, 5, 6, 0]

    const zh = {
      panel: '任务规划',
      title: '智能任务规划助手',
      subtitle: '每天 {review} 复盘 · 次日 {morning} 提醒 · 每周约 {weekly} 小时',
      settings: '设置',
      loading: '正在加载任务数据…',
      loadError: '数据加载失败：{msg}',
      retry: '重试',
      tabTasks: '任务列表',
      tabPlan: '每日计划',
      tabCapacity: '容量看板',
      tabBoard: '项目看板',
      capacityTitle: '容量看板',
      capacitySub: '每一天一行，空白日也不省略；用来核对已排/上限和剩余容量。',
      capacityToday: '今日 {date}：已排 {used}/{cap}h，剩余 {left}h',
      capacityWeek: '本周：已排 {used}/{cap}h，剩余 {left}h',
      capacityNext: '未来 {days} 天：已排 {used}/{cap}h，剩余 {left}h',
      colDate: '日期',
      colWeekday: '星期',
      colLoad: '已排/上限',
      colLeft: '剩余',
      colContent: '内容',
      noTasks: '—',
      overBy: '超 {n}h',
      level: '等级',
      totalHours: '目标总时长（小时）',
      totalHoursPlaceholder: '如 10',
      totalHoursRequired: '请填写目标任务总时长（小时）',
      manualNotice: '手动编辑内容或时间会固定当前日期，自动重排不会改回；点「取消固定」可恢复自动。',
      remainingText: '剩余 {n} 小时',
      buffer: '缓冲',
      bufferNone: '缓冲：不留',
      bufferDay: '缓冲：留 1 天',
      bufferChoose: '缓冲：请选择',
      bufferRequired: '请选择是否预留缓冲',
      deadlineLeft: '截止 {date} 前还有 {left}h 可用（总容量 {cap}h，已排 {used}h）',
      capacityMonth: '未来一个月',
      range7: '未来 7 天',
      range30: '未来一个月',
      rangeAll: '全部',
      bufferTag: '缓冲',
      noBuffer: '未预留缓冲',
      bufferAt: '缓冲日 {date}',
      reviewMove: '未完成怎么安排',
      movePlaceholder: '选择安排…',
      moveBuffer: '挪到缓冲日',
      moveGap: '放到剩余空档',
      moveKeep: '先不调整',
      fishHint: '单击看今日任务，双击打开固定对话',
      fishToday: '今日任务',
      fishEmpty: '今天没有排期任务。',
      fishDoubleHint: '双击小鱼，打开「智能任务规划助手」对话',
      greetingTitle: '你好，我是智能任务规划助手',
      greetingBody: '不用把所有 DDL 都装进脑子里。告诉我项目，我来拆阶段、排日期，晚上再陪你复盘。',
      greetingFormat: '直接输入：项目名称 + 截止日期 + 特殊要求（等级、总时长、是否留缓冲）',
      greetingExample: '例如：课程论文《…》，12 月 20 日截止，等级高，总时长 30 小时，留 1 天缓冲',
      greetingOpen: '打开任务规划',
      greetingDismiss: '知道了',
      welcomeTitle: '你好，我是智能任务规划助手',
      welcomeHelloMorning: '早上好',
      welcomeHelloAfternoon: '下午好',
      welcomeHelloEvening: '晚上好',
      welcomeBody: '我会帮你把项目拆成阶段、排到每一天，晚上再陪你复盘。你不需要一次把所有事都想清楚，先把下一件小事放进来就好。',
      welcomeFormat: '输入计划：项目名称 + 截止日期 + 特殊要求（等级、总时长、是否留缓冲）',
      welcomeExample: '例如：课程论文《教师隐性知识流动》，12 月 20 日截止，论文类，等级高，总时长 30 小时，留 1 天缓冲',
      welcomeStart: '开始输入计划',
      welcomeLater: '先自己看看',
      welcomeHint: '安装后首次打开会看到我；之后我就在右下角，随时可以叫我。',
      floatTitle: '智能任务规划助手',
      floatPrompt: '输入计划：项目名称 + 截止日期 + 特殊要求',
      floatOpen: '打开任务规划',
      floatCollapse: '收起',
      floatExpand: '任务规划',
      floatToday: '今天还有 {left}h 余量',
      floatNoPlan: '今天没有排期，留一点空白也很好。',
      floatReviewDone: '今晚复盘已经完成，辛苦了。',
      floatReviewSoon: '今晚 {time} 我会来陪你复盘。',
      floatReviewNow: '复盘时间到了，点开任务规划，我们一起过一遍。',
      encourage1: '先做最要紧的一件，剩下的交给计划。',
      encourage2: '你已经在推进了，不用一下子做到完美。',
      encourage3: '计划不是用来责备自己的，是用来留出余地的。',
      encourage4: '今天能往前走一点，就已经很好。',

      tabReviews: '复盘记录',
      newProject: '新建项目',
      namePlaceholder: '项目名称，如「比较教育课程论文」',
      type: '任务类型',
      due: '截止日期',
      importance: '重要程度',
      imp3: '高（3）',
      imp2: '中（2）',
      imp1: '低（1）',
      customStages: '自定义阶段（可选，用逗号或换行分隔；留空按类型模板拆解）',
      create: '创建并排期',
      creating: '创建中…',
      created: '已创建「{name}」，共 {hours} 小时，拆成 {n} 个阶段',
      nameRequired: '请填写项目名称',
      noProjects: '还没有项目。填写项目名称、类型和截止日期即可自动拆解。',
      projectMeta: '{type} · 截止 {due} · 等级 {imp} · 总时长 {hours}h · {done}/{total} 阶段',
      deleteProject: '删除项目',
      confirmDeleteProject: '确认删除项目？',
      edit: '编辑内容',
      adjust: '调整时间',
      delete: '删除',
      confirmDelete: '确认删除？',
      save: '保存',
      cancel: '取消',
      clearPin: '取消固定',
      hoursText: '约 {n} 小时',
      high: '高优先',
      pinned: '已固定',
      part: '第 {n}/{m} 段',
      progressText: '已完成 {done}/{total} 小时',
      noTasksDay: '这天还没有任务，新增项目后会自动排入。',
      capacity: '{used} / {cap} 小时',
      highCount: '高优先级 {n}/{max}',
      overCapacity: '这天超出预设容量（多为人工固定日期造成），可改期或调高每日时长。',
      prevDay: '‹ 前一天',
      nextDay: '后一天 ›',
      backToday: '回到今天',
      planRange: '排期范围 {from} — {to}',
      unscheduled: '暂未排入',
      unscheduledHint: '截止日前容量不足，可减少任务、调高每日时长或推迟截止日期。',
      reasonWindow: '截止日超出排期窗口',
      reasonCapacity: '截止前容量不足',
      reasonDeadline: '截止前排不完',
      boardEmpty: '还没有项目。',
      daysLeft: '剩 {n} 天',
      overdue: '逾期 {n} 天',
      stageDone: '已完成',
      weekSummary: '本周完成 {done} 小时 / 计划 {planned} 小时 · 完成 {stages} 个阶段',
      monthSummary: '本月完成 {done} 小时 / 计划 {planned} 小时 · 完成 {stages} 个阶段',
      weekReasons: '本周未完成原因：{text}',
      noReviews: '还没有复盘记录。每晚 {time} 会自动弹出复盘窗口。',
      reviewNow: '现在复盘',
      weekReview: '本周回顾',
      monthReview: '本月回顾',
      dailyReview: '{date} 复盘',
      doneCount: '完成 {done}/{total}',
      reflectionLabel: '反思：{text}',
      tomorrowCount: '次日已确认 {n} 项',
      periodWeek: '周回顾',
      periodMonth: '月回顾',
      periodRangeLabel: '{from} — {to}',
      periodReflection: '时间利用反思',
      periodPlanWeek: '下周安排',
      periodPlanMonth: '下月方向',
      morningTitle: '今日清单',
      morningSub: '{date} · 共 {n} 项',
      morningEmpty: '今天没有排期任务。',
      gotIt: '知道了',
      reviewTitle: '今晚复盘',
      reviewSub: '{date} · 先逐项核实今天，再确认明天',
      verifyStep: '第 1 步 / 共 2 步 · 核实今天',
      tomorrowStep: '第 2 步 / 共 2 步 · 确认明天',
      noTasksToday: '今天没有排期任务，可直接确认明天安排。',
      reasonPlaceholder: '未完成原因…',
      notePlaceholder: '补充说明（可选）',
      reasonRequired: '请为未完成的「{title}」选择原因',
      tomorrowTitle: '确认明天任务',
      tomorrowHint: '取消勾选只是不写进明天的确认清单；任务仍会按截止日期自动排期。',
      reflectionPlaceholder: '今天时间花在哪？哪里被卡住了？',
      next: '下一步',
      back: '上一步',
      submit: '核实无误，保存',
      submitting: '保存中…',
      later: '稍后再说',
      close: '关闭',
      periodWeekTitle: '本周回顾',
      periodMonthTitle: '本月回顾',
      periodSub: '{from} — {to} · 自动汇总，补充反思后保存',
      periodReflectionPlaceholder: '这段时间时间利用得怎么样？',
      periodPlanPlaceholder: '下周 / 下月的调整方向（会写进复盘记录）',
      periodSave: '保存回顾',
      statsDone: '完成 {n} 小时',
      statsPlanned: '计划 {n} 小时',
      statsStages: '完成 {n} 个阶段',
      noReasons: '没有未完成原因记录',
      settingsTitle: '排期设置',
      reviewTime: '晚间复盘时间',
      morningTime: '次晨提醒时间',
      weekly: '每周可用小时',
      maxHigh: '每天高优先级上限',
      saveSettings: '保存设置',
      saved: '已保存',
      dow0: '周日',
      dow1: '周一',
      dow2: '周二',
      dow3: '周三',
      dow4: '周四',
      dow5: '周五',
      dow6: '周六',
      typePaper: '论文类',
      typeExam: '英语备考',
      typeReport: '汇报类',
      typeAdmin: '事务类',
      typeOther: '其他',
    }

    const en = {
      panel: 'Task planner',
      title: 'Smart task planner',
      subtitle: 'Review at {review} · next-day list at {morning} · about {weekly} h a week',
      settings: 'Settings',
      loading: 'Loading task data…',
      loadError: 'Could not load data: {msg}',
      retry: 'Retry',
      tabTasks: 'Tasks',
      tabPlan: 'Daily plan',
      tabCapacity: 'Capacity board',
      tabBoard: 'Project board',
      capacityTitle: 'Capacity board',
      capacitySub: 'One row per day, including empty days, for checking load, limit, and remaining hours.',
      capacityToday: 'Today {date}: {used}/{cap}h scheduled, {left}h left',
      capacityWeek: 'This week: {used}/{cap}h scheduled, {left}h left',
      capacityNext: 'Next {days} days: {used}/{cap}h scheduled, {left}h left',
      colDate: 'Date',
      colWeekday: 'Day',
      colLoad: 'Scheduled / limit',
      colLeft: 'Left',
      colContent: 'Content',
      noTasks: '—',
      overBy: 'Over {n}h',
      level: 'Level',
      totalHours: 'Total hours',
      totalHoursPlaceholder: 'e.g. 10',
      totalHoursRequired: 'Enter the total hours for this project',
      manualNotice: 'Manual edits fix the current date; automatic scheduling will not move it back. Clear the fixed date to return to auto.',
      remainingText: '{n}h left',
      buffer: 'Buffer',
      bufferNone: 'Buffer: none',
      bufferDay: 'Buffer: 1 day',
      bufferChoose: 'Buffer: choose',
      bufferRequired: 'Choose whether to reserve a buffer',
      deadlineLeft: 'By {date}, {left}h is still available ({cap}h total, {used}h scheduled)',
      capacityMonth: 'Next 30 days',
      range7: 'Next 7 days',
      range30: 'Next 30 days',
      rangeAll: 'All',
      bufferTag: 'Buffer',
      noBuffer: 'No buffer reserved',
      bufferAt: 'Buffer day {date}',
      reviewMove: 'Plan for unfinished',
      movePlaceholder: 'Choose a plan…',
      moveBuffer: 'Move to buffer day',
      moveGap: 'Use the next free slot',
      moveKeep: 'Leave it for now',
      fishHint: 'Click for today’s tasks; double-click for the fixed chat',
      fishToday: 'Today’s tasks',
      fishEmpty: 'No tasks scheduled today.',
      fishDoubleHint: 'Double-click the fish to open the Smart Task Planner chat',
      greetingTitle: 'Hi, I am your Smart Task Planner',
      greetingBody: 'You do not need to hold every deadline in your head. Tell me a project and I will break it into stages, schedule it, and check in with you in the evening.',
      greetingFormat: 'Type: project name + due date + special requirements (level, total hours, buffer)',
      greetingExample: 'e.g. Course paper, due Dec 20, high level, 30 hours total, 1 buffer day',
      greetingOpen: 'Open planner',
      greetingDismiss: 'Got it',
      welcomeTitle: 'Hi, I am your task planning assistant',
      welcomeHelloMorning: 'Good morning',
      welcomeHelloAfternoon: 'Good afternoon',
      welcomeHelloEvening: 'Good evening',
      welcomeBody: 'I will break your projects into stages, schedule them day by day, and check in with you in the evening. You do not need to figure everything out at once — just put the next small thing in.',
      welcomeFormat: 'Enter a plan: project name + due date + special requirements (level, total hours, buffer)',
      welcomeExample: 'e.g. Course paper, due Dec 20, paper type, high level, 30 hours total, 1 buffer day',
      welcomeStart: 'Start a plan',
      welcomeLater: 'Look around first',
      welcomeHint: 'You will see me the first time after installation; afterwards I stay in the corner.',
      floatTitle: 'Smart task planner',
      floatPrompt: 'Enter a plan: name + due date + special requirements',
      floatOpen: 'Open planner',
      floatCollapse: 'Collapse',
      floatExpand: 'Planner',
      floatToday: '{left}h left today',
      floatNoPlan: 'Nothing scheduled today; some blank space is good too.',
      floatReviewDone: 'Tonight’s review is done. Take a rest.',
      floatReviewSoon: 'I will check in at {time} tonight.',
      floatReviewNow: 'It is review time. Open the planner and we will go through it together.',
      encourage1: 'Do the most important thing first; let the plan hold the rest.',
      encourage2: 'You are already moving. It does not have to be perfect.',
      encourage3: 'A plan is not for blaming yourself; it is for leaving room.',
      encourage4: 'Moving forward a little today is already enough.',

      tabReviews: 'Review log',
      newProject: 'New project',
      namePlaceholder: 'Project name, e.g. comparative education paper',
      type: 'Task type',
      due: 'Due date',
      importance: 'Importance',
      imp3: 'High (3)',
      imp2: 'Medium (2)',
      imp1: 'Low (1)',
      customStages: 'Custom stages (optional, comma or newline separated; blank uses the type template)',
      create: 'Create and schedule',
      creating: 'Creating…',
      created: 'Created “{name}” with {hours} h across {n} stages',
      nameRequired: 'Enter a project name',
      noProjects: 'No projects yet. Enter a name, type, and due date to split it automatically.',
      projectMeta: '{type} · due {due} · level {imp} · total {hours}h · {done}/{total} stages',
      deleteProject: 'Delete project',
      confirmDeleteProject: 'Delete this project?',
      edit: 'Edit',
      adjust: 'Reschedule',
      delete: 'Delete',
      confirmDelete: 'Confirm delete?',
      save: 'Save',
      cancel: 'Cancel',
      clearPin: 'Clear fixed date',
      hoursText: 'about {n} h',
      high: 'High',
      pinned: 'Fixed',
      part: 'Part {n}/{m}',
      progressText: '{done}/{total} h done',
      noTasksDay: 'No tasks on this day. New projects are scheduled automatically.',
      capacity: '{used} / {cap} h',
      highCount: 'High priority {n}/{max}',
      overCapacity: 'This day exceeds its capacity (usually from a fixed date). Move a task or raise the daily hours.',
      prevDay: '‹ Previous',
      nextDay: 'Next ›',
      backToday: 'Today',
      planRange: 'Plan range {from} — {to}',
      unscheduled: 'Not scheduled',
      unscheduledHint: 'Not enough capacity before the deadline. Reduce scope, raise daily hours, or move the due date.',
      reasonWindow: 'Due date is beyond the planning window',
      reasonCapacity: 'Not enough capacity before the due date',
      reasonDeadline: 'Cannot finish before the due date',
      boardEmpty: 'No projects yet.',
      daysLeft: '{n} days left',
      overdue: '{n} days overdue',
      stageDone: 'Done',
      weekSummary: 'This week: {done} h done / {planned} h planned · {stages} stages completed',
      monthSummary: 'This month: {done} h done / {planned} h planned · {stages} stages completed',
      weekReasons: 'Reasons this week: {text}',
      noReviews: 'No reviews yet. The review window opens at {time} every evening.',
      reviewNow: 'Review now',
      weekReview: 'Week review',
      monthReview: 'Month review',
      dailyReview: 'Review for {date}',
      doneCount: '{done}/{total} done',
      reflectionLabel: 'Reflection: {text}',
      tomorrowCount: '{n} tasks confirmed for tomorrow',
      periodWeek: 'Week review',
      periodMonth: 'Month review',
      periodRangeLabel: '{from} — {to}',
      periodReflection: 'Time-use reflection',
      periodPlanWeek: 'Next week',
      periodPlanMonth: 'Next month',
      morningTitle: 'Today’s list',
      morningSub: '{date} · {n} tasks',
      morningEmpty: 'No tasks scheduled today.',
      gotIt: 'Got it',
      reviewTitle: 'Evening review',
      reviewSub: '{date} · check today first, then confirm tomorrow',
      verifyStep: 'Step 1 of 2 · check today',
      tomorrowStep: 'Step 2 of 2 · confirm tomorrow',
      noTasksToday: 'No tasks today. You can confirm tomorrow directly.',
      reasonPlaceholder: 'Reason it slipped…',
      notePlaceholder: 'Note (optional)',
      reasonRequired: 'Choose a reason for “{title}”',
      tomorrowTitle: 'Confirm tomorrow',
      tomorrowHint: 'Unchecking only omits a task from the confirmed list; scheduling still follows due dates.',
      reflectionPlaceholder: 'Where did today go? What got stuck?',
      next: 'Next',
      back: 'Back',
      submit: 'Save review',
      submitting: 'Saving…',
      later: 'Later',
      close: 'Close',
      periodWeekTitle: 'Week review',
      periodMonthTitle: 'Month review',
      periodSub: '{from} — {to} · summarized automatically; add your reflection',
      periodReflectionPlaceholder: 'How did you use your time?',
      periodPlanPlaceholder: 'What to adjust next week / month (saved with the review)',
      periodSave: 'Save review',
      statsDone: '{n} h done',
      statsPlanned: '{n} h planned',
      statsStages: '{n} stages done',
      noReasons: 'No slip reasons recorded',
      settingsTitle: 'Scheduling settings',
      reviewTime: 'Evening review time',
      morningTime: 'Morning reminder time',
      weekly: 'Hours available per week',
      maxHigh: 'High-priority tasks per day',
      saveSettings: 'Save settings',
      saved: 'Saved',
      dow0: 'Sun',
      dow1: 'Mon',
      dow2: 'Tue',
      dow3: 'Wed',
      dow4: 'Thu',
      dow5: 'Fri',
      dow6: 'Sat',
      typePaper: 'Paper',
      typeExam: 'English exam',
      typeReport: 'Presentation',
      typeAdmin: 'Errand',
      typeOther: 'Other',
    }

    const CSS = `
.sp-root{height:100%;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;padding:calc(var(--dsh-frame-top-clearance,0px) + 16px) 28px 48px;box-sizing:border-box}
.sp-inner{max-width:1120px;margin:0 auto}
.sp-head{display:flex;align-items:flex-start;gap:12px;margin-bottom:16px}
.sp-title{font-size:20px;font-weight:600}
.sp-sub{color:var(--dsw-alias-label-tertiary);font-size:12px;margin-top:2px}
.sp-tabs{display:flex;gap:2px;border-bottom:1px solid var(--dsw-alias-border-l2);margin-bottom:16px;flex-wrap:wrap}
.sp-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:8px 12px;border-radius:8px 8px 0 0;cursor:pointer;font-size:13px}
.sp-tab:hover{background:var(--dsw-alias-interactive-bg-hover)}
.sp-tab[data-on='1']{color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:inset 0 -2px 0 var(--dsw-alias-brand-primary)}
.sp-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;padding:14px;margin-bottom:12px}
.sp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sp-grow{flex:1;min-width:0}
.sp-muted{color:var(--dsw-alias-label-tertiary);font-size:12px}
.sp-input,.sp-select{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 8px;font-size:13px;min-width:0;box-sizing:border-box}
.sp-input:focus,.sp-select:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-1px}
.sp-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer;white-space:nowrap}
.sp-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.sp-btn:disabled{opacity:.55;cursor:default}
.sp-btn[data-kind='primary']{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
.sp-btn[data-kind='primary']:hover{background:var(--dsw-alias-button-primary-hover)}
.sp-btn[data-kind='danger']{color:var(--dsw-alias-state-error-primary)}
.sp-btn[data-kind='ghost']{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}
.sp-btn[data-kind='ghost']:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.sp-chip{display:inline-flex;align-items:center;gap:4px;border-radius:999px;padding:1px 8px;font-size:11px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sp-chip[data-tone='high']{background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-on-color)}
.sp-chip[data-tone='done']{background:var(--dsw-alias-state-success-tertiary);color:var(--dsw-alias-state-success-primary)}
.sp-chip[data-tone='danger']{background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.sp-item{display:flex;gap:10px;align-items:flex-start;padding:8px 2px;border-top:1px solid var(--dsw-alias-border-l1)}
.sp-item:first-child{border-top:0}
.sp-check{width:16px;height:16px;margin-top:2px;accent-color:var(--dsw-alias-brand-primary);flex:none}
.sp-bar{height:6px;border-radius:999px;background:var(--dsw-alias-bg-skeleton);overflow:hidden}
.sp-bar>i{display:block;height:100%;background:var(--dsw-alias-state-success-primary)}
.sp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
.sp-empty{color:var(--dsw-alias-label-tertiary);text-align:center;padding:28px 8px}
.sp-err{color:var(--dsw-alias-state-error-primary);font-size:12px}
.sp-mask{position:fixed;inset:0;background:rgba(0,0,0,.46);display:flex;align-items:center;justify-content:center;z-index:1200;padding:24px;pointer-events:auto}
.sp-modal{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:16px;width:min(660px,100%);max-height:86vh;overflow:auto;padding:20px;box-shadow:0 24px 64px rgba(0,0,0,.3);box-sizing:border-box}
.sp-modal:focus{outline:none}
.sp-modal-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:10px}
.sp-modal h3{margin:0;font-size:16px}
.sp-x{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:18px;cursor:pointer;line-height:1;padding:2px 4px;border-radius:6px}
.sp-x:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.sp-field{display:flex;flex-direction:column;gap:4px;margin-bottom:8px}
.sp-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.sp-cap-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-top:12px}
.sp-cap-box{background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:10px}
.sp-cap-label{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.sp-cap-value{font-size:18px;font-weight:600;margin:2px 0;font-family:'SFMono-Regular',Menlo,monospace}
.sp-cap-wrap{max-height:62vh;overflow:auto;border-radius:10px}
.sp-cap-table{width:100%;border-collapse:separate;border-spacing:0;font-size:12.5px}
.sp-cap-table th{position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-layer-2);text-align:left;font-weight:500;color:var(--dsw-alias-label-tertiary);font-size:11px;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l2);white-space:nowrap}
.sp-cap-table td{padding:7px 10px;border-bottom:1px solid var(--dsw-alias-border-l1);vertical-align:top}
.sp-cap-table tr[data-over='1'] td{background:var(--dsw-alias-interactive-bg-hover-danger)}
.sp-cap-date{font-family:'SFMono-Regular',Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.sp-cap-load,.sp-cap-left{font-family:'SFMono-Regular',Menlo,monospace;font-size:11.5px;white-space:nowrap}
.sp-cap-left[data-tone='ok']{color:var(--dsw-alias-state-success-primary)}
.sp-cap-left[data-tone='full']{color:var(--dsw-alias-state-warn-label)}
.sp-cap-left[data-tone='danger']{color:var(--dsw-alias-state-error-primary);font-weight:600}
.sp-cap-content{color:var(--dsw-alias-label-secondary);line-height:1.5}
.sp-cap-buffer{display:inline-block;margin-left:6px;padding:0 5px;border-radius:99px;font-size:10px;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-on-color);vertical-align:1px}
.sp-stage{display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.sp-stage:first-child{border-top:0}
.sp-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-border-l4);flex:none}
.sp-dot[data-done='1']{background:var(--dsw-alias-state-success-primary)}
.sp-welcome-body{font-size:14px;line-height:1.75;color:var(--dsw-alias-label-secondary)}
.sp-welcome-format{margin-top:12px;border-left:3px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2);border-radius:0 10px 10px 0;padding:10px 12px}
.sp-welcome-label{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sp-welcome-example{margin-top:5px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.sp-float{position:fixed;right:18px;bottom:92px;z-index:900;pointer-events:auto;width:300px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:14px;box-shadow:0 14px 36px rgba(0,0,0,.2);overflow:hidden;font-size:12px}
.sp-float[data-open='0']{width:auto}
.sp-float-head{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;color:var(--dsw-alias-label-primary);padding:8px 10px;cursor:pointer;font-size:12px;text-align:left}
.sp-float-dot{width:22px;height:22px;border-radius:7px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);display:grid;place-items:center;font-size:10px;font-weight:600;flex:none}
.sp-float-title{font-weight:600;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sp-float-chevron{color:var(--dsw-alias-label-tertiary);font-size:14px}
.sp-float-body{padding:0 12px 12px;border-top:1px solid var(--dsw-alias-border-l1)}
.sp-float-hello{margin-top:10px;line-height:1.6;color:var(--dsw-alias-label-primary)}
.sp-float-prompt{margin-top:8px;padding:7px 8px;background:var(--dsw-alias-bg-layer-2);border-radius:8px;color:var(--dsw-alias-label-secondary);font-size:11.5px;line-height:1.5}
.sp-fish-btn{display:grid;place-items:center;width:28px;height:28px;padding:0;margin-right:4px;border:0;border-radius:8px;background:transparent;cursor:pointer;color:inherit;flex:none}
.sp-fish-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.sp-fish-mask{position:fixed;left:0;right:0;bottom:0;top:calc(var(--dsh-frame-top-clearance,48px) + 48px);z-index:940;background:transparent;pointer-events:auto}
.sp-fish-pop{position:fixed;z-index:950;max-width:calc(100vw - 16px);max-height:min(340px,70vh);overflow:auto;pointer-events:auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.22);padding:10px;box-sizing:border-box;font-size:12.5px;color:var(--dsw-alias-label-primary)}
.sp-fish-pop-head{display:flex;align-items:flex-start;gap:8px;padding-bottom:6px;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:4px}
.sp-fish-item{display:flex;align-items:center;gap:8px;padding:6px 2px;border-top:1px solid var(--dsw-alias-border-l1);cursor:pointer}
.sp-fish-item:first-of-type{border-top:0}
.sp-fish-empty{padding:12px 4px;color:var(--dsw-alias-label-tertiary);text-align:center}
.sp-fish-foot{margin-top:6px;padding-top:6px;border-top:1px dashed var(--dsw-alias-border-l1);font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
.sp-greeting{margin:0 0 8px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.65}
.sp-greeting-title{font-weight:600;font-size:13.5px}
.sp-greeting-body{margin-top:3px;color:var(--dsw-alias-label-secondary)}
.sp-greeting-format{margin-top:8px;padding:7px 9px;border-left:3px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-1);border-radius:0 8px 8px 0;color:var(--dsw-alias-label-secondary)}
.sp-greeting-example{margin-top:5px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.sp-greeting-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:9px}
.sp-banner{position:fixed;top:calc(var(--dsh-frame-top-clearance,48px) + 12px);right:18px;width:min(380px,calc(100vw - 36px));z-index:1100;pointer-events:auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-left:3px solid var(--dsw-alias-brand-primary);border-radius:14px;padding:12px;box-shadow:0 16px 40px rgba(0,0,0,.24);box-sizing:border-box}
.sp-reflect{white-space:pre-wrap}
@media (max-width:700px){.sp-cap-summary{grid-template-columns:1fr}.sp-cap-wrap{max-height:none}}
`

    const fallbackT = (key, params) => {
      let text = zh[key] ?? key
      if (params) text = text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
      return text
    }
    const LocaleContext = React.createContext(fallbackT)
    const useT = () => React.useContext(LocaleContext)

    const pad2 = (n) => String(n).padStart(2, '0')
    const keyOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
    const parseKey = (key) => {
      const [y, m, d] = String(key).split('-').map(Number)
      return new Date(y, (m || 1) - 1, d || 1)
    }
    const addKey = (key, n) => {
      const d = parseKey(key)
      d.setDate(d.getDate() + n)
      return keyOf(d)
    }
    const nowKey = () => keyOf(new Date())
    const hhmm = () => `${pad2(new Date().getHours())}:${pad2(new Date().getMinutes())}`
    const dowKey = (key) => `dow${parseKey(key).getDay()}`
    const periodKeys = (now) => {
      const offset = (now.getDay() + 6) % 7
      const monday = new Date(now)
      monday.setDate(now.getDate() - offset)
      const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`
      return { week: `W:${keyOf(monday)}`, month: `M:${month}`, monday: keyOf(monday) }
    }
    const isLastDayOfMonth = (now) => new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() === now.getDate()
    const round1 = (n) => Math.round(n * 100) / 100

    function createStore() {
      let view = { snap: null, err: '', loading: true, requested: null, fixedSessionId: readFlag('smart-planner-fixed-session', ''), fishOpen: false, fishAnchor: null }
      const subs = new Set()
      let inflight = null
      const emit = () => { for (const fn of subs) fn() }
      const patch = (next) => { view = { ...view, ...next }; emit() }
      const read = async (path, body) => {
        if (location.protocol === 'file:') throw new Error('请通过 Harness 的 Web 页面打开本插件。')
        const res = await fetch(API + path, body === undefined ? { cache: 'no-store' } : {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        return data
      }
      return {
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn) },
        get() { return view },
        hasSubscribers() { return subs.size > 0 },
        async refresh() {
          if (inflight) return inflight
          inflight = (async () => {
            try {
              const snap = await read('/state')
              patch({ snap, err: '', loading: false })
            } catch (error) {
              patch({ err: error.message, loading: false })
            } finally {
              inflight = null
            }
          })()
          return inflight
        },
        async act(body) {
          const data = await read('/action', body)
          if (data.snapshot) patch({ snap: data.snapshot, err: '' })
          return data
        },
        request(kind) { patch({ requested: kind }) },
        clearRequest() { if (view.requested) patch({ requested: null }) },
        setFixed(id) { patch({ fixedSessionId: id || '' }); if (id) writeFlag('smart-planner-fixed-session', id) },
        setFish(open, anchor) { patch({ fishOpen: Boolean(open), fishAnchor: open ? anchor : null }) },
      }
    }

    function useView(store) {
      return useSyncExternalStore(store.subscribe, store.get, store.get)
    }

    function Btn(props) {
      const { kind, ...rest } = props
      return e('button', { ...rest, className: 'sp-btn', 'data-kind': kind || 'default' }, props.children)
    }

    function Bar({ value }) {
      return e('div', { className: 'sp-bar' }, e('i', { style: { width: `${Math.max(0, Math.min(100, value))}%` } }))
    }

    function typeLabel(t, snap, kind) {
      const key = `type${kind ? kind[0].toUpperCase() + kind.slice(1) : 'Other'}`
      return t(key, {}) === key ? (snap.types[kind]?.label || kind) : t(key)
    }

    function Modal({ title, subtitle, onClose, children, width }) {
      const t = useT()
      const ref = useRef(null)
      const closeRef = useRef(onClose)
      closeRef.current = onClose
      useEffect(() => {
        const el = ref.current
        if (el) el.focus()
        const onKey = (ev) => {
          if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeRef.current() }
          if (ev.key === 'Tab' && el) {
            const nodes = [...el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
              .filter((n) => !n.disabled && n.offsetParent !== null)
            if (!nodes.length) return
            const first = nodes[0]
            const last = nodes[nodes.length - 1]
            if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus() }
            else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus() }
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [])
      return e('div', { className: 'sp-mask', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) onClose() } },
        e('div', {
          className: 'sp-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title,
          tabIndex: -1, ref, style: width ? { width } : null,
        },
        e('div', { className: 'sp-modal-head' },
          e('div', { className: 'sp-grow' },
            e('h3', null, title),
            subtitle ? e('div', { className: 'sp-muted', style: { marginTop: 2 } }, subtitle) : null,
          ),
          e('button', { className: 'sp-x', onClick: onClose, 'aria-label': t('close') }, '✕'),
        ),
        children),
      )
    }

    function TaskLine({ task, t, onToggle, onEdit, onPin, onDelete, showProject }) {
      const [mode, setMode] = useState('')
      const [title, setTitle] = useState(task.title)
      const [hours, setHours] = useState(task.hours)
      const [date, setDate] = useState(task.pinned || '')
      const [confirming, setConfirming] = useState(false)
      const percent = task.totalHours ? Math.round((task.doneHours / task.totalHours) * 100) : 0

      return e('div', { className: 'sp-item' },
        e('input', {
          className: 'sp-check', type: 'checkbox', checked: Boolean(task.done),
          title: task.done ? t('save') : t('stageDone'),
          onChange: () => onToggle(!task.done),
        }),
        e('div', { className: 'sp-grow' },
          mode === 'edit'
            ? e('div', { className: 'sp-row' },
              e('input', { className: 'sp-input sp-grow', value: title, onChange: (ev) => setTitle(ev.target.value) }),
              e('input', {
                className: 'sp-input', style: { width: 70 }, type: 'number', min: '0.25', step: '0.25',
                value: hours, onChange: (ev) => setHours(Number(ev.target.value)),
              }),
              e(Btn, { kind: 'primary', onClick: async () => { await onEdit({ title, hours }); setMode('') } }, t('save')),
              e(Btn, { kind: 'ghost', onClick: () => { setTitle(task.title); setHours(task.hours); setMode('') } }, t('cancel')),
            )
            : e('div', null,
              e('div', { className: 'sp-row' },
                e('span', { style: task.done ? { textDecoration: 'line-through', color: 'var(--dsw-alias-label-tertiary)' } : null }, task.title),
                task.high ? e('span', { className: 'sp-chip', 'data-tone': 'high' }, t('high')) : null,
                task.partTotal > 1 ? e('span', { className: 'sp-chip' }, t('part', { n: task.part, m: task.partTotal })) : null,
                task.pinned ? e('span', { className: 'sp-chip' }, t('pinned')) : null,
                e('span', { className: 'sp-muted' }, t('hoursText', { n: task.hours })),
                task.totalHours > task.hours ? e('span', { className: 'sp-muted' }, `· ${t('progressText', { done: round1(task.doneHours || 0), total: round1(task.totalHours) })} (${percent}%)`) : null,
                showProject && task.project ? e('span', { className: 'sp-muted' }, `· ${task.project}`) : null,
              ),
            ),
          mode === 'time'
            ? e('div', { className: 'sp-row', style: { marginTop: 6 } },
              e('input', {
                className: 'sp-input', type: 'date', value: date,
                onChange: (ev) => setDate(ev.target.value),
              }),
              e(Btn, { onClick: async () => { await onPin(date); setMode('') } }, t('save')),
              e(Btn, { kind: 'ghost', onClick: async () => { setDate(''); await onPin('') ; setMode('') } }, t('clearPin')),
              e(Btn, { kind: 'ghost', onClick: () => { setDate(task.pinned || ''); setMode('') } }, t('cancel')),
            )
            : null,
          mode === '' ? e('div', { className: 'sp-row', style: { marginTop: 4 } },
            e(Btn, { kind: 'ghost', onClick: () => { setTitle(task.title); setHours(task.hours); setMode('edit') } }, t('edit')),
            e(Btn, { kind: 'ghost', onClick: () => { setDate(task.pinned || ''); setMode('time') } }, t('adjust')),
            confirming
              ? e(React.Fragment, null,
                e(Btn, { kind: 'danger', onClick: async () => { await onDelete(); setConfirming(false) } }, t('confirmDelete')),
                e(Btn, { kind: 'ghost', onClick: () => setConfirming(false) }, t('cancel')),
              )
              : e(Btn, { kind: 'ghost', onClick: () => setConfirming(true) }, t('delete')),
          ) : null,
        ),
      )
    }

    function TasksView({ store, snap }) {
      const t = useT()
      const [name, setName] = useState('')
      const [kind, setKind] = useState('paper')
      const [due, setDue] = useState(addKey(snap.today, 14))
      const [importance, setImportance] = useState(2)
      const [totalHours, setTotalHours] = useState('')
      const [buffer, setBuffer] = useState('')
      const [custom, setCustom] = useState('')
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')

      const create = async () => {
        if (!name.trim()) { setMessage(t('nameRequired')); return }
        if (!(Number(totalHours) > 0)) { setMessage(t('totalHoursRequired')); return }
        if (!buffer) { setMessage(t('bufferRequired')); return }
        setBusy(true)
        try {
          const stages = custom.trim()
            ? custom.split(/[\n,，;；]/).map((s) => s.trim()).filter(Boolean).map((s) => ({ title: s, hours: 2 }))
            : undefined
          const data = await store.act({ type: 'create', name, kind, due, importance, totalHours: Number(totalHours), buffer, stages })
          setMessage(`${t('created', { name: data.project.name, hours: round1(data.project.totalHours), n: data.project.stages.length })}${data.snapshot?.capacitySummary ? '；' + data.snapshot.capacitySummary : ''}`)
          setName('')
          setCustom('')
        } catch (error) {
          setMessage(error.message)
        } finally {
          setBusy(false)
        }
      }

      const deadlineRows = (snap.capacity || []).filter((row) => row.date <= due)
      const deadlineCapacity = deadlineRows.reduce((a, row) => a + row.capacity, 0)
      const deadlineUsed = deadlineRows.reduce((a, row) => a + row.used, 0)
      const deadlineLeft = Math.max(0, deadlineCapacity - deadlineUsed)

      return e('div', null,
        e('div', { className: 'sp-card' },
          e('div', { style: { fontWeight: 600, marginBottom: 8 } }, t('newProject')),
          e('div', { className: 'sp-muted', style: { marginBottom: 8 } }, t('deadlineLeft', {
            date: due, left: round1(deadlineLeft), cap: round1(deadlineCapacity), used: round1(deadlineUsed),
          })),
          e('div', { className: 'sp-row' },
            e('input', {
              className: 'sp-input sp-grow', placeholder: t('namePlaceholder'), value: name,
              onChange: (ev) => setName(ev.target.value),
            }),
            e('select', { className: 'sp-select', value: kind, onChange: (ev) => setKind(ev.target.value), 'aria-label': t('type') },
              ['paper', 'exam', 'report', 'admin', 'other'].map((k) => e('option', { key: k, value: k }, typeLabel(t, snap, k)))),
            e('input', {
              className: 'sp-input', type: 'date', value: due, 'aria-label': t('due'),
              onChange: (ev) => setDue(ev.target.value),
            }),
            e('select', { className: 'sp-select', value: importance, onChange: (ev) => setImportance(Number(ev.target.value)), 'aria-label': t('level') },
              e('option', { value: 3 }, t('imp3')), e('option', { value: 2 }, t('imp2')), e('option', { value: 1 }, t('imp1'))),
            e('input', {
              className: 'sp-input', type: 'number', min: '0.5', step: '0.5', style: { width: 118 },
              placeholder: t('totalHoursPlaceholder'), value: totalHours,
              'aria-label': t('totalHours'), onChange: (ev) => setTotalHours(ev.target.value),
            }),
            e('select', { className: 'sp-select', value: buffer, onChange: (ev) => setBuffer(ev.target.value), 'aria-label': t('buffer') },
              e('option', { value: '' }, t('bufferChoose')), e('option', { value: 'none' }, t('bufferNone')), e('option', { value: 'day' }, t('bufferDay'))),
            e(Btn, { kind: 'primary', disabled: busy, onClick: create }, busy ? t('creating') : t('create')),
          ),
          e('div', { className: 'sp-muted', style: { marginTop: 6 } }, t('manualNotice')),
          e('input', {
            className: 'sp-input', style: { width: '100%', marginTop: 8 },
            placeholder: t('customStages'), value: custom, onChange: (ev) => setCustom(ev.target.value),
          }),
          message ? e('div', { className: 'sp-muted', style: { marginTop: 6 } }, message) : null,
        ),
        snap.state.projects.length === 0
          ? e('div', { className: 'sp-card sp-empty' }, t('noProjects'))
          : snap.state.projects.map((p) => {
            const done = p.stages.filter((s) => s.doneHours >= s.hours - 0.001).length
            const totalHours = p.stages.reduce((a, s) => a + s.hours, 0)
            const doneHours = p.stages.reduce((a, s) => a + Math.min(s.doneHours, s.hours), 0)
            return e('div', { key: p.id, className: 'sp-card' },
              e('div', { className: 'sp-row' },
                e('div', { className: 'sp-grow' },
                  e('div', { style: { fontWeight: 600 } }, p.name),
                  e('div', { className: 'sp-muted' }, t('projectMeta', {
                    type: typeLabel(t, snap, p.type), due: p.due, imp: t(`imp${p.importance}`),
                    hours: round1(p.totalHours || p.stages.reduce((a, st) => a + st.hours, 0)), done, total: p.stages.length,
                  })),
                  p.buffer === 'day' && p.bufferDate
                    ? e('div', { className: 'sp-muted' }, t('bufferAt', { date: p.bufferDate }))
                    : null,
                  e('div', { className: 'sp-bar', style: { marginTop: 8 } },
                    e('i', { style: { width: `${totalHours ? Math.round((doneHours / totalHours) * 100) : 0}%` } })),
                ),
                e(Btn, {
                  kind: 'danger',
                  onClick: async () => {
                    if (window.confirm(t('confirmDeleteProject'))) await store.act({ type: 'deleteProject', projectId: p.id })
                  },
                }, t('deleteProject')),
              ),
              e('div', { style: { marginTop: 8 } }, p.stages.map((s) => e(TaskLine, {
                key: s.id, t,
                task: {
                  taskId: s.id, title: s.title, hours: s.hours, high: false, pinned: s.pinned,
                  part: 1, partTotal: 1, project: '', done: s.doneHours >= s.hours - 0.001,
                  doneHours: s.doneHours, totalHours: s.hours,
                },
                showProject: false,
                onToggle: (done) => store.act({ type: 'setStatus', taskId: s.id, status: done ? 'done' : 'todo' }),
                onEdit: (patch) => store.act({ type: 'updateStage', taskId: s.id, ...patch, manual: true }),
                onPin: (date) => store.act({ type: 'pin', taskId: s.id, date }),
                onDelete: () => store.act({ type: 'deleteStage', taskId: s.id }),
              }))),
            )
          }),
      )
    }

    function PlanView({ store, snap }) {
      const t = useT()
      const [date, setDate] = useState(snap.today)
      const day = snap.plan.days.find((d) => d.date === date)
      const first = snap.plan.days[0]?.date || snap.today
      const last = snap.plan.days[snap.plan.days.length - 1]?.date || snap.today

      return e('div', null,
        e('div', { className: 'sp-card' },
          e('div', { className: 'sp-row' },
            e(Btn, { onClick: () => setDate(addKey(date, -1)) }, t('prevDay')),
            e('input', {
              className: 'sp-input', type: 'date', value: date, min: first, max: last,
              onChange: (ev) => setDate(ev.target.value),
            }),
            e(Btn, { onClick: () => setDate(addKey(date, 1)) }, t('nextDay')),
            e(Btn, { kind: 'ghost', onClick: () => setDate(snap.today) }, t('backToday')),
            e('div', { className: 'sp-grow' }),
            e('span', { className: 'sp-muted' }, `${date} · ${t(dowKey(date))}`),
          ),
          day ? e(React.Fragment, null,
            e('div', { className: 'sp-row', style: { marginTop: 10 } },
              e('div', { className: 'sp-grow' },
                e('div', { className: 'sp-bar' },
                  e('i', { style: { width: `${Math.min(100, (day.used / (day.capacity || 1)) * 100)}%` } })),
              ),
              e('span', { className: 'sp-muted' }, `${t('capacity', { used: round1(day.used), cap: round1(day.capacity) })} · ${t('remainingText', { n: round1(day.remaining == null ? Math.max(0, day.capacity - day.used) : day.remaining) })}`),
            ),
            e('div', { className: 'sp-row', style: { marginTop: 6 } },
              e('span', { className: 'sp-muted' }, t('highCount', { n: day.high, max: snap.state.settings.maxHighPerDay })),
              e('div', { className: 'sp-grow' }),
              e('span', { className: 'sp-muted' }, t('planRange', { from: snap.plan.from, to: snap.plan.to })),
            ),
            day.over ? e('div', { className: 'sp-muted', style: { marginTop: 6, color: 'var(--dsw-alias-state-warn-label)' } }, t('overCapacity')) : null,
          ) : null,
        ),
        e('div', { className: 'sp-card' },
          e('div', { style: { fontWeight: 600, marginBottom: 6 } }, `${date} ${t(dowKey(date))}`),
          day && day.tasks.length
            ? day.tasks.map((task) => e(TaskLine, {
              key: `${task.taskId}-${task.date}`, t, task, showProject: true,
              onToggle: (done) => store.act({ type: 'completeChunk', taskId: task.taskId, date: task.date, done, hours: task.hours }),
              onEdit: (patch) => store.act({ type: 'updateStage', taskId: task.taskId, ...patch, manual: true }),
              onPin: (value) => store.act({ type: 'pin', taskId: task.taskId, date: value }),
              onDelete: () => store.act({ type: 'deleteStage', taskId: task.taskId }),
            }))
            : e('div', { className: 'sp-empty' }, t('noTasksDay')),
        ),
        snap.plan.unscheduled.length
          ? e('div', { className: 'sp-card' },
            e('div', { style: { fontWeight: 600, marginBottom: 4 } }, t('unscheduled')),
            e('div', { className: 'sp-muted', style: { marginBottom: 6 } }, t('unscheduledHint')),
            snap.plan.unscheduled.map((item, index) => e('div', { key: `${item.taskId}-${index}`, className: 'sp-muted' },
              `${item.title} · ${item.project} · ${round1(item.hours)}h · `,
              item.reason === 'window' ? t('reasonWindow') : item.reason === 'capacity' ? t('reasonCapacity') : t('reasonDeadline'))),
          ) : null,
      )
    }

    function CapacityView({ snap }) {
      const t = useT()
      const [range, setRange] = useState('all')
      const rows = snap.capacity || (snap.plan.days || []).map((d) => ({
        date: d.date, weekday: d.weekday, capacity: d.capacity, used: d.used,
        remaining: Math.max(0, d.capacity - d.used), over: d.over,
        overBy: Math.max(0, d.used - d.capacity), buffer: Boolean(d.buffer), bufferFor: d.bufferFor || [],
        tasks: (d.tasks || []).map((x) => ({ title: x.title, project: x.project, hours: x.hours })),
      }))
      const today = snap.today
      const now = parseKey(today)
      const weekStart = addKey(today, -((now.getDay() + 6) % 7))
      const weekEnd = addKey(weekStart, 6)
      const weekRows = rows.filter((r) => r.date >= weekStart && r.date <= weekEnd)
      const nextRows = rows.slice(0, 7)
      const monthRows = rows.slice(0, 30)
      const visibleRows = range === '7' ? nextRows : range === '30' ? monthRows : rows
      const agg = (list) => list.reduce((a, r) => ({ cap: a.cap + r.capacity, used: a.used + r.used }), { cap: 0, used: 0 })
      const left = (a) => Math.max(0, a.cap - a.used)
      const box = (label, data) => e('div', { className: 'sp-cap-box', key: label },
        e('div', { className: 'sp-cap-label' }, label),
        e('div', { className: 'sp-cap-value' }, `${round1(data.used)} / ${round1(data.cap)}h`),
        e('div', { className: 'sp-muted' }, t('remainingText', { n: round1(left(data)) })),
      )
      const todayData = agg(rows.filter((r) => r.date === today))
      const weekData = agg(weekRows)
      const monthData = agg(monthRows)
      const nextData = agg(nextRows)
      const buffers = snap.buffers || []
      const bufferLabel = buffers.length
        ? buffers.map((b) => `${b.date.slice(5)}（${(b.projects || []).join('、')}）`).join('、')
        : t('noBuffer')

      return e('div', null,
        e('div', { className: 'sp-card' },
          e('div', { className: 'sp-row' },
            e('div', { className: 'sp-grow' },
              e('div', { style: { fontWeight: 600 } }, t('capacityTitle')),
              e('div', { className: 'sp-muted' }, t('capacitySub')),
            ),
            e('span', { className: 'sp-muted' }, `${snap.plan.from} — ${snap.plan.to}`),
          ),
          e('div', { className: 'sp-cap-summary' },
            box(t('capacityToday', { date: today.slice(5) }), todayData),
            box(t('capacityWeek'), weekData),
            box(t('capacityMonth'), monthData),
            box(t('capacityNext', { days: nextRows.length }), nextData),
          ),
          e('div', { className: 'sp-row', style: { marginTop: 10 } },
            e('span', { className: 'sp-muted sp-grow' }, `${t('buffer')}：${bufferLabel}`),
            e('div', { className: 'sp-row' },
              e(Btn, { kind: range === '7' ? 'primary' : 'ghost', onClick: () => setRange('7') }, t('range7')),
              e(Btn, { kind: range === '30' ? 'primary' : 'ghost', onClick: () => setRange('30') }, t('range30')),
              e(Btn, { kind: range === 'all' ? 'primary' : 'ghost', onClick: () => setRange('all') }, t('rangeAll')),
            ),
          ),
        ),
        e('div', { className: 'sp-card', style: { padding: 0 } },
          e('div', { className: 'sp-cap-wrap' },
            e('table', { className: 'sp-cap-table' },
              e('thead', null, e('tr', null, ['colDate', 'colWeekday', 'colLoad', 'colLeft', 'colContent'].map((k) => e('th', { key: k }, t(k))))),
              e('tbody', null, visibleRows.map((row) => {
                const tasks = row.tasks || []
                const content = tasks.length ? tasks.map((task) => `${task.title} ${round1(task.hours)}h`).join(' + ') : t('noTasks')
                return e('tr', { key: row.date, 'data-over': row.over ? '1' : '0' },
                  e('td', { className: 'sp-cap-date', title: row.date },
                    row.date.slice(5),
                    row.buffer ? e('span', { className: 'sp-cap-buffer' }, t('bufferTag')) : null,
                  ),
                  e('td', null, t(`dow${row.weekday}`)),
                  e('td', { className: 'sp-cap-load' }, `${round1(row.used)} / ${round1(row.capacity)}`),
                  e('td', { className: 'sp-cap-left', 'data-tone': row.over ? 'danger' : (row.remaining <= 0.001 ? 'full' : 'ok') },
                    row.over ? t('overBy', { n: round1(row.overBy) }) : `${round1(row.remaining)}h`),
                  e('td', { className: 'sp-cap-content', title: tasks.map((x) => x.project).filter(Boolean).join(' · ') }, content),
                )
              })),
            ),
          ),
        ),
      )
    }

    function BoardView({ snap }) {
      const t = useT()
      if (!snap.board.length) return e('div', { className: 'sp-card sp-empty' }, t('boardEmpty'))
      return e('div', { className: 'sp-grid' }, snap.board.map((p) => e('div', { key: p.id, className: 'sp-card', style: { marginBottom: 0 } },
        e('div', { className: 'sp-row' },
          e('div', { className: 'sp-grow', style: { fontWeight: 600 } }, p.name),
          e('span', {
            className: 'sp-chip', 'data-tone': p.daysLeft < 3 ? 'danger' : undefined,
          }, p.daysLeft >= 0 ? t('daysLeft', { n: p.daysLeft }) : t('overdue', { n: -p.daysLeft })),
        ),
        e('div', { className: 'sp-muted', style: { margin: '4px 0 8px' } },
          `${p.typeLabel} · ${p.doneStages}/${p.totalStages} · ${p.rate}% · ${round1(p.doneHours)}/${round1(p.totalHours)}h`),
        e(Bar, { value: p.rate }),
        e('div', { style: { marginTop: 10 } }, p.stages.map((s) => e('div', { key: s.id, className: 'sp-stage' },
          e('span', { className: 'sp-dot', 'data-done': s.done ? '1' : '0' }),
          e('span', { className: 'sp-grow', style: s.done ? { color: 'var(--dsw-alias-label-tertiary)' } : null }, s.title),
          e('span', { className: 'sp-muted' }, s.done ? t('stageDone') : `${round1(s.doneHours)}/${round1(s.hours)}h`),
        ))),
      )))
    }

    function ReviewsView({ store, snap }) {
      const t = useT()
      const week = snap.summaries.week
      const month = snap.summaries.month
      const weekReasons = Object.entries(week.reasons).map(([k, v]) => `${k}×${v}`).join('、')
      const reviews = [...snap.state.reviews].reverse()
      const periods = [...snap.state.periods].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

      return e('div', null,
        e('div', { className: 'sp-card' },
          e('div', { className: 'sp-row' },
            e('div', { className: 'sp-grow' },
              e('div', { style: { fontWeight: 600 } }, t('weekReview')),
              e('div', { className: 'sp-muted', style: { marginTop: 4 } }, t('weekSummary', {
                done: round1(week.doneHours), planned: round1(week.plannedHours), stages: week.completedStages,
              })),
              e('div', { className: 'sp-muted' }, t('monthSummary', {
                done: round1(month.doneHours), planned: round1(month.plannedHours), stages: month.completedStages,
              })),
              weekReasons ? e('div', { className: 'sp-muted' }, t('weekReasons', { text: weekReasons })) : null,
            ),
            e(Btn, { kind: 'primary', onClick: () => store.request('daily') }, t('reviewNow')),
            e(Btn, { onClick: () => store.request('week') }, t('weekReview')),
            e(Btn, { onClick: () => store.request('month') }, t('monthReview')),
          ),
        ),
        periods.length ? e('div', null, periods.map((p) => e('div', { key: p.id, className: 'sp-card' },
          e('div', { className: 'sp-row' },
            e('div', { style: { fontWeight: 600 } }, `${p.kind === 'week' ? t('periodWeek') : t('periodMonth')} · ${t('periodRangeLabel', { from: p.from, to: p.to })}`),
            e('div', { className: 'sp-grow' }),
            e('span', { className: 'sp-muted' }, `${round1(p.stats.doneHours)}h / ${round1(p.stats.plannedHours)}h`),
          ),
          p.reflection ? e('div', { className: 'sp-muted sp-reflect', style: { marginTop: 6 } }, p.reflection) : null,
          p.planNote ? e('div', { className: 'sp-muted', style: { marginTop: 4 } }, `→ ${p.planNote}`) : null,
        ))) : null,
        reviews.length === 0
          ? e('div', { className: 'sp-card sp-empty' }, t('noReviews', { time: snap.state.settings.reviewTime }))
          : reviews.map((r) => e('div', { key: r.id, className: 'sp-card' },
            e('div', { className: 'sp-row' },
              e('div', { style: { fontWeight: 600 } }, t('dailyReview', { date: r.date })),
              e('div', { className: 'sp-grow' }),
              e('span', { className: 'sp-muted' }, t('doneCount', {
                done: r.items.filter((i) => i.done).length, total: r.items.length,
              })),
            ),
            r.items.map((item, index) => e('div', { key: `${item.taskId}-${index}`, className: 'sp-stage' },
              e('span', { className: 'sp-dot', 'data-done': item.done ? '1' : '0' }),
              e('span', { className: 'sp-grow' }, item.title),
              item.done ? e('span', { className: 'sp-chip', 'data-tone': 'done' }, t('stageDone'))
                : e('span', { className: 'sp-chip', 'data-tone': 'high' }, item.reason || t('reasonPlaceholder')),
              item.movedTo ? e('span', { className: 'sp-chip' }, `→ ${item.movedTo.slice(5)}`) : null,
              item.note ? e('span', { className: 'sp-muted' }, item.note) : null,
            )),
            r.reflection ? e('div', { className: 'sp-muted sp-reflect', style: { marginTop: 8 } }, t('reflectionLabel', { text: r.reflection })) : null,
            r.tomorrow && r.tomorrow.length ? e('div', { className: 'sp-muted', style: { marginTop: 4 } }, t('tomorrowCount', { n: r.tomorrow.length })) : null,
          )),
      )
    }

    function SettingsModal({ store, snap, onClose }) {
      const t = useT()
      const s = snap.state.settings
      const [reviewTime, setReviewTime] = useState(s.reviewTime)
      const [morningTime, setMorningTime] = useState(s.morningTime)
      const [weekly, setWeekly] = useState(s.weeklyHours)
      const [maxHigh, setMaxHigh] = useState(s.maxHighPerDay)
      const [capacity, setCapacity] = useState({ ...s.dayCapacity })
      const [busy, setBusy] = useState(false)
      const [message, setMessage] = useState('')
      const sum = DAYS.reduce((a, d) => a + Number(capacity[d] || 0), 0)

      const save = async () => {
        setBusy(true)
        try {
          await store.act({ type: 'settings', settings: { reviewTime, morningTime, weeklyHours: weekly, maxHighPerDay: maxHigh, dayCapacity: capacity } })
          setMessage(t('saved'))
          onClose()
        } catch (error) {
          setMessage(error.message)
        } finally {
          setBusy(false)
        }
      }

      return e(Modal, { title: t('settingsTitle'), onClose },
        e('div', { className: 'sp-row' },
          e('label', { className: 'sp-field sp-grow' }, e('span', { className: 'sp-label' }, t('reviewTime')),
            e('input', { className: 'sp-input', type: 'time', value: reviewTime, onChange: (ev) => setReviewTime(ev.target.value) })),
          e('label', { className: 'sp-field sp-grow' }, e('span', { className: 'sp-label' }, t('morningTime')),
            e('input', { className: 'sp-input', type: 'time', value: morningTime, onChange: (ev) => setMorningTime(ev.target.value) })),
        ),
        e('div', { className: 'sp-row' },
          e('label', { className: 'sp-field sp-grow' }, e('span', { className: 'sp-label' }, t('weekly')),
            e('input', { className: 'sp-input', type: 'number', min: 1, max: 120, value: weekly, onChange: (ev) => setWeekly(Number(ev.target.value)) })),
          e('label', { className: 'sp-field sp-grow' }, e('span', { className: 'sp-label' }, t('maxHigh')),
            e('input', { className: 'sp-input', type: 'number', min: 1, max: 5, value: maxHigh, onChange: (ev) => setMaxHigh(Number(ev.target.value)) })),
        ),
        e('div', { className: 'sp-label', style: { marginTop: 4 } }, `${t('weekly')} · ${sum}h`),
        e('div', { className: 'sp-row', style: { marginTop: 4 } }, DAYS.map((d) => e('label', { key: d, className: 'sp-field', style: { width: 84 } },
          e('span', { className: 'sp-label' }, t(`dow${d}`)),
          e('input', {
            className: 'sp-input', type: 'number', min: 0, max: 16, step: '0.5',
            value: capacity[d] ?? 0, onChange: (ev) => setCapacity({ ...capacity, [d]: Number(ev.target.value) }),
          }),
        ))),
        message ? e('div', { className: 'sp-muted', style: { marginTop: 6 } }, message) : null,
        e('div', { className: 'sp-row', style: { justifyContent: 'flex-end', marginTop: 12 } },
          e(Btn, { kind: 'ghost', onClick: onClose }, t('cancel')),
          e(Btn, { kind: 'primary', disabled: busy, onClick: save }, busy ? t('submitting') : t('saveSettings')),
        ),
      )
    }

    function MainPage(props) {
      const { store } = props
      const t = props.t || fallbackT
      const view = useView(store)
      const [tab, setTab] = useState('tasks')
      const [settingsOpen, setSettingsOpen] = useState(false)

      const started = useRef(false)
      useEffect(() => {
        if (started.current) return
        started.current = true
        store.refresh()
      }, [store])

      if (!view.snap) {
        return e('div', { className: 'sp-root' }, e('div', { className: 'sp-inner' },
          e('div', { className: 'sp-card' },
            view.err
              ? e(React.Fragment, null,
                e('div', { className: 'sp-err' }, t('loadError', { msg: view.err })),
                e(Btn, { onClick: () => store.refresh() }, t('retry')),
              )
              : e('div', { className: 'sp-empty' }, t('loading')),
          ),
        ))
      }

      const snap = view.snap
      const tabs = [
        ['tasks', t('tabTasks')],
        ['plan', t('tabPlan')],
        ['capacity', t('tabCapacity')],
        ['board', t('tabBoard')],
        ['reviews', t('tabReviews')],
      ]

      return e(LocaleContext.Provider, { value: t },
        e('div', { className: 'sp-root' }, e('div', { className: 'sp-inner' },
          e('div', { className: 'sp-head' },
            e('div', { className: 'sp-grow' },
              e('div', { className: 'sp-title' }, t('title')),
              e('div', { className: 'sp-sub' }, t('subtitle', {
                review: snap.state.settings.reviewTime,
                morning: snap.state.settings.morningTime,
                weekly: snap.state.settings.weeklyHours,
              })),
            ),
            e(Btn, { kind: 'ghost', onClick: () => setSettingsOpen(true) }, t('settings')),
          ),
          e('div', { className: 'sp-tabs', role: 'tablist' }, tabs.map(([id, label]) => e('button', {
            key: id, className: 'sp-tab', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false',
            'data-on': tab === id ? '1' : '0', onClick: () => setTab(id),
          }, label))),
          view.err ? e('div', { className: 'sp-card sp-err' }, t('loadError', { msg: view.err })) : null,
          tab === 'tasks' ? e(TasksView, { store, snap }) : null,
          tab === 'plan' ? e(PlanView, { store, snap }) : null,
          tab === 'capacity' ? e(CapacityView, { snap }) : null,
          tab === 'board' ? e(BoardView, { snap }) : null,
          tab === 'reviews' ? e(ReviewsView, { store, snap }) : null,
          settingsOpen ? e(SettingsModal, { store, snap, onClose: () => setSettingsOpen(false) }) : null,
        )),
      )
    }

    function dueReviews(snap, now, snoozed, dismissed) {
      const today = snap.today
      const time = hhmm()
      const settings = snap.state.settings
      const out = []
      const todayReview = snap.state.reviews.some((r) => r.date === today)
      if (time >= settings.reviewTime && !todayReview && snoozed !== today) out.push('daily')
      const keys = periodKeys(now)
      const hasWeek = snap.state.periods.some((p) => p.kind === 'week' && p.key === keys.week)
      const hasMonth = snap.state.periods.some((p) => p.kind === 'month' && p.key === keys.month)
      if (now.getDay() === 0 && time >= settings.reviewTime && !hasWeek && dismissed !== `week:${today}`) out.push('week')
      if (isLastDayOfMonth(now) && time >= settings.reviewTime && !hasMonth && dismissed !== `month:${today}`) out.push('month')
      return out
    }

    const WELCOME_KEY = 'smart-planner-welcomed'
    const FLOAT_KEY = 'smart-planner-float-collapsed'

    function readFlag(key, fallback) {
      try { const value = localStorage.getItem(key); return value == null ? fallback : value } catch { return fallback }
    }
    function writeFlag(key, value) {
      try { localStorage.setItem(key, value) } catch { /* localStorage may be unavailable */ }
    }
    function helloKey(hour) {
      if (hour < 6) return 'welcomeHelloEvening'
      if (hour < 12) return 'welcomeHelloMorning'
      if (hour < 18) return 'welcomeHelloAfternoon'
      return 'welcomeHelloEvening'
    }
    function encouragementKey() {
      const now = new Date()
      return `encourage${((now.getDate() + now.getMonth()) % 4) + 1}`
    }

    function WelcomeModal({ t, snap, onStart, onLater }) {
      const hour = new Date().getHours()
      const todayRow = (snap.capacity || []).find((row) => row.date === snap.today)
      const left = todayRow ? round1(todayRow.remaining) : 0
      return e(Modal, { title: t('welcomeTitle'), subtitle: `${t(helloKey(hour))}，很高兴见到你。`, onClose: onLater, width: 620 },
        e('div', { className: 'sp-welcome-body' }, t('welcomeBody')),
        e('div', { className: 'sp-welcome-format' },
          e('div', { className: 'sp-welcome-label' }, t('welcomeFormat')),
          e('div', { className: 'sp-welcome-example' }, t('welcomeExample')),
        ),
        e('div', { className: 'sp-muted', style: { marginTop: 10 } },
          todayRow ? t('floatToday', { left }) : t('floatNoPlan')),
        e('div', { className: 'sp-muted', style: { marginTop: 4 } }, t('welcomeHint')),
        e('div', { className: 'sp-row', style: { justifyContent: 'flex-end', marginTop: 14 } },
          e(Btn, { kind: 'ghost', onClick: onLater }, t('welcomeLater')),
          e(Btn, { kind: 'primary', onClick: onStart }, t('welcomeStart')),
        ),
      )
    }

    function FloatingAssistant({ t, snap, open, onToggle, onOpen }) {
      const hour = new Date().getHours()
      const todayRow = (snap.capacity || []).find((row) => row.date === snap.today)
      const left = todayRow ? round1(todayRow.remaining) : 0
      const reviewDone = snap.state.reviews.some((review) => review.date === snap.today)
      const reviewDue = hhmm() >= snap.state.settings.reviewTime
      const status = reviewDone
        ? t('floatReviewDone')
        : reviewDue
          ? t('floatReviewNow')
          : t('floatReviewSoon', { time: snap.state.settings.reviewTime })
      return e('div', { className: 'sp-float', 'data-open': open ? '1' : '0' },
        e('button', {
          type: 'button', className: 'sp-float-head', onClick: onToggle,
          'aria-expanded': open ? 'true' : 'false', 'aria-label': open ? t('floatCollapse') : t('floatExpand'),
        },
          e('span', { className: 'sp-float-dot' }, '任'),
          e('span', { className: 'sp-float-title' }, open ? t('floatTitle') : t('floatExpand')),
          e('span', { className: 'sp-float-chevron' }, open ? '−' : '+'),
        ),
        open ? e('div', { className: 'sp-float-body' },
          e('div', { className: 'sp-float-hello' }, `${t(helloKey(hour))}，${t(encouragementKey())}`),
          e('div', { className: 'sp-muted', style: { marginTop: 6 } }, status),
          e('div', { className: 'sp-muted', style: { marginTop: 2 } },
            todayRow ? t('floatToday', { left }) : t('floatNoPlan')),
          e('div', { className: 'sp-float-prompt' }, t('floatPrompt')),
          e('div', { className: 'sp-row', style: { marginTop: 10 } },
            e(Btn, { kind: 'primary', onClick: onOpen }, t('floatOpen')),
            e(Btn, { kind: 'ghost', onClick: onToggle }, t('floatCollapse')),
          ),
        ) : null,
      )
    }

    function FishHeader({ store, openFixed, t }) {
      const tt = t || fallbackT
      const view = useView(store)
      const timer = useRef(0)
      const last = useRef(0)
      const onClick = (ev) => {
        ev.preventDefault()
        ev.stopPropagation()
        const rect = ev.currentTarget.getBoundingClientRect()
        const now = Date.now()
        if (now - last.current < 280) {
          if (timer.current) clearTimeout(timer.current)
          timer.current = 0
          last.current = 0
          store.setFish(false)
          openFixed()
          return
        }
        last.current = now
        const nextOpen = !store.get().fishOpen
        timer.current = setTimeout(() => {
          last.current = 0
          store.setFish(nextOpen, { left: rect.left, top: rect.bottom + 8 })
        }, 240)
      }
      return e('button', {
        type: 'button', className: 'sp-fish-btn', onClick,
        title: tt('fishHint'), 'aria-label': tt('fishHint'),
      },
        e('svg', { viewBox: '0 0 32 24', width: 26, height: 20, 'aria-hidden': true },
          e('path', { d: 'M3.5 12c4.5-6 12-7.8 18-3.8 1.8 1.2 2.9 2.6 3.8 3.8-.9 1.2-2 2.6-3.8 3.8-6 4-13.5 2.2-18-3.8z', fill: '#9fd3ee' }),
          e('path', { d: 'M23 12l6.2-4.2v8.4z', fill: '#7fc1e2' }),
          e('path', { d: 'M12.5 7.5c1.2 1.4 1.2 3.8 0 5.2', stroke: '#c5e6f6', strokeWidth: 1.4, fill: 'none', strokeLinecap: 'round' }),
          e('circle', { cx: 9.2, cy: 10.4, r: 1.35, fill: '#2d5b73' }),
          e('circle', { cx: 9.6, cy: 10, r: 0.45, fill: '#fff' }),
        ),
      )
    }

    function GreetingBanner({ store, openPanel, session, t }) {
      const tt = t || fallbackT
      const view = useView(store)
      const fixed = view.fixedSessionId
      const key = fixed ? `smart-planner-greet-${fixed}` : ''
      const [hidden, setHidden] = useState(() => Boolean(key && readFlag(key, '0') === '1'))
      useEffect(() => { setHidden(Boolean(key && readFlag(key, '0') === '1')) }, [key])
      if (!fixed || !session || session.sessionId !== fixed || !session.blank || hidden) return null
      const close = () => { if (key) writeFlag(key, '1'); setHidden(true) }
      return e('div', { className: 'sp-greeting' },
        e('div', { className: 'sp-greeting-title' }, tt('greetingTitle')),
        e('div', { className: 'sp-greeting-body' }, tt('greetingBody')),
        e('div', { className: 'sp-greeting-format' }, tt('greetingFormat')),
        e('div', { className: 'sp-greeting-example' }, tt('greetingExample')),
        e('div', { className: 'sp-greeting-actions' },
          e(Btn, { kind: 'primary', onClick: openPanel }, tt('greetingOpen')),
          e(Btn, { kind: 'ghost', onClick: close }, tt('greetingDismiss')),
        ),
      )
    }

    function FishPopover({ store, snap, anchor, t }) {
      if (!snap) return null
      const day = (snap.plan.days || []).find((row) => row.date === snap.today)
      const tasks = day ? day.tasks : []
      const width = 310
      const left = Math.max(8, Math.min(anchor ? anchor.left : 18, (window.innerWidth || 1200) - width - 8))
      const top = Math.max(56, Math.min(anchor ? anchor.top : 80, (window.innerHeight || 800) - 340))
      const close = () => store.setFish(false)
      return e(React.Fragment, null,
        e('div', { className: 'sp-fish-mask', onClick: close }),
        e('div', {
          className: 'sp-fish-pop', style: { left, top, width }, onClick: (ev) => ev.stopPropagation(),
        },
          e('div', { className: 'sp-fish-pop-head' },
            e('div', { className: 'sp-grow' },
              e('div', { style: { fontWeight: 600 } }, t('fishToday')),
              e('div', { className: 'sp-muted' }, snap.today),
            ),
            e('button', { type: 'button', className: 'sp-x', onClick: close, 'aria-label': t('close') }, '✕'),
          ),
          tasks.length
            ? tasks.map((task) => e('label', { key: `${task.taskId}-${task.date}`, className: 'sp-fish-item' },
              e('input', {
                type: 'checkbox', className: 'sp-check', checked: Boolean(task.done),
                onChange: () => store.act({
                  type: 'completeChunk', taskId: task.taskId, date: task.date || snap.today,
                  done: !task.done, hours: task.hours,
                }),
              }),
              e('span', { className: 'sp-grow', style: task.done ? { textDecoration: 'line-through', color: 'var(--dsw-alias-label-tertiary)' } : null }, task.title),
              e('span', { className: 'sp-muted' }, `${task.hours}h`),
            ))
            : e('div', { className: 'sp-fish-empty' }, t('fishEmpty')),
          e('div', { className: 'sp-fish-foot' }, t('fishDoubleHint')),
        ),
      )
    }

    function ReminderLayer(props) {
      const { store } = props
      const t = props.t || fallbackT
      const view = useView(store)
      const [now, setNow] = useState(new Date())
      const [snoozed, setSnoozed] = useState('')
      const [dismissed, setDismissed] = useState('')
      const [active, setActive] = useState(null)
      const started = useRef(false)

      useEffect(() => {
        if (started.current) return
        started.current = true
        store.refresh()
      }, [store])

      useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 20000)
        return () => clearInterval(id)
      }, [])

      useEffect(() => {
        if (!view.snap || active) return
        if (view.requested) {
          const kind = view.requested
          store.clearRequest()
          setActive(kind)
          return
        }
        const due = dueReviews(view.snap, now, snoozed, dismissed)
        if (due.length) setActive(due[0])
      }, [view, now, snoozed, dismissed, active, store])

      if (!view.snap) return null
      const snap = view.snap
      const today = snap.today
      const settings = snap.state.settings
      const time = hhmm()
      const morningDue = time >= settings.morningTime && !(snap.state.acks[today] || {}).morning
      const todayPlan = snap.plan.days.find((d) => d.date === today)

      return e(LocaleContext.Provider, { value: t },
        morningDue && !active
          ? e('div', { className: 'sp-banner', role: 'status' },
            e('div', { className: 'sp-row' },
              e('div', { className: 'sp-grow' },
                e('div', { style: { fontWeight: 600 } }, t('morningTitle')),
                e('div', { className: 'sp-muted' }, t('morningSub', { date: today, n: todayPlan ? todayPlan.tasks.length : 0 })),
              ),
              e(Btn, {
                kind: 'ghost',
                onClick: async () => { await store.act({ type: 'ack', date: today, channel: 'morning' }) },
              }, t('gotIt')),
            ),
            e('div', { style: { marginTop: 8 } },
              todayPlan && todayPlan.tasks.length
                ? todayPlan.tasks.map((task) => e('div', { key: `${task.taskId}-${task.date}`, className: 'sp-row', style: { padding: '3px 0' } },
                  e('span', { className: 'sp-grow' }, task.title),
                  e('span', { className: 'sp-muted' }, `${task.hours}h · ${task.project}`),
                ))
                : e('div', { className: 'sp-muted' }, t('morningEmpty')),
            ),
          )
          : null,
        view.fishOpen ? e(FishPopover, { store, snap, anchor: view.fishAnchor, t }) : null,
        active === 'daily' ? e(DailyReviewModal, {
          store, snap,
          onClose: () => { setSnoozed(today); setActive(null) },
          onDone: () => setActive(null),
        }) : null,
        active === 'week' || active === 'month' ? e(PeriodReviewModal, {
          store, snap, kind: active,
          onClose: () => { setDismissed(`${active}:${today}`); setActive(null) },
          onDone: () => setActive(null),
        }) : null,
      )
    }

    function DailyReviewModal({ store, snap, onClose, onDone }) {
      const t = useT()
      const today = snap.today
      const todayPlan = snap.plan.days.find((d) => d.date === today) || { tasks: [] }
      const tomorrow = addKey(today, 1)
      const tomorrowPlan = snap.plan.days.find((d) => d.date === tomorrow) || { tasks: [] }
      const [step, setStep] = useState(0)
      const [items, setItems] = useState(() => todayPlan.tasks.map((task) => ({
        taskId: task.taskId, projectId: task.projectId, title: task.title, project: task.project, hours: task.hours,
        done: Boolean(task.done), reason: '', note: '', move: '',
      })))
      const [tomorrowSel, setTomorrowSel] = useState(() => new Set(tomorrowPlan.tasks.map((task) => task.taskId)))
      const [reflection, setReflection] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)

      const update = (index, patch) => setItems(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))

      const next = () => {
        const missing = items.find((item) => !item.done && !item.reason)
        if (missing) { setError(t('reasonRequired', { title: missing.title })); return }
        setError('')
        setStep(1)
      }

      const submit = async () => {
        setBusy(true)
        try {
          await store.act({
            type: 'review',
            date: today,
            items: items.map((item) => ({
              taskId: item.taskId, done: item.done, hours: item.hours,
              reason: item.reason, note: item.note, move: item.move,
            })),
            tomorrow: [...tomorrowSel],
            reflection,
          })
          onDone()
        } catch (err) {
          setError(err.message)
        } finally {
          setBusy(false)
        }
      }

      return e(Modal, {
        title: t('reviewTitle'),
        subtitle: t('reviewSub', { date: today }),
        onClose,
      },
      e('div', { className: 'sp-muted', style: { marginBottom: 8 } }, step === 0 ? t('verifyStep') : t('tomorrowStep')),
      step === 0
        ? e('div', null,
          todayPlan.tasks.length === 0
            ? e('div', { className: 'sp-empty' }, t('noTasksToday'))
            : items.map((item, index) => e('div', { key: `${item.taskId}-${index}`, style: { padding: '8px 0', borderTop: '1px solid var(--dsw-alias-border-l1)' } },
              e('label', { className: 'sp-row' },
                e('input', {
                  type: 'checkbox', className: 'sp-check', checked: item.done,
                  onChange: () => update(index, { done: !item.done, reason: item.done ? item.reason : '' }),
                }),
                e('span', { className: 'sp-grow' }, item.title),
                e('span', { className: 'sp-muted' }, `${item.hours}h`),
                e('span', { className: 'sp-muted' }, item.project),
              ),
              !item.done ? e('div', { style: { marginLeft: 24, marginTop: 4 } },
                e('div', { className: 'sp-row' },
                  e('select', {
                    className: 'sp-select', value: item.reason,
                    onChange: (ev) => update(index, { reason: ev.target.value }),
                  },
                    e('option', { value: '' }, t('reasonPlaceholder')),
                    snap.reasons.map((reason) => e('option', { key: reason, value: reason }, reason)),
                  ),
                  e('input', {
                    className: 'sp-input sp-grow', placeholder: t('notePlaceholder'), value: item.note,
                    onChange: (ev) => update(index, { note: ev.target.value }),
                  }),
                ),
                e('div', { className: 'sp-row', style: { marginTop: 4 } },
                  e('select', {
                    className: 'sp-select', value: item.move,
                    onChange: (ev) => update(index, { move: ev.target.value }),
                    'aria-label': t('reviewMove'),
                  },
                    e('option', { value: '' }, t('movePlaceholder')),
                    e('option', {
                      value: 'buffer',
                      disabled: !(snap.state.projects.find((p) => p.id === item.projectId)?.buffer === 'day'),
                    }, t('moveBuffer')),
                    e('option', { value: 'gap' }, t('moveGap')),
                    e('option', { value: 'keep' }, t('moveKeep')),
                  ),
                ),
              ) : null,
            )),
        )
        : e('div', null,
          e('div', { style: { fontWeight: 600, marginBottom: 4 } }, t('tomorrowTitle')),
          e('div', { className: 'sp-muted', style: { marginBottom: 6 } }, t('tomorrowHint')),
          tomorrowPlan.tasks.length
            ? tomorrowPlan.tasks.map((task) => e('label', { key: `${task.taskId}-${task.date}`, className: 'sp-row', style: { padding: '3px 0' } },
              e('input', {
                type: 'checkbox', className: 'sp-check', checked: tomorrowSel.has(task.taskId),
                onChange: () => {
                  const nextSet = new Set(tomorrowSel)
                  if (nextSet.has(task.taskId)) nextSet.delete(task.taskId)
                  else nextSet.add(task.taskId)
                  setTomorrowSel(nextSet)
                },
              }),
              e('span', null, task.title),
              e('span', { className: 'sp-muted' }, `· ${task.project} · ${task.hours}h`),
            ))
            : e('div', { className: 'sp-muted' }, t('noTasksToday')),
          e('label', { className: 'sp-field', style: { marginTop: 12 } },
            e('span', { className: 'sp-label' }, t('periodReflection')),
            e('textarea', {
              className: 'sp-input', rows: 3, style: { width: '100%', resize: 'vertical' },
              placeholder: t('reflectionPlaceholder'), value: reflection,
              onChange: (ev) => setReflection(ev.target.value),
            }),
          ),
        ),
      error ? e('div', { className: 'sp-err', style: { marginTop: 8 } }, error) : null,
      e('div', { className: 'sp-row', style: { justifyContent: 'flex-end', marginTop: 14 } },
        e(Btn, { kind: 'ghost', onClick: onClose }, t('later')),
        step === 1 ? e(Btn, { kind: 'ghost', onClick: () => { setError(''); setStep(0) } }, t('back')) : null,
        step === 0
          ? e(Btn, { kind: 'primary', onClick: next }, t('next'))
          : e(Btn, { kind: 'primary', disabled: busy, onClick: submit }, busy ? t('submitting') : t('submit')),
      ),
      )
    }

    function PeriodReviewModal({ store, snap, kind, onClose, onDone }) {
      const t = useT()
      const stats = kind === 'month' ? snap.summaries.month : snap.summaries.week
      const [reflection, setReflection] = useState('')
      const [planNote, setPlanNote] = useState('')
      const [error, setError] = useState('')
      const [busy, setBusy] = useState(false)
      const reasons = Object.entries(stats.reasons).map(([k, v]) => `${k}×${v}`).join('、')

      const submit = async () => {
        setBusy(true)
        try {
          await store.act({ type: 'period', kind, reflection, planNote })
          onDone()
        } catch (err) {
          setError(err.message)
        } finally {
          setBusy(false)
        }
      }

      return e(Modal, {
        title: kind === 'month' ? t('periodMonthTitle') : t('periodWeekTitle'),
        subtitle: t('periodSub', { from: stats.from, to: stats.to }),
        onClose,
      },
      e('div', { className: 'sp-row', style: { marginBottom: 8 } },
        e('span', { className: 'sp-chip' }, t('statsDone', { n: round1(stats.doneHours) })),
        e('span', { className: 'sp-chip' }, t('statsPlanned', { n: round1(stats.plannedHours) })),
        e('span', { className: 'sp-chip' }, t('statsStages', { n: stats.completedStages })),
      ),
      e('div', { className: 'sp-muted', style: { marginBottom: 8 } }, reasons ? t('weekReasons', { text: reasons }) : t('noReasons')),
      e('label', { className: 'sp-field' },
        e('span', { className: 'sp-label' }, t('periodReflection')),
        e('textarea', {
          className: 'sp-input', rows: 3, style: { width: '100%', resize: 'vertical' },
          placeholder: t('periodReflectionPlaceholder'), value: reflection,
          onChange: (ev) => setReflection(ev.target.value),
        }),
      ),
      e('label', { className: 'sp-field' },
        e('span', { className: 'sp-label' }, kind === 'month' ? t('periodPlanMonth') : t('periodPlanWeek')),
        e('textarea', {
          className: 'sp-input', rows: 2, style: { width: '100%', resize: 'vertical' },
          placeholder: t('periodPlanPlaceholder'), value: planNote,
          onChange: (ev) => setPlanNote(ev.target.value),
        }),
      ),
      error ? e('div', { className: 'sp-err' }, error) : null,
      e('div', { className: 'sp-row', style: { justifyContent: 'flex-end', marginTop: 12 } },
        e(Btn, { kind: 'ghost', onClick: onClose }, t('later')),
        e(Btn, { kind: 'primary', disabled: busy, onClick: submit }, busy ? t('submitting') : t('periodSave')),
      ),
      )
    }

    function PanelIcon({ size }) {
      return e('svg', { width: size || 20, height: size || 20, viewBox: '0 0 36 36', 'aria-hidden': true },
        e('rect', { x: 5, y: 6, width: 26, height: 25, rx: 5, fill: 'none', stroke: 'currentColor', strokeWidth: 2 }),
        e('path', { d: 'M5 13h26', stroke: 'currentColor', strokeWidth: 2 }),
        e('path', { d: 'M11 4v5M25 4v5', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }),
        e('path', { d: 'M12 20.5l3.2 3.2L24 17', stroke: 'currentColor', strokeWidth: 2.2, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    return {
      inject: ['slots', 'locale', 'layout', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        const store = createStore()
        const openPanel = () => { try { ctx.layout.selectPanel('smartPlanner') } catch { /* ignore */ } }
        const FIXED_TITLE = '智能任务规划助手'
        const GREETING_PROMPT = '你好，我是刚安装这个插件的用户。请用两三句温暖、简洁的话欢迎我，并提醒我：直接输入「项目名称 + 截止日期 + 特殊要求（等级、总时长、是否留缓冲）」就可以开始。不要调用任何工具。'
        let fixedPromise = null
        const ensureFixedSession = (open) => {
          if (fixedPromise) return fixedPromise
          fixedPromise = (async () => {
            let existing = store.get().fixedSessionId
            let list = ctx.sessions.list.getSnapshot()
            if (!existing) {
              const found = (list.ids || [])
                .map((sessionId) => list.byId[sessionId])
                .find((row) => row && row.origin !== 'subagent' && (row.title === FIXED_TITLE || row.displayTitle === FIXED_TITLE))
              if (found) { existing = found.id; store.setFixed(existing) }
            }
            if (existing && !(list.byId && list.byId[existing]) && list.phase === 'pending') {
              await new Promise((resolve) => setTimeout(resolve, 800))
              list = ctx.sessions.list.getSnapshot()
            }
            if (existing && list.byId && list.byId[existing]) {
              const row = list.byId[existing]
              try { await ctx.uiWorkspace.pinSession(existing) } catch { /* pin is best effort */ }
              if (row.blank) {
                try {
                  await ctx.sessions.using(existing, { source: 'workspaceOperation' }, (reference) =>
                    reference.binding.session.prompt([{ type: 'text', text: GREETING_PROMPT }], 'queue'))
                } catch { /* banner remains as fallback */ }
              }
              if (open) { try { ctx.uiWorkspace.openSession(existing) } catch { /* ignore */ } }
              return existing
            }
            const id = await ctx.sessions.create()
            try {
              await ctx.sessions.using(id, { source: 'workspaceOperation' }, async (reference) => {
                await reference.binding.session.rename(FIXED_TITLE)
                await reference.binding.session.prompt([{ type: 'text', text: GREETING_PROMPT }], 'queue')
              })
            } catch { /* title/greeting may fail; the greeting banner remains as fallback */ }
            try { await ctx.uiWorkspace.pinSession(id) } catch { /* pin is best effort */ }
            store.setFixed(id)
            if (open) { try { ctx.uiWorkspace.openSession(id) } catch { /* ignore */ } }
            return id
          })().finally(() => { fixedPromise = null })
          return fixedPromise
        }
        const openFixed = () => {
          const id = store.get().fixedSessionId
          const list = ctx.sessions.list.getSnapshot()
          if (id && list.byId && list.byId[id]) {
            try { ctx.uiWorkspace.openSession(id) } catch { /* ignore */ }
            return
          }
          ensureFixedSession(true).catch(() => { /* session creation may be unavailable */ })
        }
        ctx.effect(() => {
          const timer = setTimeout(() => { ensureFixedSession(!store.get().fixedSessionId).catch(() => { /* ignore */ }) }, 1500)
          return () => clearTimeout(timer)
        }, 'smart-planner: fixed session')
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'smart-planner: dictionaries')
        const t = ctx.locale.bind(NS)

        ctx.effect(() => {
          const el = document.createElement('style')
          el.id = 'smart-planner-style'
          el.textContent = CSS
          document.head.appendChild(el)
          return () => { el.remove() }
        }, 'smart-planner: styles')

        ctx.effect(() => {
          const timer = setInterval(() => { if (store.hasSubscribers()) store.refresh() }, 60000)
          const onFocus = () => { if (store.hasSubscribers()) store.refresh() }
          window.addEventListener('focus', onFocus)
          return () => {
            clearInterval(timer)
            window.removeEventListener('focus', onFocus)
          }
        }, 'smart-planner: polling')

        ctx.slots.inject('conversation.header.leading', () => ctx.slots.register({
          name: 'conversation.header.leading', id: 'smart-planner.fish', locale: NS,
          inject: () => ({ store, openFixed }),
        }, FishHeader))

        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock', id: 'smart-planner.greeting', order: 50, locale: NS,
          inject: () => ({ store, openPanel }),
        }, GreetingBanner))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'smartPlanner', order: 5, label: () => t('panel'), locale: NS,
        }, PanelIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'smartPlanner', locale: NS,
          inject: () => ({ store }),
        }, MainPage))

        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay', id: 'smart-planner.reminders', order: 20, locale: NS,
          inject: () => ({ store, openPanel }),
        }, ReminderLayer))
      },
    }
  },
})
