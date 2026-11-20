/**
 * 智能任务规划助手 — Host half.
 *
 * Owns the JSON data file, the decomposition templates, the scheduler, the
 * HTTP bridge the four page views read, and the `task_planner` tool the agent
 * uses. The browser half (./client.js) only renders what this module computes.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const name = 'smart-planner'
export const inject = ['connection', 'webServer', 'tools']

const ROUTE = '/api/smart-planner'

/** 阶段模板：类型 → [阶段名, 预计小时]。 */
const TEMPLATES = {
  paper: [['政策文本收集', 3], ['文献搜集与阅读', 6], ['编码维度确定', 2], ['（对比）框架搭建', 3], ['初稿写作', 8], ['修改', 4]],
  exam: [['基础词汇', 10], ['专项训练', 8], ['真题模考', 3], ['错题复盘', 2]],
  report: [['材料收集', 2], ['提纲', 1.5], ['初稿/PPT', 4], ['演练修改', 2]],
  admin: [['确认要求与截止时间', 0.5], ['准备材料', 1.5], ['提交/完成', 0.5]],
  other: [['自定义阶段', 2]],
}

const TYPES = {
  paper: { label: '论文类', weight: 10 },
  exam: { label: '英语备考', weight: 8 },
  report: { label: '汇报类', weight: 6 },
  admin: { label: '事务类', weight: 4 },
  other: { label: '其他', weight: 2 },
}

const REASONS = ['估时不准', '临时有事', '拖延', '卡住', '其他']
const WEEK_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const DEFAULTS = {
  reviewTime: '21:30',
  morningTime: '08:00',
  weeklyHours: 42,
  maxHighPerDay: 2,
  highScore: 65,
  horizonDays: 120,
  dayCapacity: { 0: 8, 1: 5, 2: 2, 3: 8, 4: 6, 5: 5, 6: 8 },
}

const pad = (n) => String(n).padStart(2, '0')
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseKey = (key) => {
  const [y, m, d] = String(key).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const addDaysKey = (key, n) => fmt(addDays(parseKey(key), n))
const todayKey = () => fmt(new Date())
const daysBetween = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 86400000)
const round1 = (n) => Math.round(n * 100) / 100
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const num = (v, fallback) => { const n = Number(v); return Number.isFinite(n) ? n : fallback }
const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const stageDone = (s) => s.doneHours >= s.hours - 0.001
const timeText = (v, fallback) => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : fallback

function emptyState() {
  return {
    version: 1,
    settings: { ...DEFAULTS, dayCapacity: { ...DEFAULTS.dayCapacity } },
    projects: [],
    reviews: [],
    periods: [],
    acks: {},
  }
}

function normalize(raw) {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const settings = {
    ...base.settings,
    ...(raw.settings || {}),
    reviewTime: timeText(raw.settings?.reviewTime, base.settings.reviewTime),
    morningTime: timeText(raw.settings?.morningTime, base.settings.morningTime),
    dayCapacity: { ...base.settings.dayCapacity, ...(raw.settings?.dayCapacity || {}) },
  }
  const state = {
    version: 1,
    settings,
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
    periods: Array.isArray(raw.periods) ? raw.periods : [],
    acks: raw.acks && typeof raw.acks === 'object' ? raw.acks : {},
  }
  state.projects = state.projects.map((p) => {
    const stages = (Array.isArray(p.stages) ? p.stages : []).map((s) => {
      const hours = Math.max(0.25, num(s.hours, 1))
      const logs = (Array.isArray(s.logs) ? s.logs : [])
        .filter((l) => l && /^\d{4}-\d{2}-\d{2}$/.test(String(l.date || '')) && num(l.hours, 0) > 0)
        .map((l) => ({ date: l.date, hours: Math.min(hours, num(l.hours, 0)) }))
      const doneHours = clamp(num(s.doneHours, logs.reduce((a, l) => a + l.hours, 0)), 0, hours)
      return {
        id: s.id || uid('s'),
        title: String(s.title || '阶段任务'),
        hours,
        doneHours,
        logs,
        doneAt: s.doneAt || null,
        pinned: /^\d{4}-\d{2}-\d{2}$/.test(String(s.pinned || '')) ? s.pinned : null,
        manual: Boolean(s.manual || s.pinned),
        note: String(s.note || ''),
      }
    })
    const sum = round1(stages.reduce((a, s) => a + s.hours, 0))
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(p.due || '')) ? p.due : todayKey()
    const wantedBuffer = /^\d{4}-\d{2}-\d{2}$/.test(String(p.bufferDate || '')) ? p.bufferDate : addDaysKey(due, -1)
    const bufferDate = p.buffer === 'day' && wantedBuffer > todayKey() ? wantedBuffer : null
    const buffer = bufferDate ? 'day' : 'none'
    return {
      id: p.id || uid('p'),
      name: String(p.name || '未命名项目'),
      type: TYPES[p.type] ? p.type : 'other',
      due,
      buffer,
      bufferDate,
      importance: clamp(num(p.importance, 2), 1, 3),
      createdAt: p.createdAt || new Date().toISOString(),
      archived: Boolean(p.archived),
      totalHours: p.totalHours != null ? Math.max(0.25, num(p.totalHours, sum)) : sum,
      stages,
    }
  })
  return state
}

function roundQuarter(n) {
  return Math.max(0.25, Math.round(n * 4) / 4)
}

function scaleStages(stages, totalHours) {
  const requested = num(totalHours, 0)
  const sum = stages.reduce((a, s) => a + s.hours, 0)
  if (!(requested > 0) || sum <= 0) return stages
  const total = roundQuarter(requested)
  const factor = total / sum
  let used = 0
  stages.forEach((stage, index) => {
    if (index === stages.length - 1) {
      stage.hours = Math.max(0.25, roundQuarter(total - used))
    } else {
      const maxForThis = Math.max(0.25, total - used - 0.25 * (stages.length - index - 1))
      stage.hours = Math.min(maxForThis, roundQuarter(stage.hours * factor))
      used = round1(used + stage.hours)
    }
  })
  return stages
}

function makeStages(type, custom, totalHours) {
  let stages
  if (Array.isArray(custom) && custom.length) {
    stages = custom.map((s) => {
      const title = String(typeof s === 'string' ? s : s.title || '阶段任务')
      const hours = Math.max(0.25, num(typeof s === 'string' ? 2 : s.hours, 2))
      return { id: uid('s'), title, hours, doneHours: 0, logs: [], doneAt: null, pinned: null, manual: false, note: '' }
    })
  } else {
    const tpl = TEMPLATES[type] || TEMPLATES.other
    stages = tpl.map(([title, hours]) => ({
      id: uid('s'), title, hours, doneHours: 0, logs: [], doneAt: null, pinned: null, manual: false, note: '',
    }))
  }
  return scaleStages(stages, totalHours)
}

function capFor(settings, dow) {
  const raw = settings.dayCapacity && (settings.dayCapacity[dow] ?? settings.dayCapacity[String(dow)])
  return Math.max(0, num(raw, 3))
}

/**
 * 计算排期：把每个阶段剩余的小时数分配到截止日前的具体日期。
 * 约束：每日容量、每天高优先级任务上限；人工固定的日期优先且允许超容量。
 */
function buildPlan(state, fromKey) {
  const s = state.settings
  const startKey = fromKey || todayKey()
  let maxDue = startKey
  for (const p of state.projects) {
    if (!p.archived && p.due > maxDue) maxDue = p.due
  }
  const horizon = clamp(daysBetween(startKey, maxDue) + 7, 28, s.horizonDays || DEFAULTS.horizonDays)
  const dates = Array.from({ length: horizon }, (_, i) => addDaysKey(startKey, i))
  const dayMap = new Map(dates.map((key) => {
    const dow = parseKey(key).getDay()
    return [key, { date: key, weekday: dow, capacity: capFor(s, dow), used: 0, high: 0, tasks: [], buffer: false, bufferFor: [] }]
  }))

  // 缓冲日：为项目预留的“最后一天”，自动排期不往这天放非固定任务。
  for (const p of state.projects) {
    if (p.archived || p.buffer !== 'day' || !p.bufferDate) continue
    if (p.bufferDate <= startKey) continue
    const day = dayMap.get(p.bufferDate)
    if (!day) continue
    day.buffer = true
    day.bufferFor.push(p.name)
  }

  const items = []
  for (const p of state.projects) {
    if (p.archived) continue
    const pending = p.stages.filter((st) => st.hours - st.doneHours > 0.01)
    if (!pending.length) continue
    const totalRemaining = pending.reduce((a, st) => a + st.hours - st.doneHours, 0)
    const bufferDate = p.buffer === 'day' && p.bufferDate && p.bufferDate > startKey ? p.bufferDate : null
    const scheduleDue = bufferDate || p.due
    const dueOffset = daysBetween(startKey, scheduleDue)
    const span = Math.max(1, dueOffset)
    let cum = 0
    for (const stage of pending) {
      const remaining = round1(stage.hours - stage.doneHours)
      const ratio = (cum + remaining / 2) / totalRemaining
      cum += remaining
      const targetIdx = clamp(Math.round(ratio * span), 0, horizon - 1)
      const urgency = clamp(100 - Math.max(0, dueOffset) * 7, 0, 100)
      const score = Math.round(urgency * 0.55 + p.importance * 10 + (TYPES[p.type] || TYPES.other).weight * 1.2)
      items.push({
        stage, project: p, remaining, targetIdx, dueOffset, score,
        high: score >= s.highScore || p.importance === 3,
      })
    }
  }

  const unscheduled = []
  const placedTasks = []

  // 1) 人工固定日期的任务优先整块落位。
  for (const item of items.filter((i) => i.stage.pinned)) {
    const offset = clamp(daysBetween(startKey, item.stage.pinned), 0, horizon - 1)
    const day = dayMap.get(dates[offset])
    day.tasks.push({
      taskId: item.stage.id, projectId: item.project.id, project: item.project.name,
      type: item.project.type, title: item.stage.title, hours: item.remaining,
      totalHours: item.stage.hours, doneHours: item.stage.doneHours,
      high: item.high, pinned: true, date: day.date,
    })
    day.used = round1(day.used + item.remaining)
    if (item.high) day.high += 1
    placedTasks.push(item)
  }

  // 2) 其余按优先级从高到低，尽量靠近目标日，并保证截止前排完。
  const rest = items.filter((i) => !i.stage.pinned).sort((a, b) => b.score - a.score || a.dueOffset - b.dueOffset)
  for (const item of rest) {
    const dueIdx = clamp(item.dueOffset, 0, horizon - 1)
    let remaining = item.remaining
    let latest = -1
    let acc = 0
    for (let i = dueIdx; i >= 0; i -= 1) {
      const day = dayMap.get(dates[i])
      if (day.buffer) continue
      if (item.high && day.high >= s.maxHighPerDay) continue
      const free = Math.max(0, round1(day.capacity - day.used))
      acc += free >= 0.25 ? free : 0
      if (acc >= remaining - 0.001) { latest = i; break }
    }
    if (latest < 0) {
      unscheduled.push({
        taskId: item.stage.id, project: item.project.name, title: item.stage.title,
        hours: remaining, reason: item.dueOffset > horizon ? 'window' : 'capacity',
      })
      continue
    }
    let i = Math.max(0, Math.min(item.targetIdx, latest))
    while (remaining > 0.01 && i <= dueIdx) {
      const day = dayMap.get(dates[i])
      if (day.buffer) { i += 1; continue }
      const free = round1(day.capacity - day.used)
      const already = day.tasks.some((t) => t.taskId === item.stage.id)
      if (free >= 0.25 && (!item.high || already || day.high < s.maxHighPerDay)) {
        const chunk = round1(Math.min(remaining, free))
        day.tasks.push({
          taskId: item.stage.id, projectId: item.project.id, project: item.project.name,
          type: item.project.type, title: item.stage.title, hours: chunk,
          totalHours: item.stage.hours, doneHours: item.stage.doneHours,
          high: item.high, pinned: false, date: day.date,
        })
        day.used = round1(day.used + chunk)
        if (item.high && !already) day.high += 1
        remaining = round1(remaining - chunk)
      }
      i += 1
    }
    if (remaining > 0.25) {
      unscheduled.push({
        taskId: item.stage.id, project: item.project.name, title: item.stage.title,
        hours: remaining, reason: 'deadline',
      })
    }
  }

  // 3) 标注同一天内的分段序号，并标记当天分段是否已完成。
  const totals = new Map()
  for (const day of dayMap.values()) {
    for (const t of day.tasks) {
      const n = (totals.get(t.taskId) || 0) + 1
      totals.set(t.taskId, n)
      t.part = n
    }
  }
  for (const day of dayMap.values()) {
    for (const t of day.tasks) {
      t.partTotal = totals.get(t.taskId) || 1
      const stage = findStageIn(state, t.taskId)
      t.done = Boolean(stage && stage.logs.some((l) => l.date === day.date))
    }
    day.remaining = round1(Math.max(0, day.capacity - day.used))
    day.over = day.used > day.capacity + 0.001
    day.useRate = day.capacity > 0 ? Math.min(1.5, day.used / day.capacity) : 0
  }

  const days = [...dayMap.values()]
  return { days, unscheduled, from: startKey, to: dates[dates.length - 1], horizon }
}

function findStageIn(state, taskId) {
  for (const p of state.projects) {
    const stage = p.stages.find((s) => s.id === taskId)
    if (stage) return stage
  }
  return null
}

function board(state) {
  return state.projects.filter((p) => !p.archived).map((p) => {
    const totalHours = p.stages.reduce((a, s) => a + s.hours, 0)
    const doneHours = p.stages.reduce((a, s) => a + Math.min(s.doneHours, s.hours), 0)
    const doneStages = p.stages.filter(stageDone).length
    return {
      id: p.id, name: p.name, type: p.type, typeLabel: (TYPES[p.type] || TYPES.other).label,
      due: p.due, daysLeft: daysBetween(todayKey(), p.due), importance: p.importance,
      totalStages: p.stages.length, doneStages,
      totalHours: round1(totalHours), doneHours: round1(doneHours),
      rate: totalHours > 0 ? Math.round((doneHours / totalHours) * 100) : 0,
      stages: p.stages.map((s) => ({
        id: s.id, title: s.title, hours: s.hours, doneHours: round1(s.doneHours),
        done: stageDone(s), pinned: s.pinned, doneAt: s.doneAt,
      })),
    }
  })
}

function periodRange(kind, now = new Date()) {
  if (kind === 'month') {
    const from = fmt(new Date(now.getFullYear(), now.getMonth(), 1))
    const to = fmt(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    return { from, to, key: `M:${from.slice(0, 7)}` }
  }
  const offset = (now.getDay() + 6) % 7
  const from = fmt(addDays(now, -offset))
  const to = fmt(addDays(now, 6 - offset))
  return { from, to, key: `W:${from}` }
}

function summarize(state, from, to) {
  const reasons = {}
  let doneHours = 0
  let plannedHours = 0
  let completedStages = 0
  let totalStages = 0
  for (const p of state.projects) {
    for (const st of p.stages) {
      totalStages += 1
      for (const log of st.logs) {
        if (log.date >= from && log.date <= to) doneHours += log.hours
      }
      if (st.doneAt && st.doneAt.slice(0, 10) >= from && st.doneAt.slice(0, 10) <= to) completedStages += 1
    }
  }
  for (const review of state.reviews) {
    if (review.date < from || review.date > to) continue
    for (const item of review.items || []) {
      plannedHours += num(item.hours, 0)
      if (!item.done) {
        const key = item.reason || '未说明'
        reasons[key] = (reasons[key] || 0) + 1
      }
    }
  }
  return {
    from, to, doneHours: round1(doneHours), plannedHours: round1(plannedHours),
    completedStages, totalStages, reasons,
  }
}

function summaries(state, now = new Date()) {
  const week = periodRange('week', now)
  const month = periodRange('month', now)
  return {
    week: summarize(state, week.from, week.to),
    month: summarize(state, month.from, month.to),
  }
}

function capacityRows(plan) {
  return plan.days.map((day) => ({
    date: day.date,
    weekday: day.weekday,
    weekdayLabel: WEEK_LABEL[day.weekday] || '',
    capacity: round1(day.capacity),
    used: round1(day.used),
    remaining: round1(Math.max(0, day.capacity - day.used)),
    buffer: Boolean(day.buffer),
    bufferFor: day.bufferFor || [],
    over: Boolean(day.over),
    overBy: round1(Math.max(0, day.used - day.capacity)),
    tasks: day.tasks.map((task) => ({
      taskId: task.taskId,
      title: task.title,
      project: task.project,
      hours: round1(task.hours),
      high: Boolean(task.high),
      pinned: Boolean(task.pinned),
    })),
  }))
}

function capacityLine(rows, label) {
  const capacity = round1(rows.reduce((a, r) => a + r.capacity, 0))
  const used = round1(rows.reduce((a, r) => a + r.used, 0))
  const over = round1(rows.reduce((a, r) => a + Math.max(0, r.used - r.capacity), 0))
  const left = round1(Math.max(0, capacity - used))
  return `${label}：已排 ${used}/${capacity}h，剩余 ${left}h${over > 0.01 ? `（超 ${over}h）` : ''}`
}

function bufferInfo(state) {
  const today = todayKey()
  const map = new Map()
  for (const p of state.projects) {
    if (p.archived || p.buffer !== 'day' || !p.bufferDate || p.bufferDate <= today) continue
    const existing = map.get(p.bufferDate) || {
      date: p.bufferDate,
      capacity: capFor(state.settings, parseKey(p.bufferDate).getDay()),
      projects: [],
    }
    existing.projects.push(p.name)
    map.set(p.bufferDate, existing)
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

function bufferText(state) {
  const rows = bufferInfo(state)
  if (!rows.length) return '未预留缓冲'
  return `缓冲：${rows.map((r) => `${r.date.slice(5)}（${round1(r.capacity)}h）`).join('、')}`
}

function deadlineInfo(state, dueKey) {
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(dueKey || '')) ? dueKey : todayKey()
  const plan = buildPlan(state, todayKey())
  const rows = capacityRows(plan).filter((r) => r.date <= due)
  const totalCapacity = round1(rows.reduce((a, r) => a + r.capacity, 0))
  const used = round1(rows.reduce((a, r) => a + r.used, 0))
  return { due, days: rows.length, totalCapacity, used, remaining: round1(Math.max(0, totalCapacity - used)) }
}

/** 每天一行，包含空白日，便于 agent 与用户核对容量。 */
function capacityText(state, plan, days = 7) {
  const rows = capacityRows(plan)
  if (!rows.length) return '当前没有排期数据。'
  const today = todayKey()
  const todayRow = rows.find((r) => r.date === today)
  const now = parseKey(today)
  const weekStart = addDaysKey(today, -((now.getDay() + 6) % 7))
  const weekEnd = addDaysKey(weekStart, 6)
  const weekRows = rows.filter((r) => r.date >= weekStart && r.date <= weekEnd)
  const nextRows = rows.slice(0, Math.max(1, days))
  const parts = []
  if (todayRow) parts.push(capacityLine([todayRow], `今天 ${today.slice(5)}（${WEEK_LABEL[now.getDay()]}）`))
  if (weekRows.length) {
    const first = weekRows[0].date
    const label = first === weekStart ? `本周 ${weekStart.slice(5)}~${weekEnd.slice(5)}` : `本周余下 ${first.slice(5)}~${weekEnd.slice(5)}`
    parts.push(capacityLine(weekRows, label))
  }
  if (nextRows.length) parts.push(capacityLine(nextRows, `未来 ${nextRows.length} 天`))
  const overDays = rows.filter((r) => r.over).map((r) => r.date.slice(5))
  if (overDays.length) parts.push(`超容量日期：${overDays.join('、')}`)
  parts.push(bufferText(state))
  return parts.join('；')
}

export function apply(ctx, config = {}) {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const dataFile = config.dataFile || path.join(home, 'smart-planner', 'data.json')
  let state = emptyState()

  const load = () => {
    try {
      state = normalize(JSON.parse(fs.readFileSync(dataFile, 'utf8')))
    } catch {
      state = emptyState()
    }
    return state
  }
  const save = () => {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true })
    const tmp = `${dataFile}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
    fs.renameSync(tmp, dataFile)
  }
  load()
  if (config.settings && typeof config.settings === 'object') {
    state.settings = { ...state.settings, ...config.settings }
  }

  const findProject = (projectId) => state.projects.find((p) => p.id === projectId)
  const findStage = (taskId) => {
    for (const p of state.projects) {
      const s = p.stages.find((x) => x.id === taskId)
      if (s) return { project: p, stage: s }
    }
    return null
  }

  const touch = () => {
    for (const p of state.projects) {
      for (const s of p.stages) {
        const total = round1(s.logs.reduce((a, l) => a + l.hours, 0))
        s.doneHours = clamp(total, 0, s.hours)
        if (stageDone(s)) {
          if (!s.doneAt) s.doneAt = new Date().toISOString()
        } else {
          s.doneAt = null
        }
      }
    }
    save()
  }

  const completeChunk = (taskId, date, done, hours) => {
    const hit = findStage(taskId)
    if (!hit) return false
    const { stage } = hit
    const key = /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? date : todayKey()
    const existing = stage.logs.find((l) => l.date === key)
    const chunk = Math.max(0.25, num(hours, existing ? existing.hours : stage.hours))
    stage.logs = stage.logs.filter((l) => l.date !== key)
    if (done) {
      const total = round1(stage.logs.reduce((a, l) => a + l.hours, 0))
      const add = Math.min(chunk, Math.max(0, round1(stage.hours - total)))
      if (add > 0.001) stage.logs.push({ date: key, hours: add })
    }
    return true
  }

  const setStageDone = (taskId, done) => {
    const hit = findStage(taskId)
    if (!hit) return false
    if (done) {
      hit.stage.logs = [{ date: todayKey(), hours: hit.stage.hours }]
      hit.stage.doneHours = hit.stage.hours
      hit.stage.doneAt = new Date().toISOString()
    } else {
      hit.stage.logs = []
      hit.stage.doneHours = 0
      hit.stage.doneAt = null
    }
    return true
  }

  const run = (action) => {
    const type = action && action.type
    switch (type) {
      case 'create': {
        const kind = TYPES[action.kind] ? action.kind : 'other'
        const totalHours = Math.max(0, num(action.totalHours, 0))
        const stages = makeStages(kind, action.stages, totalHours)
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(action.due || '')) ? action.due : todayKey()
        const buffer = action.buffer === 'day' ? 'day' : 'none'
        const bufferDate = buffer === 'day' && addDaysKey(due, -1) > todayKey() ? addDaysKey(due, -1) : null
        const project = {
          id: uid('p'),
          name: String(action.name || '未命名项目').trim() || '未命名项目',
          type: kind,
          due,
          buffer: bufferDate ? 'day' : 'none',
          bufferDate,
          importance: clamp(num(action.importance, 2), 1, 3),
          createdAt: new Date().toISOString(),
          archived: false,
          totalHours: round1(stages.reduce((a, st) => a + st.hours, 0)),
          stages,
        }
        state.projects.push(project)
        touch()
        return { ok: true, project }
      }
      case 'addStage': {
        const p = findProject(action.projectId)
        if (!p) return { ok: false, error: '项目不存在' }
        p.stages.push({
          id: uid('s'), title: String(action.title || '阶段任务').trim() || '阶段任务',
          hours: Math.max(0.25, num(action.hours, 1)), doneHours: 0, logs: [],
          doneAt: null, pinned: null, manual: false, note: '',
        })
        p.totalHours = round1(p.stages.reduce((a, st) => a + st.hours, 0))
        touch()
        return { ok: true }
      }
      case 'updateStage': {
        const hit = findStage(action.taskId)
        if (!hit) return { ok: false, error: '任务不存在' }
        // 用户在页面里手动改任务时，先把当前排期日固定下来，
        // 之后的自动重排不会把它改回原来的日期。
        if (action.manual && !hit.stage.pinned) {
          const plan = buildPlan(state, todayKey())
          const day = plan.days.find((d) => d.tasks.some((t) => t.taskId === hit.stage.id))
          if (day) hit.stage.pinned = day.date
          hit.stage.manual = true
        }
        if (typeof action.title === 'string' && action.title.trim()) hit.stage.title = action.title.trim()
        if (action.hours != null) hit.stage.hours = Math.max(0.25, num(action.hours, hit.stage.hours))
        if (typeof action.note === 'string') hit.stage.note = action.note
        hit.project.totalHours = round1(hit.project.stages.reduce((a, st) => a + st.hours, 0))
        touch()
        return { ok: true }
      }
      case 'pin': {
        const hit = findStage(action.taskId)
        if (!hit) return { ok: false, error: '任务不存在' }
        hit.stage.pinned = /^\d{4}-\d{2}-\d{2}$/.test(String(action.date || '')) ? action.date : null
        hit.stage.manual = Boolean(hit.stage.pinned)
        touch()
        return { ok: true }
      }
      case 'setStatus': {
        if (!setStageDone(action.taskId, action.status === 'done')) return { ok: false, error: '任务不存在' }
        touch()
        return { ok: true }
      }
      case 'completeChunk': {
        if (!completeChunk(action.taskId, action.date, Boolean(action.done), action.hours)) {
          return { ok: false, error: '任务不存在' }
        }
        touch()
        return { ok: true }
      }
      case 'deleteStage': {
        const hit = findStage(action.taskId)
        if (!hit) return { ok: false, error: '任务不存在' }
        hit.project.stages = hit.project.stages.filter((s) => s.id !== action.taskId)
        hit.project.totalHours = round1(hit.project.stages.reduce((a, st) => a + st.hours, 0))
        touch()
        return { ok: true }
      }
      case 'deleteProject': {
        state.projects = state.projects.filter((p) => p.id !== action.projectId)
        touch()
        return { ok: true }
      }
      case 'updateProject': {
        const p = findProject(action.projectId)
        if (!p) return { ok: false, error: '项目不存在' }
        if (typeof action.name === 'string' && action.name.trim()) p.name = action.name.trim()
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(action.due || ''))) p.due = action.due
        if (action.buffer != null) p.buffer = action.buffer === 'day' ? 'day' : 'none'
        if (p.buffer === 'day' && addDaysKey(p.due, -1) > todayKey()) p.bufferDate = addDaysKey(p.due, -1)
        if (p.buffer !== 'day' || !p.bufferDate || p.bufferDate <= todayKey()) { p.bufferDate = null; p.buffer = 'none' }
        if (action.importance != null) p.importance = clamp(num(action.importance, p.importance), 1, 3)
        if (TYPES[action.kind]) p.type = action.kind
        if (action.totalHours != null && num(action.totalHours, 0) > 0) {
          scaleStages(p.stages, num(action.totalHours, p.totalHours))
        }
        p.totalHours = round1(p.stages.reduce((a, st) => a + st.hours, 0))
        touch()
        return { ok: true }
      }
      case 'settings': {
        const next = { ...state.settings, ...(action.settings || {}) }
        next.reviewTime = timeText(next.reviewTime, state.settings.reviewTime)
        next.morningTime = timeText(next.morningTime, state.settings.morningTime)
        next.maxHighPerDay = clamp(num(next.maxHighPerDay, 2), 1, 5)
        next.weeklyHours = clamp(num(next.weeklyHours, 42), 1, 120)
        next.dayCapacity = { ...state.settings.dayCapacity, ...((action.settings || {}).dayCapacity || {}) }
        state.settings = next
        touch()
        return { ok: true, settings: state.settings }
      }
      case 'ack': {
        const key = action.date || todayKey()
        state.acks[key] = { ...(state.acks[key] || {}), [action.channel || 'morning']: true }
        touch()
        return { ok: true }
      }
      case 'review': {
        const key = /^\d{4}-\d{2}-\d{2}$/.test(String(action.date || '')) ? action.date : todayKey()
        const items = (Array.isArray(action.items) ? action.items : []).map((item) => {
          const hit = findStage(item.taskId)
          const done = Boolean(item.done)
          const hours = Math.max(0.25, num(item.hours, hit ? hit.stage.hours : 1))
          if (hit) completeChunk(item.taskId, key, done, hours)
          let movedTo = ''
          if (hit && !done) {
            const move = item.move === 'buffer' || item.move === 'gap' ? item.move : 'keep'
            if (move === 'buffer') {
              const target = hit.project.buffer === 'day' && hit.project.bufferDate && hit.project.bufferDate > todayKey()
                ? hit.project.bufferDate
                : (addDaysKey(hit.project.due, -1) > todayKey() ? addDaysKey(hit.project.due, -1) : '')
              if (target) {
                hit.stage.pinned = target
                hit.stage.manual = true
                movedTo = target
              }
            } else if (move === 'gap') {
              hit.stage.pinned = null
              hit.stage.manual = false
            }
          }
          return {
            taskId: item.taskId,
            title: (hit && hit.stage.title) || String(item.title || ''),
            project: (hit && hit.project.name) || '',
            hours,
            done,
            reason: done ? '' : (REASONS.includes(item.reason) ? item.reason : (item.reason ? String(item.reason) : '')),
            note: item.note || '',
            move: done ? '' : (item.move === 'buffer' || item.move === 'gap' ? item.move : 'keep'),
            movedTo,
          }
        })
        const record = {
          id: uid('r'),
          date: key,
          createdAt: new Date().toISOString(),
          items,
          tomorrow: Array.isArray(action.tomorrow) ? action.tomorrow.map(String) : [],
          reflection: String(action.reflection || ''),
        }
        state.reviews = state.reviews.filter((r) => r.date !== key)
        state.reviews.push(record)
        state.reviews.sort((a, b) => (a.date < b.date ? -1 : 1))
        touch()
        return { ok: true, review: record }
      }
      case 'period': {
        const kind = action.kind === 'month' ? 'month' : 'week'
        const range = periodRange(kind)
        const stats = summarize(state, range.from, range.to)
        const record = {
          id: uid('pe'),
          kind,
          key: range.key,
          from: range.from,
          to: range.to,
          createdAt: new Date().toISOString(),
          stats,
          reflection: String(action.reflection || ''),
          planNote: String(action.planNote || ''),
        }
        state.periods = state.periods.filter((p) => !(p.kind === kind && p.key === range.key))
        state.periods.push(record)
        state.periods.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        touch()
        return { ok: true, period: record }
      }
      default:
        return { ok: false, error: `未知操作: ${type}` }
    }
  }

  const snapshot = (from) => {
    const plan = buildPlan(state, from)
    const view = {
      state,
      plan,
      capacity: capacityRows(plan),
      capacitySummary: capacityText(state, plan),
      buffers: bufferInfo(state),
      bufferSummary: bufferText(state),
      board: board(state),
      summaries: summaries(state),
      reasons: REASONS,
      types: TYPES,
      templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, v]) => [k, v.map(([title, hours]) => ({ title, hours }))])),
      today: todayKey(),
    }
    return view
  }

  const readBody = (req) => new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > 2e6) req.destroy()
    })
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')) } catch { resolve({}) }
    })
    req.on('error', () => resolve({}))
  })

  const json = (res, code, value) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(value))
  }

  /** Reject cross-site/unauthenticated callers before reading any route input. */
  const rejected = (req, res) => {
    const rejection = ctx.connection.requestRejection(req)
    if (rejection === undefined) return false
    res.statusCode = rejection
    res.end()
    return true
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE,
    handler: async (req, res) => {
      if (rejected(req, res)) return
      const url = new URL(req.url, 'http://localhost')
      const sub = url.pathname.slice(ROUTE.length) || '/state'
      try {
        if (sub === '/state' || sub === '/') {
          return json(res, 200, snapshot(url.searchParams.get('from') || todayKey()))
        }
        if (sub === '/action' && req.method === 'POST') {
          const body = await readBody(req)
          const result = run(body || {})
          if (!result.ok) return json(res, 400, { ...result, snapshot: snapshot(todayKey()) })
          return json(res, 200, { ...result, snapshot: snapshot(body.from || todayKey()) })
        }
        return json(res, 404, { error: 'not found' })
      } catch (error) {
        return json(res, 500, { error: error?.message || 'server error' })
      }
    },
  }), 'smart-planner: http')

  ctx.effect(() => ctx.tools.register({
    name: 'task_planner',
    description:
      '管理「智能任务规划助手」里的项目、阶段任务与每日排期。用户给出项目名称 + 截止日期 + 任务类型时，用 create 自动拆阶段并排期。'
      + '类型：paper 论文类（政策文本收集→文献阅读→编码维度→框架→初稿→修改）、exam 英语备考（词汇→专项→真题模考→错题复盘）、report 汇报类（材料→提纲→初稿/PPT→演练）、admin 事务类（按截止倒排）、other 其他（自定义）。'
      + '动作：create 新建项目（先告知截止前剩余可用时间，再确认三件事：等级 1-3、目标任务总时长小时、是否留 1 天缓冲；缺少时返回 needsInput，请先问用户再重试）；add 给项目加阶段；update 改标题/时长/固定日期/取消固定；complete 勾选或取消完成；remove 删除任务或项目；list 查看项目与阶段 id；plan 看某天起若干天的排期；capacity 看逐日容量（日期/星期/已排/上限/剩余/内容）；board 看项目完成率；review 提交晚间复盘（逐项完成情况 + 未完成原因 + 挪到缓冲日/剩余空档 + 次日任务）；period 保存周/月回顾；settings 修改复盘时间、提醒时间、每周可用小时等。'
      + '每天高优先级任务上限 2 个；人工固定日期优先于容量上限。create / plan / capacity / board 会返回 capacitySummary 和 bufferSummary，告知今天、本周、未来几天的已排、剩余容量与缓冲日。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'add', 'update', 'complete', 'remove', 'list', 'plan', 'capacity', 'board', 'review', 'period', 'settings'],
          description: '要执行的操作。',
        },
        name: { type: 'string', description: 'create：项目名称。' },
        kind: { type: 'string', enum: ['paper', 'exam', 'report', 'admin', 'other'], description: 'create/update：任务类型，决定拆解模板。' },
        due: { type: 'string', description: 'create/update：截止日期 YYYY-MM-DD。' },
        importance: { type: 'integer', description: 'create/update：等级 1-3，3 最高。create 前必须先问用户。' },
        totalHours: { type: 'number', description: 'create：目标任务总时长（小时），必填；未提供时先问用户。' },
        buffer: { type: 'string', enum: ['none', 'day'], description: 'create：是否预留 1 天缓冲（day 留 / none 不留），必填；未提供时先问用户。' },
        stages: {
          type: 'array',
          description: 'create：自定义阶段；省略则按类型模板拆解。',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string', description: '阶段名。' },
              hours: { type: 'number', description: '预计小时数。' },
            },
            required: ['title'],
          },
        },
        projectId: { type: 'string', description: 'add/update/remove：项目 id。' },
        taskId: { type: 'string', description: 'update/complete/remove：阶段任务 id。' },
        title: { type: 'string', description: 'update/add：任务标题。' },
        hours: { type: 'number', description: 'update/add：预计小时数。' },
        date: { type: 'string', description: 'update：固定到某天 YYYY-MM-DD，传空字符串取消固定；plan/capacity：起始日期。' },
        days: { type: 'integer', description: 'plan：查看未来几天，默认 7；capacity：最多列多少天，默认全部。' },
        status: { type: 'string', enum: ['todo', 'done'], description: 'complete：目标状态，默认 done。' },
        items: {
          type: 'array',
          description: 'review：逐项核实结果。',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              taskId: { type: 'string' },
              done: { type: 'boolean' },
              hours: { type: 'number', description: '当天这段任务的预计小时数。' },
              reason: { type: 'string', description: '未完成原因：估时不准/临时有事/拖延/卡住/其他。' },
              move: { type: 'string', enum: ['buffer', 'gap', 'keep'], description: '未完成安排：buffer 挪到缓冲日 / gap 放到剩余空档 / keep 先不调整。' },
              note: { type: 'string', description: '补充说明。' },
            },
            required: ['taskId', 'done'],
          },
        },
        tomorrow: { type: 'array', items: { type: 'string' }, description: 'review：确认的次日任务 id。' },
        reflection: { type: 'string', description: 'review/period：时间利用反思。' },
        planNote: { type: 'string', description: 'period：下周安排或下月方向。' },
        period: { type: 'string', enum: ['week', 'month'], description: 'period：周期类型。' },
        settings: {
          type: 'object',
          additionalProperties: false,
          description: 'settings：要修改的排期设置。',
          properties: {
            reviewTime: { type: 'string', description: '晚间复盘时间 HH:MM。' },
            morningTime: { type: 'string', description: '次晨提醒时间 HH:MM。' },
            weeklyHours: { type: 'number', description: '每周可用小时总数。' },
            maxHighPerDay: { type: 'integer', description: '每天高优先级任务上限。' },
          },
        },
      },
    },

    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['summary', 'data'],
        properties: {
          summary: { type: 'string', description: '一句话结果。' },
          data: { type: 'string', description: 'JSON 序列化的结果数据。' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `${value.summary}\n${value.data}` }],
    },
    async execute(args) {
      let payload
      switch (args.action) {
        case 'list': {
          payload = {
            today: todayKey(),
            settings: state.settings,
            projects: state.projects.map((p) => ({
              id: p.id, name: p.name, type: (TYPES[p.type] || TYPES.other).label, due: p.due,
              importance: p.importance, totalHours: p.totalHours, buffer: p.buffer, bufferDate: p.bufferDate, doneStages: p.stages.filter(stageDone).length,
              stages: p.stages.map((s) => ({
                id: s.id, title: s.title, hours: s.hours, doneHours: s.doneHours,
                done: stageDone(s), pinned: s.pinned,
              })),
            })),
          }
          break
        }
        case 'plan': {
          const plan = buildPlan(state, args.date || todayKey())
          const days = plan.days.slice(0, clamp(args.days || 7, 1, 30))
          payload = {
            from: plan.from,
            summary: capacityText(state, plan, days.length),
            bufferSummary: bufferText(state),
            buffers: bufferInfo(state),
            days: days.map((d) => ({
              date: d.date, capacity: d.capacity, used: d.used, remaining: d.remaining,
              buffer: Boolean(d.buffer), bufferFor: d.bufferFor || [], high: d.high, over: d.over,
              tasks: d.tasks.map((t) => ({
                taskId: t.taskId, title: t.title, project: t.project, hours: t.hours,
                high: t.high, pinned: Boolean(t.pinned), part: t.part, partTotal: t.partTotal, done: t.done,
              })),
            })),
            capacity: capacityRows(plan).slice(0, days.length),
            unscheduled: plan.unscheduled,
          }
          break
        }
        case 'capacity': {
          const plan = buildPlan(state, args.date || todayKey())
          const all = capacityRows(plan)
          const days = clamp(args.days || all.length, 1, 120)
          payload = {
            summary: capacityText(state, plan, days),
            bufferSummary: bufferText(state),
            buffers: bufferInfo(state),
            totalDays: all.length,
            days: all.slice(0, days),
          }
          break
        }
        case 'board':
          payload = { board: board(state), summaries: summaries(state), capacitySummary: capacityText(state, buildPlan(state, todayKey())), bufferSummary: bufferText(state), buffers: bufferInfo(state) }
          break
        case 'period': {
          const kind = args.period === 'month' ? 'month' : 'week'
          if (args.reflection != null || args.planNote != null) {
            const result = run({ type: 'period', kind, reflection: args.reflection, planNote: args.planNote })
            payload = { ok: true, period: result.period }
          } else {
            const range = periodRange(kind)
            payload = { period: kind, summary: summarize(state, range.from, range.to) }
          }
          break
        }
        case 'complete': {
          const result = run({ type: 'setStatus', taskId: args.taskId, status: args.status || (args.done === false ? 'todo' : 'done') })
          if (!result.ok) throw new Error(result.error)
          payload = { ok: true, taskId: args.taskId }
          break
        }
        case 'remove': {
          const result = args.projectId
            ? run({ type: 'deleteProject', projectId: args.projectId })
            : run({ type: 'deleteStage', taskId: args.taskId })
          if (!result.ok) throw new Error(result.error)
          payload = { ok: true }
          break
        }
        case 'update': {
          let result
          if (args.status != null || args.done != null) {
            result = run({ type: 'setStatus', taskId: args.taskId, status: args.status || (args.done ? 'done' : 'todo') })
          } else {
            result = run({
              type: 'updateStage', taskId: args.taskId, title: args.title, hours: args.hours, manual: true,
            })
            if (result.ok && args.date !== undefined) {
              result = run({ type: 'pin', taskId: args.taskId, date: args.date })
            }
          }
          if (!result.ok) throw new Error(result.error)
          payload = { ok: true, taskId: args.taskId }
          break
        }
        case 'settings': {
          const result = run({ type: 'settings', settings: args.settings || {} })
          payload = { ok: true, settings: result.settings }
          break
        }
        case 'create': {
          const buffer = args.buffer === 'day' ? 'day' : (args.buffer === 'none' ? 'none' : '')
          if (!(args.importance >= 1 && args.importance <= 3) || !(args.totalHours > 0) || !buffer) {
            const due = /^\d{4}-\d{2}-\d{2}$/.test(String(args.due || '')) ? args.due : null
            const deadline = due ? deadlineInfo(state, due) : null
            const questions = []
            if (deadline) {
              if (!(args.totalHours > 0)) {
                questions.push(`截止 ${deadline.due} 前还有 ${deadline.remaining} 小时可用（总容量 ${deadline.totalCapacity}h，已排 ${deadline.used}h）。目标总时长定多少？`)
              } else {
                questions.push(`截止 ${deadline.due} 前还有 ${deadline.remaining} 小时可用（总容量 ${deadline.totalCapacity}h，已排 ${deadline.used}h）。`)
              }
            } else {
              questions.push('项目的截止日期是哪天？')
              if (!(args.totalHours > 0)) questions.push('目标任务总时长（小时）是多少？')
            }
            if (!(args.importance >= 1 && args.importance <= 3)) questions.push('等级是多少（1-3，3 最高）？')
            if (!buffer) questions.push('要预留 1 天缓冲吗？（留 / 不留）')
            return {
              summary: '制定计划前还需要确认几件事',
              data: JSON.stringify({
                needsInput: true,
                deadline,
                questions,
                hint: '收到答案后，带 importance、totalHours、buffer 重新调用 create。',
              }),
            }
          }
          const result = run({ ...args, type: 'create' })
          if (!result.ok) throw new Error(result.error || '创建失败')
          const plan = buildPlan(state, todayKey())
          payload = {
            ok: true,
            project: result.project,
            capacitySummary: capacityText(state, plan),
            bufferSummary: bufferText(state),
            buffers: bufferInfo(state),
            capacity: capacityRows(plan).slice(0, 14),
          }
          break
        }
        default: {
          const result = run({ ...args, type: args.action })
          if (!result.ok) throw new Error(result.error || '操作失败')
          payload = result
          break
        }
      }
      const summary = typeof payload.summary === 'string'
        ? payload.summary
        : (args.action === 'create'
          ? `已创建「${payload.project?.name || ''}」，共 ${payload.project?.totalHours || 0} 小时；${payload.capacitySummary || ''}`
          : `${args.action} 已完成`)
      return { summary, data: JSON.stringify(payload) }
    },
  }), 'smart-planner: tool')

  // 首次启动即建立数据文件，便于用户直接查看与备份。
  ctx.effect(() => {
    try {
      if (!fs.existsSync(dataFile)) save()
    } catch { /* 忽略写盘失败 */ }
    return () => {}
  }, 'smart-planner: init')

  ctx.logger?.info?.(`[smart-planner] 数据文件: ${dataFile}`)
}

export const __test__ = { buildPlan, normalize, makeStages, scaleStages, board, summaries, periodRange, capacityRows, capacityText, bufferInfo, bufferText, deadlineInfo, TEMPLATES }
