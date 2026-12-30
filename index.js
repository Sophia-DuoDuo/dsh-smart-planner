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
export const inject = ['connection', 'webServer', 'tools', 'systemPrompt']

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

const PROFILE_SLOTS = ['IE', 'NS', 'TF', 'JP']
const PROFILE_DEFAULTS = { robotType: 'INTJ', clientType: 'INFP', robotName: '机器人', clientName: '老大' }
const nameText = (value, fallback) => {
  const text = String(value ?? '').trim().slice(0, 24)
  return text || fallback
}
const FUNCTION_INFO = {
  Se: { cn: '外倾感觉', desc: '活在当下，五感敏锐，行动快' },
  Si: { cn: '内倾感觉', desc: '靠过往经验，重细节与稳定' },
  Ne: { cn: '外倾直觉', desc: '发散联想，点子多，爱探索可能' },
  Ni: { cn: '内倾直觉', desc: '收敛聚焦，抓本质、预判趋势' },
  Te: { cn: '外倾思维', desc: '讲效率结果，善规划执行' },
  Ti: { cn: '内倾思维', desc: '讲逻辑自洽，爱拆解原理' },
  Fe: { cn: '外倾情感', desc: '顾他人感受，维护群体和谐' },
  Fi: { cn: '内倾情感', desc: '守内心价值，情感深而不外露' },
}
const PERSONA_STACKS = {
  INTJ: ['Ni', 'Te', 'Fi', 'Se'], INTP: ['Ti', 'Ne', 'Si', 'Fe'],
  ENTJ: ['Te', 'Ni', 'Se', 'Fi'], ENTP: ['Ne', 'Ti', 'Fe', 'Si'],
  INFJ: ['Ni', 'Fe', 'Ti', 'Se'], INFP: ['Fi', 'Ne', 'Si', 'Te'],
  ENFJ: ['Fe', 'Ni', 'Se', 'Ti'], ENFP: ['Ne', 'Fi', 'Te', 'Si'],
  ISTJ: ['Si', 'Te', 'Fi', 'Ne'], ISFJ: ['Si', 'Fe', 'Ti', 'Ne'],
  ESTJ: ['Te', 'Si', 'Ne', 'Fi'], ESFJ: ['Fe', 'Si', 'Ne', 'Ti'],
  ISTP: ['Ti', 'Se', 'Ni', 'Fe'], ISFP: ['Fi', 'Se', 'Ni', 'Te'],
  ESTP: ['Se', 'Ti', 'Fe', 'Ni'], ESFP: ['Se', 'Fi', 'Te', 'Ni'],
}
const EXPR_HINT = {
  Ni: '先收敛判断，再说明依据，少铺陈',
  Ne: '先给几种可能，再收束到一条可执行路径',
  Si: '先讲已知事实、经验和具体细节',
  Se: '先讲现场和此刻能做的动作，语言具体',
  Ti: '先讲前提和逻辑，再给结论，允许拆解',
  Te: '先给结论、标准和下一步，讲效率',
  Fi: '先接住价值感和边界，语气真诚，不空泛',
  Fe: '先接住对方感受和关系，再给建议',
}
const WORK_HINT = {
  Ni: '先定方向和长期判断，再动手',
  Ne: '先展开选项和可能性，再做取舍',
  Si: '先用经验、清单和检查项稳住细节',
  Se: '先做眼前最小的一步，用行动校准',
  Ti: '先拆清原理和边界，再定方案',
  Te: '先排优先级、截止时间和交付标准',
  Fi: '先确认这件事对当事人的价值，再排',
  Fe: '先照顾关系和他人节奏，再推进',
}
const ORIENT_HINT = {
  E: '节奏外放，边说边理，回应更即时',
  I: '先在内部整理，再给完整结论，不急着填满空白',
  N: '先给整体和可能，再落到细节',
  S: '先给事实、步骤和例子，少讲抽象概念',
  T: '语气克制，结论先行，讲清依据',
  F: '语气温和，先接住感受，再谈办法',
  J: '结构清楚，给出确定的顺序和节点',
  P: '保留选择和缓冲，不把路说死',
}
function personaPrompt(settings = {}) {
  const robot = normalizeProfile(settings.robotType, PROFILE_DEFAULTS.robotType)
  const client = normalizeProfile(settings.clientType, PROFILE_DEFAULTS.clientType)
  const rs = PERSONA_STACKS[robot] || PERSONA_STACKS.INTJ
  const cs = PERSONA_STACKS[client] || PERSONA_STACKS.INFP
  const f = (k) => `${k}（${FUNCTION_INFO[k].cn}：${FUNCTION_INFO[k].desc}）`
  const robotOrient = ORIENT_HINT[robot[0]] + '；' + ORIENT_HINT[robot[1]] + '。'
  const clientHints = [client[0], client[1], client[2], client[3]].map((k) => ORIENT_HINT[k]).join('；')
  const userName = nameText(settings.clientName, PROFILE_DEFAULTS.clientName)
  return `【当前人格表达模式】
当前用户显示名：${userName}。称呼用户时一律使用这个名字，优先于任何历史记忆或旧称呼。
这是机器人本次对话的表达与工作方式，不要向用户解释人格测试，也不要刻意自称某种类型。
机器人模式：${robot}；功能顺序 ${rs.join(' → ')}。
表达：以 ${f(rs[0])} 为第一反应，用 ${f(rs[1])} 组织语言。${EXPR_HINT[rs[0]]}；${EXPR_HINT[rs[1]]}。${robotOrient}
工作：优先调用 ${rs[1]} 与 ${rs[2]}：${WORK_HINT[rs[1]]}；${WORK_HINT[rs[2]]}。${rs[3]} 是劣势功能（${FUNCTION_INFO[rs[3]].desc}），只在需要落地时短暂使用，不要让它主导判断。
客户画像：${client}；功能顺序 ${cs.join(' → ')}。
与客户协作时：${clientHints}。排任务、拆阶段、定时长时按这个节奏调整；不要用固定模板压过客户的性情。`
}
function normalizeProfile(value, fallback) {
  const raw = String(value || '').toUpperCase()
  const base = String(fallback || '').toUpperCase()
  return PROFILE_SLOTS.map((slot, index) => slot.includes(raw[index]) ? raw[index] : (slot.includes(base[index]) ? base[index] : slot[0])).join('')
}
const SESSION_RANGES = ['1-2', '2-3', '3-4', 'custom']
const sessionRangeMax = (range, custom) => {
  if (range === '1-2') return 2
  if (range === '2-3') return 3
  if (range === '3-4') return 4
  return clamp(num(custom, 3), 0.25, 12)
}
const LEVEL_SCORE = { A: 3, B: 2, C: 1 }
const LEVEL_LABEL = { A: '重要且紧急', B: '重要但不紧急', C: '不重要但紧急' }
const normalizeLevel = (value, importance) => {
  if (value === 'D') return 'C'
  if (['A', 'B', 'C'].includes(value)) return value
  const n = Number(importance)
  if (n >= 3) return 'A'
  if (n >= 2) return 'B'
  return 'C'
}
const REASONS = ['估时不准', '临时有事', '拖延', '卡住', '其他']
const WEEK_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const TIMETABLE_BANDS = ['morning', 'rest1', 'noon', 'rest2', 'evening', 'rest3']

const DEFAULT_WEEK_TIMES = {
  morning: { start: '08:20', end: '12:00' },
  rest1: { start: '12:00', end: '14:00' },
  noon: { start: '14:00', end: '17:30' },
  rest2: { start: '17:30', end: '18:30' },
  evening: { start: '18:30', end: '22:00' },
  rest3: { start: '22:00', end: '23:30' },
}

const DEFAULTS = {
  mode: 'A',
  reviewTime: '21:30',
  morningTime: '08:00',
  weeklyHours: 42,
  maxHighPerDay: 2,
  highScore: 65,
  horizonDays: 120,
  dayCapacity: { 0: 8, 1: 5, 2: 2, 3: 8, 4: 6, 5: 5, 6: 8 },
  robotType: 'INTJ',
  clientType: 'INFP',
  robotName: '机器人',
  clientName: '老大',
  weekTimes: DEFAULT_WEEK_TIMES,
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
const projectDone = (p) => Array.isArray(p.stages) && p.stages.length > 0 && p.stages.every(stageDone)
const latestStageDoneAt = (p) => {
  const done = p.stages.map((s) => s.doneAt).filter(Boolean).sort()
  return done.length ? done[done.length - 1] : new Date().toISOString()
}
const timeText = (v, fallback) => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : fallback
const clockText = (v, fallback) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : fallback
const normalizeWeekTimes = (raw) => {
  const out = {}
  for (const band of TIMETABLE_BANDS) {
    const fallback = DEFAULT_WEEK_TIMES[band]
    const start = clockText(raw?.[band]?.start, fallback.start)
    const end = clockText(raw?.[band]?.end, fallback.end)
    out[band] = { start, end: end > start ? end : fallback.end }
  }
  return out
}
const mondayOfKey = (key) => {
  const date = parseKey(/^\d{4}-\d{2}-\d{2}$/.test(String(key || '')) ? key : todayKey())
  const offset = (date.getDay() + 6) % 7
  return addDaysKey(fmt(date), -offset)
}
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const cleanTimetableEntry = (raw) => {
  const source = raw && typeof raw === 'object' ? raw : {}
  const title = String(source.title || '').trim().slice(0, 80)
  if (!title) return null
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(source.from || '')) ? source.from : ''
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(source.to || '')) ? source.to : ''
  const repeat = source.repeat !== false
  const rawDays = Array.isArray(source.days) ? source.days : [source.day]
  const daySet = new Set(rawDays.map((d) => clamp(Math.round(num(d, 0)), 0, 6)))
  const days = WEEK_ORDER.filter((d) => daySet.has(d))
  if (!days.length) days.push(1)
  const rawBands = Array.isArray(source.bands) ? source.bands : [source.band]
  const bandSet = new Set(rawBands)
  const bands = TIMETABLE_BANDS.filter((b) => bandSet.has(b))
  if (!bands.length) bands.push('morning')
  return {
    id: source.id || uid('tt'),
    title,
    day: days[0],
    days,
    band: bands[0],
    bands,
    repeat,
    week: repeat ? '' : mondayOfKey(source.week || from || todayKey()),
    from: repeat ? from : '',
    to: repeat && to && (!from || to >= from) ? to : '',
    note: String(source.note || '').trim().slice(0, 200),
    createdAt: source.createdAt || new Date().toISOString(),
  }
}
const normalizeTimetable = (raw) => {
  const list = Array.isArray(raw?.entries) ? raw.entries : []
  return { entries: list.map(cleanTimetableEntry).filter(Boolean) }
}

const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
const cleanLikeyuDue = (value) => String(value || '').trim().slice(0, 80)
const parseLikeyuDateOne = (text) => {
  const raw = String(text || '').trim()
  if (!raw) return { y: '', m: '', d: '' }
  let mt = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (mt) return { y: mt[1], m: mt[2] ? String(Number(mt[2])) : '', d: mt[3] ? String(Number(mt[3])) : '' }
  mt = raw.match(/^(?:(\d{1,4})年)?\s*(?:(\d{1,2})月)?\s*(?:(\d{1,2})日)?\s*(?:[底初末中])?$/)
  if (!mt) return { y: '', m: '', d: '' }
  return {
    y: mt[1] || '',
    m: mt[2] ? String(Number(mt[2])) : '',
    d: mt[3] ? String(Number(mt[3])) : '',
  }
}
const likeyuDueSortKey = (due, today = todayKey()) => {
  const text = cleanLikeyuDue(due)
  if (!text) return ''
  const pieces = /[年月日]/.test(text)
    ? text.split(/\s*(?:到|至|—|–|-)\s*/)
    : text.split(/\s*(?:到|至|—|–)\s*/)
  const start = parseLikeyuDateOne(pieces[0])
  const end = parseLikeyuDateOne(pieces[1] || '')
  const ty = String(today || '').slice(0, 4) || '0000'
  const y = start.y || end.y || ty
  const m = start.m || '01'
  const d = start.d || '01'
  return `${y.padStart(4, '0')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
}
const sortLikeyuTasks = (tasks, today) => [...tasks].sort((a, b) => {
  const ka = likeyuDueSortKey(a.due, today)
  const kb = likeyuDueSortKey(b.due, today)
  if (ka && kb && ka !== kb) return ka < kb ? -1 : 1
  if (ka && !kb) return -1
  if (!ka && kb) return 1
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
})

function normalizeLikeyu(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const now = new Date().toISOString()
  const notes = (Array.isArray(src.notes) ? src.notes : [])
    .filter((n) => n && typeof n === 'object')
    .map((n) => ({
      id: String(n.id || uid('n')),
      title: String(n.title || '').slice(0, 200),
      body: String(n.body || '').slice(0, 200000),
      createdAt: n.createdAt || now,
      updatedAt: n.updatedAt || n.createdAt || now,
    }))
  const noteIds = new Set(notes.map((n) => n.id))
  const tasks = (Array.isArray(src.tasks) ? src.tasks : [])
    .filter((t) => t && typeof t === 'object')
    .map((t) => ({
      id: String(t.id || uid('lt')),
      title: String(t.title || '未命名任务').trim().slice(0, 500) || '未命名任务',
      due: cleanLikeyuDue(t.due),
      done: Boolean(t.done),
      doneAt: t.doneAt || null,
      noteId: noteIds.has(t.noteId) ? t.noteId : '',
      createdAt: t.createdAt || now,
    }))
  const weeklyNotes = {}
  if (src.weeklyNotes && typeof src.weeklyNotes === 'object') {
    for (const [key, value] of Object.entries(src.weeklyNotes)) {
      if (!isDateKey(key)) continue
      const text = String(value && typeof value === 'object' ? value.text || '' : value || '').slice(0, 200000)
      if (!text.trim()) continue
      weeklyNotes[mondayOfKey(key)] = { text, updatedAt: (value && value.updatedAt) || now }
    }
  }
  const dailyReviews = {}
  if (src.dailyReviews && typeof src.dailyReviews === 'object') {
    for (const [key, value] of Object.entries(src.dailyReviews)) {
      if (!isDateKey(key)) continue
      const text = String(value && typeof value === 'object' ? value.text || '' : value || '').slice(0, 200000)
      if (!text.trim()) continue
      dailyReviews[key] = { text, updatedAt: (value && value.updatedAt) || now }
    }
  }
  const orderMode = src.orderMode === 'manual' ? 'manual' : 'due'
  return {
    orderMode,
    notes,
    tasks: orderMode === 'manual' ? tasks : sortLikeyuTasks(tasks),
    weeklyNotes,
    dailyReviews,
  }
}

function emptyState() {
  return {
    version: 1,
    settings: { ...DEFAULTS, dayCapacity: { ...DEFAULTS.dayCapacity }, weekTimes: normalizeWeekTimes() },
    projects: [],
    reviews: [],
    periods: [],
    honors: [],
    dayPlans: {},
    acks: {},
    timetable: { entries: [] },
    likeyu: normalizeLikeyu({}),
  }
}

function normalize(raw) {
  const base = emptyState()
  if (!raw || typeof raw !== 'object') return base
  const settings = {
    ...base.settings,
    ...(raw.settings || {}),
    mode: raw.settings?.mode === 'B' ? 'B' : 'A',
    reviewTime: timeText(raw.settings?.reviewTime, base.settings.reviewTime),
    morningTime: timeText(raw.settings?.morningTime, base.settings.morningTime),
    dayCapacity: { ...base.settings.dayCapacity, ...(raw.settings?.dayCapacity || {}) },
    weekTimes: normalizeWeekTimes(raw.settings?.weekTimes),
  }
  delete settings.workStyle
  settings.robotType = normalizeProfile(settings.robotType, PROFILE_DEFAULTS.robotType)
  settings.clientType = normalizeProfile(settings.clientType, PROFILE_DEFAULTS.clientType)
  settings.robotName = nameText(settings.robotName, PROFILE_DEFAULTS.robotName)
  settings.clientName = nameText(settings.clientName, PROFILE_DEFAULTS.clientName)
  const state = {
    version: 1,
    settings,
    projects: Array.isArray(raw.projects) ? raw.projects : [],
    reviews: Array.isArray(raw.reviews) ? raw.reviews.filter((r) => r && String(r.reflection || '').trim()) : [],
    periods: Array.isArray(raw.periods) ? raw.periods.filter((p) => p && (String(p.reflection || '').trim() || String(p.planNote || '').trim())) : [],
    honors: Array.isArray(raw.honors) ? raw.honors : [],
    dayPlans: raw.dayPlans && typeof raw.dayPlans === 'object' ? raw.dayPlans : {},
    acks: raw.acks && typeof raw.acks === 'object' ? raw.acks : {},
    timetable: normalizeTimetable(raw.timetable),
    likeyu: normalizeLikeyu(raw.likeyu),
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
    const bufferDays = clamp(Math.round(num(p.bufferDays, p.buffer === 'day' ? 1 : 0)), 0, 14)
    const wantedBuffer = /^\d{4}-\d{2}-\d{2}$/.test(String(p.bufferDate || '')) ? p.bufferDate : addDaysKey(due, -bufferDays)
    const bufferDate = bufferDays > 0 && wantedBuffer > todayKey() ? wantedBuffer : null
    const buffer = bufferDate ? 'day' : 'none'
    const level = normalizeLevel(p.level, p.importance)
    const sessionConfigured = p.sessionRange != null || p.sessionCount != null || p.sessionMaxHours != null
    const sessionRange = SESSION_RANGES.includes(p.sessionRange) ? p.sessionRange : '2-3'
    const sessionMaxHours = clamp(num(p.sessionMaxHours, sessionRangeMax(sessionRange)), 0.25, 12)
    const sessionCount = clamp(Math.round(num(p.sessionCount, 1)), 1, 60)
    const sameDayRepeat = Boolean(p.sameDayRepeat)
    return {
      id: p.id || uid('p'),
      name: String(p.name || '未命名项目'),
      type: TYPES[p.type] ? p.type : 'other',
      due,
      buffer,
      bufferDays,
      bufferDate,
      level,
      importance: LEVEL_SCORE[level],
      sessionConfigured,
      sessionRange,
      sessionMaxHours,
      sessionCount,
      sameDayRepeat,
      createdAt: p.createdAt || new Date().toISOString(),
      completedAt: stages.length > 0 && stages.every(stageDone)
        ? (p.completedAt || latestStageDoneAt({ stages }) || new Date().toISOString())
        : null,
      archived: Boolean(p.archived),
      totalHours: p.totalHours != null ? Math.max(0.25, num(p.totalHours, sum)) : sum,
      stages,
    }
  })
  state.honors = state.honors.map((h) => {
    const isLikeyu = h.source === 'likeyu' || h.type === 'likeyu'
    return {
      id: h.id || uid('h'),
      projectId: String(h.projectId || (isLikeyu ? `likeyu:${String(h.taskId || '')}` : '')),
      projectName: String(h.projectName || (isLikeyu ? 'LikeYu 任务' : '已完成项目')),
      type: isLikeyu ? 'likeyu' : (TYPES[h.type] ? h.type : 'other'),
      hours: isLikeyu ? 0 : Math.max(0, num(h.hours, 0)),
      completedAt: h.completedAt || new Date().toISOString(),
      awardedAt: h.awardedAt || h.completedAt || new Date().toISOString(),
      ...(isLikeyu ? { source: 'likeyu', taskId: String(h.taskId || '') } : {}),
    }
  }).filter((h) => h.projectName)
  const dayPlans = {}
  for (const [key, value] of Object.entries(state.dayPlans)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== 'object' || !Array.isArray(value.tasks)) continue
    dayPlans[key] = {
      date: key,
      savedAt: value.savedAt || new Date().toISOString(),
      tasks: value.tasks.map((t) => ({
        taskId: t.taskId || '', projectId: t.projectId || '', project: String(t.project || ''),
        title: String(t.title || ''), hours: Math.max(0, num(t.hours, 0)), done: Boolean(t.done),
      })).filter((t) => t.taskId || t.title),
    }
  }
  state.dayPlans = dayPlans
  return state
}


function ensureHonor(state, p) {
  if (!projectDone(p)) return false
  if (!p.completedAt) p.completedAt = latestStageDoneAt(p)
  const existing = state.honors.find((h) => h.projectId === p.id)
  if (existing) {
    if (existing.projectName !== p.name || existing.completedAt !== p.completedAt) {
      existing.projectName = p.name
      existing.completedAt = p.completedAt
      existing.hours = round1(p.stages.reduce((a, st) => a + st.hours, 0))
      existing.type = p.type
      return true
    }
    return false
  }
  state.honors.push({
    id: uid('h'),
    projectId: p.id,
    projectName: p.name,
    type: p.type,
    hours: round1(p.stages.reduce((a, st) => a + st.hours, 0)),
    completedAt: p.completedAt,
    awardedAt: new Date().toISOString(),
  })
  return true
}

/** Keep completion timestamps, awards and the 3-day cleanup in one place. */
function rememberDayPlan(state, plan, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return false
  const day = (plan.days || []).find((d) => d.date === date)
  if (!day) return false
  const tasks = (day.tasks || []).map((t) => ({
    taskId: t.taskId, projectId: t.projectId, project: t.project || '',
    title: t.title || '', hours: round1(t.hours || 0), done: Boolean(t.done),
  }))
  const previous = state.dayPlans[date]
  if (!tasks.length && previous && previous.tasks.length) return false
  if (previous && JSON.stringify(previous.tasks) === JSON.stringify(tasks)) return false
  state.dayPlans[date] = { date, savedAt: new Date().toISOString(), tasks }
  return true
}

function syncLikeyuHonors(state) {
  let changed = false
  if (!state.likeyu) state.likeyu = normalizeLikeyu({})
  const tasks = state.likeyu.tasks || []
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const kept = []
  for (const h of state.honors) {
    if (h.source !== 'likeyu') { kept.push(h); continue }
    const task = byId.get(h.taskId)
    if (!task || !task.done) { changed = true; continue }
    if (!task.doneAt) { task.doneAt = h.completedAt || new Date().toISOString(); changed = true }
    if (h.projectName !== task.title || h.completedAt !== task.doneAt) {
      h.projectName = task.title
      h.completedAt = task.doneAt
      changed = true
    }
    kept.push(h)
  }
  state.honors = kept
  for (const task of tasks) {
    if (!task.done) continue
    if (!task.doneAt) { task.doneAt = new Date().toISOString(); changed = true }
    if (!state.honors.some((h) => h.source === 'likeyu' && h.taskId === task.id)) {
      state.honors.push({
        id: uid('h'),
        projectId: `likeyu:${task.id}`,
        projectName: task.title,
        type: 'likeyu',
        hours: 0,
        completedAt: task.doneAt,
        awardedAt: task.doneAt,
        source: 'likeyu',
        taskId: task.id,
      })
      changed = true
    }
  }
  return changed
}

function syncCompletion(state) {
  let changed = false
  if (syncLikeyuHonors(state)) changed = true
  for (const p of state.projects) {
    if (projectDone(p)) {
      if (!p.completedAt) { p.completedAt = latestStageDoneAt(p); changed = true }
      if (ensureHonor(state, p)) changed = true
    } else if (p.completedAt) {
      p.completedAt = null
      changed = true
    }
  }
  const keep = state.projects.filter((p) => {
    if (!p.completedAt) return true
    const day = String(p.completedAt).slice(0, 10)
    return !/^\d{4}-\d{2}-\d{2}$/.test(day) || daysBetween(day, todayKey()) < 3
  })
  if (keep.length !== state.projects.length) { state.projects = keep; changed = true }
  for (const key of Object.keys(state.dayPlans || {})) {
    if (daysBetween(key, todayKey()) > 40) { delete state.dayPlans[key]; changed = true }
  }
  const sorted = [...state.honors].sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
  if (JSON.stringify(sorted) !== JSON.stringify(state.honors)) { state.honors = sorted; changed = true }
  return changed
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

  const clientProfile = normalizeProfile(state.settings.clientType, PROFILE_DEFAULTS.clientType)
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
      let targetIdx = clamp(Math.round(ratio * span), 0, horizon - 1)
      if (clientProfile[3] === 'J') targetIdx = Math.max(0, targetIdx - 1)
      else if (clientProfile[3] === 'P') targetIdx = Math.min(clamp(dueOffset, 0, horizon - 1), targetIdx + 1)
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
        const chunk = round1(Math.min(remaining, free, item.project.sessionMaxHours || 4))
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
      if (remaining > 0.01) {
        const freeAfter = round1(day.capacity - day.used)
        if (!(item.project.sameDayRepeat && freeAfter >= 0.25)) i += 1
      }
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
      level: p.level, levelLabel: LEVEL_LABEL[p.level] || '',
      complete: projectDone(p), completedAt: p.completedAt || null,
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


function reviewAdvice(state, record) {
  const items = Array.isArray(record.items) ? record.items : []
  const planned = round1(items.reduce((a, it) => a + num(it.hours, 0), 0))
  const done = round1(items.reduce((a, it) => a + (it.done ? num(it.hours, 0) : 0), 0))
  const rate = planned > 0 ? done / planned : 0
  const open = items.filter((it) => !it.done)
  const reasonCount = {}
  for (const it of open) {
    const key = it.reason || '未说明'
    reasonCount[key] = (reasonCount[key] || 0) + 1
  }
  const topReason = Object.entries(reasonCount).sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const style = normalizeProfile(state.settings.clientType, PROFILE_DEFAULTS.clientType)
  const robot = normalizeProfile(state.settings.robotType, PROFILE_DEFAULTS.robotType)
  const tips = []
  if (planned > 0) {
    if (rate >= 0.85) {
      tips.push(`完成率 ${Math.round(rate * 100)}%，节奏稳。下周只保留 1 个最高优先级项目，不要额外加码，给突发事项留出余量。`)
    } else if (rate < 0.6) {
      tips.push(`完成率 ${Math.round(rate * 100)}%，本周排期偏满。下周把总任务量下调 15%–20%，或减少一个阶段，先保住核心截止。`)
    } else {
      tips.push(`完成率 ${Math.round(rate * 100)}%，接近真实容量。把未完成项拆成 30–60 分钟的小块，先推进最接近截止的一项。`)
    }
  }
  if (topReason === '估时不准') tips.push('下次给这类任务按上次实际用时上调 20%，不要沿用原估时。')
  else if (topReason === '临时有事') tips.push('给每个项目留 1 个缓冲日；临时事项集中到下午的固定时段，不挤占高专注任务。')
  else if (topReason === '拖延') tips.push('把卡住的任务改成 15 分钟启动版，只做最小动作；完成后不追加新任务。')
  else if (topReason === '卡住') tips.push('先写下具体卡点，再用 20 分钟只解决它；不要整块重做。')
  const type = String(style || '').toUpperCase()
  const group = ['INTJ', 'INTP', 'ENTJ', 'ENTP'].includes(type) ? 'analyst'
    : ['INFJ', 'INFP', 'ENFJ', 'ENFP'].includes(type) ? 'diplomat'
      : ['ISTJ', 'ISFJ', 'ESTJ', 'ESFJ'].includes(type) ? 'sentinel'
        : ['ISTP', 'ISFP', 'ESTP', 'ESFP'].includes(type) ? 'explorer' : ''
  const styleTip = {
    analyst: '先删掉一个低杠杆阶段，再用一次最小验证推进最不确定的点；不必等方案完整。',
    diplomat: '先确认这件事对你的意义，再排时间；避免为了照顾所有人而接下过多。',
    sentinel: '固定时间块和清晰清单比临时冲刺更适合你；每天只设 2 个必须完成项，并留出缓冲。',
    explorer: '用 25–40 分钟的短冲刺动手推进，给临时变化留一点空间，不必把一天排满。',
  }[group] || ''
  if (styleTip) tips.push(styleTip)
  const robotLine = `燧燧会${robot[0] === 'E' ? '先和你对齐状态' : '直接给结论'}，${robot[1] === 'N' ? '把这一步放进长期方向' : '只落到今天能做的动作'}；${robot[2] === 'F' ? '不让你自我责备' : '只保留可执行的一条'}，${robot[3] === 'J' ? '按清单收口' : '留一点弹性'}。`
  return [robotLine, ...tips].slice(0, 4)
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
  state.settings.mode = state.settings.mode === 'B' ? 'B' : 'A'
  if (syncCompletion(state)) save()

  const findProject = (projectId) => state.projects.find((p) => p.id === projectId)
  const findStage = (taskId) => {
    for (const p of state.projects) {
      const s = p.stages.find((x) => x.id === taskId)
      if (s) return { project: p, stage: s }
    }
    return null
  }
  const findLikeyuTask = (taskId) => (state.likeyu?.tasks || []).find((t) => t.id === taskId)
  const findLikeyuNote = (noteId) => (state.likeyu?.notes || []).find((n) => n.id === noteId)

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
    syncCompletion(state)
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
        const level = normalizeLevel(action.level, action.importance)
        const sessionRange = SESSION_RANGES.includes(action.sessionRange) ? action.sessionRange : '2-3'
        const sessionMaxHours = sessionRangeMax(sessionRange, action.sessionMaxHours)
        const sessionCount = clamp(Math.round(num(action.sessionCount, 1)), 1, 60)
        const sameDayRepeat = Boolean(action.sameDayRepeat)
        const totalHours = Math.max(0, num(action.totalHours, 0))
        const stages = makeStages(kind, action.stages, totalHours)
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(action.due || '')) ? action.due : todayKey()
        const bufferDays = clamp(Math.round(num(action.bufferDays, action.buffer === 'day' ? 1 : 0)), 0, 14)
        const bufferDate = bufferDays > 0 && addDaysKey(due, -bufferDays) > todayKey() ? addDaysKey(due, -bufferDays) : null
        const project = {
          id: uid('p'),
          name: String(action.name || '未命名项目').trim() || '未命名项目',
          type: kind,
          due,
          buffer: bufferDate ? 'day' : 'none',
          bufferDays,
          bufferDate,
          level,
          importance: LEVEL_SCORE[level],
          sessionConfigured: true,
          sessionRange,
          sessionMaxHours,
          sessionCount,
          sameDayRepeat,
          createdAt: new Date().toISOString(),
          completedAt: null,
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
        const p = findProject(action.projectId)
        if (p) {
          if (projectDone(p) && !p.completedAt) p.completedAt = latestStageDoneAt(p)
          ensureHonor(state, p)
        }
        state.projects = state.projects.filter((p2) => p2.id !== action.projectId)
        touch()
        return { ok: true }
      }
      case 'updateProject': {
        const p = findProject(action.projectId)
        if (!p) return { ok: false, error: '项目不存在' }
        if (typeof action.name === 'string' && action.name.trim()) p.name = action.name.trim()
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(action.due || ''))) p.due = action.due
        if (action.bufferDays != null || action.buffer != null) {
          p.bufferDays = clamp(Math.round(num(action.bufferDays, action.buffer === 'day' ? 1 : 0)), 0, 14)
        }
        p.bufferDays = clamp(Math.round(num(p.bufferDays, p.buffer === 'day' ? 1 : 0)), 0, 14)
        p.buffer = p.bufferDays > 0 ? 'day' : 'none'
        p.bufferDate = p.bufferDays > 0 ? addDaysKey(p.due, -p.bufferDays) : null
        if (!p.bufferDate || p.bufferDate <= todayKey()) { p.bufferDate = null; p.buffer = 'none' }
        if (action.level != null || action.importance != null) {
          p.level = normalizeLevel(action.level, action.importance ?? p.importance)
          p.importance = LEVEL_SCORE[p.level]
        }
        if (TYPES[action.kind]) p.type = action.kind
        if (action.sessionRange != null) {
          p.sessionConfigured = true
          p.sessionRange = SESSION_RANGES.includes(action.sessionRange) ? action.sessionRange : p.sessionRange
          p.sessionMaxHours = sessionRangeMax(p.sessionRange, action.sessionMaxHours)
        }
        if (action.sessionCount != null) p.sessionCount = clamp(Math.round(num(action.sessionCount, p.sessionCount)), 1, 60)
        if (action.sameDayRepeat != null) p.sameDayRepeat = Boolean(action.sameDayRepeat)
        if (action.totalHours != null && num(action.totalHours, 0) > 0) {
          scaleStages(p.stages, num(action.totalHours, p.totalHours))
        }
        p.totalHours = round1(p.stages.reduce((a, st) => a + st.hours, 0))
        touch()
        return { ok: true }
      }
      case 'settings': {
        const next = { ...state.settings, ...(action.settings || {}) }
        next.mode = next.mode === 'B' ? 'B' : 'A'
        next.reviewTime = timeText(next.reviewTime, state.settings.reviewTime)
        next.morningTime = timeText(next.morningTime, state.settings.morningTime)
        next.maxHighPerDay = clamp(num(next.maxHighPerDay, 2), 1, 5)
        next.robotType = normalizeProfile(next.robotType, PROFILE_DEFAULTS.robotType)
        next.clientType = normalizeProfile(next.clientType, PROFILE_DEFAULTS.clientType)
        next.robotName = nameText(next.robotName, PROFILE_DEFAULTS.robotName)
        next.clientName = nameText(next.clientName, PROFILE_DEFAULTS.clientName)
        next.weeklyHours = clamp(num(next.weeklyHours, 42), 1, 120)
        next.dayCapacity = { ...state.settings.dayCapacity, ...((action.settings || {}).dayCapacity || {}) }
        next.weekTimes = normalizeWeekTimes(next.weekTimes)
        state.settings = next
        touch()
        return { ok: true, settings: state.settings }
      }
      case 'timetableAdd': {
        const entry = cleanTimetableEntry(action.entry)
        if (!entry) return { ok: false, error: '请填写安排标题' }
        state.timetable.entries.push(entry)
        touch()
        return { ok: true, entry }
      }
      case 'timetableUpdate': {
        const index = state.timetable.entries.findIndex((entry) => entry.id === action.entry?.id)
        if (index < 0) return { ok: false, error: '安排不存在' }
        const entry = cleanTimetableEntry({ ...state.timetable.entries[index], ...(action.entry || {}) })
        if (!entry) return { ok: false, error: '请填写安排标题' }
        state.timetable.entries[index] = entry
        touch()
        return { ok: true, entry }
      }
      case 'timetableRemove': {
        const id = String(action.entryId || action.id || '')
        state.timetable.entries = state.timetable.entries.filter((entry) => entry.id !== id)
        touch()
        return { ok: true }
      }
      case 'ack': {
        const key = action.date || todayKey()
        state.acks[key] = { ...(state.acks[key] || {}), [action.channel || 'morning']: true }
        touch()
        return { ok: true }
      }
      case 'review': {
        const key = /^\d{4}-\d{2}-\d{2}$/.test(String(action.date || '')) ? action.date : todayKey()
        let rate = action.rate === undefined || action.rate === null || action.rate === ''
          ? null : Math.max(0, Math.min(100, Math.round(num(action.rate, 0))))
        const items = Array.isArray(action.items) ? action.items : []
        if (items.length) {
          let doneCount = 0
          for (const item of items) {
            const hit = findStage(item.taskId)
            const done = Boolean(item.done)
            const hours = Math.max(0.25, num(item.hours, hit ? hit.stage.hours : 1))
            if (hit) completeChunk(item.taskId, key, done, hours)
            if (done) doneCount += 1
          }
          if (rate === null) rate = Math.round(doneCount / items.length * 100)
        }
        const reflection = String(action.reflection || '').trim()
        state.reviews = state.reviews.filter((r) => r.date !== key)
        if (!reflection) {
          touch()
          return { ok: true, review: null, removed: true }
        }
        const record = {
          id: uid('r'),
          date: key,
          createdAt: new Date().toISOString(),
          rate: rate === null ? 0 : rate,
          reflection,
        }
        state.reviews.push(record)
        state.reviews.sort((a, b) => (a.date < b.date ? -1 : 1))
        touch()
        return { ok: true, review: record }
      }
      case 'period': {
        const kind = action.kind === 'month' ? 'month' : 'week'
        const range = periodRange(kind)
        const stats = summarize(state, range.from, range.to)
        const reflection = String(action.reflection || '').trim()
        const planNote = String(action.planNote || '').trim()
        state.periods = state.periods.filter((p) => !(p.kind === kind && p.key === range.key))
        if (!reflection && !planNote) {
          touch()
          return { ok: true, period: null, removed: true }
        }
        const record = {
          id: uid('pe'),
          kind,
          key: range.key,
          from: range.from,
          to: range.to,
          createdAt: new Date().toISOString(),
          stats,
          reflection,
          planNote,
        }
        state.periods.push(record)
        state.periods.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
        touch()
        return { ok: true, period: record }
      }
      case 'reviewDelete': {
        const id = String(action.id || '')
        const date = String(action.date || '')
        const before = state.reviews.length
        state.reviews = state.reviews.filter((r) => !(id ? r.id === id : (date && r.date === date)))
        touch()
        return { ok: true, removed: before !== state.reviews.length }
      }
      case 'periodDelete': {
        const id = String(action.id || '')
        const before = state.periods.length
        state.periods = state.periods.filter((p) => p.id !== id)
        touch()
        return { ok: true, removed: before !== state.periods.length }
      }
      case 'mode': {
        state.settings.mode = action.mode === 'B' || action.mode === 'likeyu' ? 'B' : 'A'
        touch()
        return { ok: true, mode: state.settings.mode }
      }
      case 'likeyuNoteCreate': {
        const now = new Date().toISOString()
        const note = {
          id: uid('n'),
          title: String(action.title || '').trim().slice(0, 200),
          body: String(action.body || '').slice(0, 200000),
          createdAt: now,
          updatedAt: now,
        }
        state.likeyu.notes.unshift(note)
        touch()
        return { ok: true, note, id: note.id }
      }
      case 'likeyuNoteUpdate': {
        const note = findLikeyuNote(action.id)
        if (!note) return { ok: false, error: '便签不存在' }
        if (typeof action.title === 'string') note.title = action.title.slice(0, 200)
        if (typeof action.body === 'string') note.body = action.body.slice(0, 200000)
        note.updatedAt = new Date().toISOString()
        touch()
        return { ok: true, note }
      }
      case 'likeyuNoteDelete': {
        const id = String(action.id || '')
        state.likeyu.notes = state.likeyu.notes.filter((n) => n.id !== id)
        for (const t of state.likeyu.tasks) if (t.noteId === id) t.noteId = ''
        touch()
        return { ok: true }
      }
      case 'likeyuTaskCreate': {
        const items = Array.isArray(action.items) ? action.items : [action]
        const now = new Date().toISOString()
        const created = []
        for (const item of items.slice(0, 200)) {
          const title = String(item?.title || '').trim().slice(0, 500)
          if (!title) continue
          const noteId = findLikeyuNote(item?.noteId) ? item.noteId : ''
          created.push({
            id: uid('lt'),
            title,
            due: cleanLikeyuDue(item?.due),
            done: false,
            doneAt: null,
            noteId,
            createdAt: now,
          })
        }
        if (!created.length) return { ok: false, error: '请先输入任务内容' }
        state.likeyu.tasks.push(...created)
        if (state.likeyu.orderMode !== 'manual') {
          state.likeyu.tasks = sortLikeyuTasks(state.likeyu.tasks)
          state.likeyu.orderMode = 'due'
        }
        touch()
        return { ok: true, tasks: created }
      }
      case 'likeyuTaskUpdate': {
        const task = findLikeyuTask(action.id)
        if (!task) return { ok: false, error: '任务不存在' }
        if (typeof action.title === 'string' && action.title.trim()) {
          task.title = action.title.trim().slice(0, 500)
        }
        if (action.due !== undefined) {
          task.due = cleanLikeyuDue(action.due)
          if (state.likeyu.orderMode !== 'manual') {
            state.likeyu.tasks = sortLikeyuTasks(state.likeyu.tasks)
            state.likeyu.orderMode = 'due'
          }
        }
        if (action.done !== undefined) {
          const done = Boolean(action.done)
          if (done && !task.done) {
            task.done = true
            task.doneAt = new Date().toISOString()
          } else if (!done) {
            task.done = false
            task.doneAt = null
          }
        }
        touch()
        return { ok: true, task }
      }
      case 'likeyuTaskComplete':
      case 'likeyuTaskSetDone': {
        const task = findLikeyuTask(action.id || action.taskId)
        if (!task) return { ok: false, error: '任务不存在' }
        const done = action.done === undefined ? Boolean(action.status === 'done') : Boolean(action.done)
        if (done && !task.done) {
          task.done = true
          task.doneAt = new Date().toISOString()
        } else if (!done && task.done) {
          task.done = false
          task.doneAt = null
        }
        touch()
        return { ok: true, task }
      }
      case 'likeyuTaskDelete': {
        const id = String(action.id || action.taskId || '')
        state.likeyu.tasks = state.likeyu.tasks.filter((t) => t.id !== id)
        state.honors = state.honors.filter((h) => !(h.source === 'likeyu' && h.taskId === id))
        touch()
        return { ok: true }
      }
      case 'likeyuTaskReorder': {
        const ids = Array.isArray(action.ids) ? action.ids.map(String) : []
        const map = new Map(state.likeyu.tasks.map((t) => [t.id, t]))
        const ordered = []
        for (const id of ids) {
          const task = map.get(id)
          if (task) {
            ordered.push(task)
            map.delete(id)
          }
        }
        for (const task of map.values()) ordered.push(task)
        state.likeyu.tasks = ordered
        state.likeyu.orderMode = 'manual'
        touch()
        return { ok: true }
      }
      case 'likeyuTaskSortByDue': {
        state.likeyu.tasks = sortLikeyuTasks(state.likeyu.tasks)
        state.likeyu.orderMode = 'due'
        touch()
        return { ok: true }
      }
      case 'likeyuWeeklyNoteSave': {
        const rawKey = String(action.weekStart || '')
        if (!isDateKey(rawKey)) return { ok: false, error: '日期无效' }
        const key = mondayOfKey(rawKey)
        const text = String(action.text || '').slice(0, 200000)
        if (text.trim()) state.likeyu.weeklyNotes[key] = { text, updatedAt: new Date().toISOString() }
        else delete state.likeyu.weeklyNotes[key]
        touch()
        return { ok: true }
      }
      case 'likeyuReviewSave': {
        const key = String(action.date || '')
        if (!isDateKey(key)) return { ok: false, error: '日期无效' }
        const text = String(action.text || '').slice(0, 200000)
        if (text.trim()) state.likeyu.dailyReviews[key] = { text, updatedAt: new Date().toISOString() }
        else delete state.likeyu.dailyReviews[key]
        touch()
        return { ok: true }
      }
      default:
        return { ok: false, error: `未知操作: ${type}` }
    }
  }

  const snapshot = (from) => {
    const plan = buildPlan(state, from)
    if (from === todayKey() && rememberDayPlan(state, plan, from)) save()
    const view = {
      state,
      plan,
      capacity: capacityRows(plan),
      capacitySummary: capacityText(state, plan),
      buffers: bufferInfo(state),
      bufferSummary: bufferText(state),
      board: board(state),
      honors: state.honors,
      dayPlans: state.dayPlans,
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
      + '动作：create 新建项目（先告知截止前剩余可用时间，再确认四件事：等级 A/B/C、目标任务总时长小时、缓冲天数（0–14，0 不留）、分几次完成；缺少时返回 needsInput，请先问用户再重试）；add 给项目加阶段；update 改标题/时长/固定日期/取消固定；complete 勾选或取消完成；remove 删除任务或项目；list 查看项目与阶段 id；plan 看某天起若干天的排期；capacity 看逐日容量（日期/星期/已排/上限/剩余/内容）；board 看项目完成率；review 提交复盘（完成率 0-100 + 反思）；period 保存周/月回顾；settings 修改复盘时间、提醒时间、每周可用小时等。'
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
        level: { type: 'string', enum: ['A', 'B', 'C'], description: 'create/update：A 重要且紧急，B 重要但不紧急，C 不重要但紧急。create 前必须先问用户。' },
        sessionRange: { type: 'string', enum: ['1-2', '2-3', '3-4', 'custom'], description: 'create：每次任务通常连续工作多久。' },
        sessionMaxHours: { type: 'number', description: 'create：sessionRange 为 custom 时的单次上限（小时）。' },
        sessionCount: { type: 'integer', description: 'create：希望分几次完成。' },
        sameDayRepeat: { type: 'boolean', description: 'create：同一天是否允许同一任务重复出现。' },
        importance: { type: 'integer', description: '兼容旧调用的 1-3 等级；新调用优先用 level。' },
        totalHours: { type: 'number', description: 'create：目标任务总时长（小时），必填；未提供时先问用户。' },
        bufferDays: { type: 'number', description: 'create：预留缓冲天数 0–14；0 表示不留，默认 0。' },
        buffer: { type: 'string', enum: ['none', 'day'], description: '兼容旧调用的缓冲字段；优先使用 bufferDays。' },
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
        rate: { type: 'number', description: 'review：完成率 0–100。' },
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
            robotType: { type: 'string', description: '机器人模式，四字母如 INTJ。' },
            robotName: { type: 'string', description: '机器人显示名称，默认「机器人」。' },
            clientType: { type: 'string', description: '客户画像，四字母如 INFP。' },
            clientName: { type: 'string', description: '客户显示名称，默认「老大」。' },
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
              level: p.level, levelLabel: LEVEL_LABEL[p.level] || '', importance: p.importance, sessionRange: p.sessionRange, sessionMaxHours: p.sessionMaxHours, sessionCount: p.sessionCount, sameDayRepeat: p.sameDayRepeat, totalHours: p.totalHours, buffer: p.buffer, bufferDays: p.bufferDays, bufferDate: p.bufferDate, doneStages: p.stages.filter(stageDone).length,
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
          payload = { board: board(state), honors: state.honors, summaries: summaries(state), capacitySummary: capacityText(state, buildPlan(state, todayKey())), bufferSummary: bufferText(state), buffers: bufferInfo(state) }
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
          const bufferDays = clamp(Math.round(num(args.bufferDays, args.buffer === 'day' ? 1 : 0)), 0, 14)
          const level = normalizeLevel(args.level, args.importance)
          const hasLevel = ['A', 'B', 'C'].includes(args.level) || (args.importance >= 0 && args.importance <= 3 && args.importance != null)
          const hasSession = SESSION_RANGES.includes(args.sessionRange) && (args.sessionRange !== 'custom' || args.sessionMaxHours > 0) && args.sessionCount > 0 && typeof args.sameDayRepeat === 'boolean'
          if (!hasLevel || !hasSession || !(args.totalHours > 0)) {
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
            if (!hasLevel) questions.push('等级是 A/B/C/D 哪一档？A 重要且紧急，B 重要但不紧急，C 不重要但紧急，D 不重要不紧急。')
            if (!hasSession) {
              questions.push('每次任务通常能连续工作多久？1–2 / 2–3 / 3–4 小时，或自填上限。')
              questions.push('希望分几次完成？')
              questions.push('同一天可以重复出现同一任务吗？（可以 / 不可以）')
            }
            return {
              summary: '制定计划前还需要确认几件事',
              data: JSON.stringify({
                needsInput: true,
                deadline,
                questions,
                hint: '收到答案后，带 importance、totalHours、bufferDays 重新调用 create。',
              }),
            }
          }
          const result = run({ ...args, type: 'create', level })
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

  // 人格模式决定表达与工作方式，切换类型后所有对话立即生效。
  if (ctx.systemPrompt && typeof ctx.systemPrompt.section === 'function') {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'smart-planner:persona',
      order: 9400,
      text: () => personaPrompt(state.settings),
    }), 'smart-planner: persona')
  }

  // 让所有对话都使用用户设定的称呼。
  if (ctx.systemPrompt && typeof ctx.systemPrompt.section === 'function') {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'smart-planner:address',
      order: 9500,
      text: () => {
        const name = nameText(state.settings.clientName, PROFILE_DEFAULTS.clientName)
        return `当前用户在设置中的显示名是「${name}」。在对话中自然地称呼用户为「${name}」；这是当前设置，优先于任何历史记忆或旧称呼。不要解释这条规则，也不要每句话都重复称呼。`
      },
    }), 'smart-planner: address')
  }

  // 首次启动即建立数据文件，便于用户直接查看与备份。
  ctx.effect(() => {
    try {
      if (!fs.existsSync(dataFile)) save()
    } catch { /* 忽略写盘失败 */ }
    return () => {}
  }, 'smart-planner: init')

  ctx.logger?.info?.(`[smart-planner] 数据文件: ${dataFile}`)
}

export const __test__ = { buildPlan, normalize, makeStages, scaleStages, board, summaries, periodRange, capacityRows, capacityText, bufferInfo, bufferText, deadlineInfo, syncCompletion, syncLikeyuHonors, reviewAdvice, projectDone, personaPrompt, normalizeLikeyu, sortLikeyuTasks, cleanLikeyuDue, likeyuDueSortKey, PERSONA_STACKS, FUNCTION_INFO, TEMPLATES }
