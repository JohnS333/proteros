import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import eisenhowerMatrixSquare from './assets/EisenhowerMatrixSquare.jpg'

const STORAGE_KEY = 'proteros.eisenhowerDashboard.v1'

const columns = [
  { name: 'Must do', short: 'Must' },
  { name: 'Should do', short: 'Should' },
  { name: "It'd be nice to do", short: 'Nice' },
]

const rows = [
  { name: 'Urgent', timeframes: ['1 Day', '1 Wk', '2 Wk', '3 Wk', '1 Mth'] },
  { name: 'Not urgent', timeframes: ['2 Mth', '3 Mth', '4 Mth', '5 Mth'] },
]

const MAX_COORDINATE = 49
const GRID_SIZE = MAX_COORDINATE + 1
const MONTH_DAYS = 30
const TIMELINE_DAYS = 5 * MONTH_DAYS
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
// Approximate the texture's band edges in the matrix's 50-unit space.
const ELLIPSE_VERTICAL_RADII = [10, 15, 20, 29, 37, 43, 50, 55]
const ELLIPSE_ASPECT_RATIO = 1.5

const COMPLETION_CATEGORY_ORDER = [
  { row: 0, column: 0, label: 'Urgent × Must do' },
  { row: 0, column: 1, label: 'Urgent × Should do' },
  { row: 1, column: 0, label: 'Not urgent × Must do' },
  { row: 0, column: 2, label: "Urgent × It'd be nice" },
  { row: 1, column: 1, label: 'Not urgent × Should do' },
  { row: 1, column: 2, label: "Not urgent × It'd be nice" },
]

const emptyTask = {
  title: '',
  notes: '',
  completed: false,
  dueDate: '',
  column: 0,
  row: 0,
  x: 25,
  y: 25,
  color: '#78d5ff',
}

function hslToHex(hue, saturation, lightness) {
  const chroma = (1 - Math.abs((2 * lightness) / 100 - 1)) * (saturation / 100)
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const match = lightness / 100 - chroma / 2
  const [red, green, blue] = hue < 60
    ? [chroma, x, 0]
    : hue < 120
      ? [x, chroma, 0]
      : hue < 180
        ? [0, chroma, x]
        : hue < 240
          ? [0, x, chroma]
          : hue < 300
            ? [x, 0, chroma]
            : [chroma, 0, x]
  const toHex = (value) => Math.round((value + match) * 255).toString(16).padStart(2, '0')
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`
}

function generateTaskColor(tasks) {
  const usedColors = new Set(tasks.map((task) => task.color?.toLowerCase()).filter(Boolean))

  for (let attempt = 0; attempt < 36; attempt += 1) {
    const color = hslToHex(Math.floor(Math.random() * 360), 100, 50)
    if (!usedColors.has(color)) return color
  }

  return hslToHex((tasks.length * 137.508) % 360, 100, 50)
}

function parseDueDate(value) {
  if (!value) return null

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) {
    const [, year, month, day] = dateOnly
    return new Date(Number(year), Number(month) - 1, Number(day))
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatDateTimeLocal(value) {
  const date = parseDueDate(value)
  if (!date) return ''

  const pad = (part) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function dueDateFromY(row, y, now = new Date()) {
  const coordinate = Math.max(0, Math.min(MAX_COORDINATE, Number(y) || 0))
  const date = new Date(now)

  if (row === 1) {
    const days = MONTH_DAYS + Math.max(1, Math.round(
      (coordinate / MAX_COORDINATE) * (TIMELINE_DAYS - MONTH_DAYS),
    ))
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + days)
    return date.toISOString()
  }

  if (coordinate <= 10) {
    date.setMinutes(0, 0, 0)
    return new Date(date.getTime() + Math.round((coordinate / 10) * 24) * HOUR_MS).toISOString()
  }

  let days
  if (coordinate <= 20) {
    days = 1 + ((coordinate - 10) / 10) * 6
  } else if (coordinate <= 30) {
    days = 7 + ((coordinate - 20) / 10) * 7
  } else if (coordinate <= 40) {
    days = 14 + ((coordinate - 30) / 10) * 7
  } else {
    days = 21 + ((coordinate - 40) / 9) * 9
  }

  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + Math.round(days))
  return date.toISOString()
}

function urgentYFromDueDate(dueDate, now) {
  const hoursUntilDue = (dueDate.getTime() - now.getTime()) / HOUR_MS
  if (hoursUntilDue <= 0) return 0
  if (hoursUntilDue <= 24) return Math.round((hoursUntilDue / 24) * 10)

  const daysUntilDue = hoursUntilDue / 24
  if (daysUntilDue <= 7) return Math.round(10 + ((daysUntilDue - 1) / 6) * 10)
  if (daysUntilDue <= 14) return Math.round(20 + ((daysUntilDue - 7) / 7) * 10)
  if (daysUntilDue <= 21) return Math.round(30 + ((daysUntilDue - 14) / 7) * 10)
  if (daysUntilDue <= 30) return Math.round(40 + ((daysUntilDue - 21) / 9) * 9)
  return MAX_COORDINATE
}

function positionFromDueDate(dueDate, now = new Date()) {
  // Compare local calendar dates without letting daylight saving shift a day boundary.
  const calendarDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS
  const calendarDaysUntilDue = calendarDay(dueDate) - calendarDay(now)
  if (calendarDaysUntilDue <= MONTH_DAYS) {
    return { row: 0, y: urgentYFromDueDate(dueDate, now) }
  }

  const y = Math.round(
    ((calendarDaysUntilDue - MONTH_DAYS) / (TIMELINE_DAYS - MONTH_DAYS)) * MAX_COORDINATE,
  )
  return { row: 1, y: Math.min(MAX_COORDINATE, y) }
}

function urgentMustPriority(task) {
  const { x, y } = task
  const dx = GRID_SIZE - Math.max(0, Math.min(MAX_COORDINATE, x))
  const dy = GRID_SIZE - Math.max(0, Math.min(MAX_COORDINATE, y))
  const radius = Math.hypot(dx / ELLIPSE_ASPECT_RATIO, dy)
  const nextGuide = ELLIPSE_VERTICAL_RADII.findIndex((guide) => guide > radius)
  const band = nextGuide === -1 ? ELLIPSE_VERTICAL_RADII.length : nextGuide
  const innerGuide = ELLIPSE_VERTICAL_RADII[band - 1] ?? 0

  // Measure from the inner guide along the ray from the center to the task.
  const distance = Math.hypot(dx, dy) * (1 - innerGuide / radius)
  return { band, distance }
}

function positionTask(task, now) {
  return {
    ...task,
    x: Number.isInteger(task.x) ? task.x : 25,
    ...positionFromDueDate(parseDueDate(task.dueDate), now),
  }
}

function LogoMark({ size = 34 }) {
  return (
    <svg
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Proteros logo"
    >
      <defs>
        <linearGradient id="proteros-mark" x1="7" y1="5" x2="41" y2="43" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d7fff1" />
          <stop offset="1" stopColor="#62cdb1" />
        </linearGradient>
      </defs>
      <path className="logo-frame" d="M24 2.8 43.1 13.4v21.2L24 45.2 4.9 34.6V13.4L24 2.8Z" />
      <path fill="url(#proteros-mark)" d="m12.2 12.5 11.8-6.6 11.8 6.6-5.3 2.9-6.5-3.6-6.5 3.6-5.3-2.9Z" />
      <path fill="url(#proteros-mark)" d="M12.2 12.5v13.2l5.3 2.9V15.4l-5.3-2.9Z" />
      <path fill="url(#proteros-mark)" d="m17.5 28.6 6.5 3.6 6.5-3.6v-6.1l-6.5 3.6-6.5-3.6v6.1Z" />
      <path fill="url(#proteros-mark)" d="m30.5 15.4 5.3-2.9v13.2l-5.3 2.9V15.4Z" />
      <path className="logo-glint" d="m24 12.4 6.5 3.6-6.5 3.6-6.5-3.6 6.5-3.6Z" />
    </svg>
  )
}

function createTask(values) {
  return {
    ...values,
    id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`,
    createdAt: new Date().toISOString(),
  }
}

function createId() {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
}

function normalizeCompletedAt(value) {
  if (typeof value !== 'string') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function normalizeImportedTask(task, usedIds) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) return null
  if (typeof task.title !== 'string' || !task.title.trim()) return null

  const row = task.row === 1 ? 1 : 0
  const column = Number.isInteger(task.column)
    ? Math.max(0, Math.min(2, task.column))
    : 0
  const x = Number.isInteger(task.x)
    ? Math.max(0, Math.min(MAX_COORDINATE, task.x))
    : 25
  const y = Number.isInteger(task.y)
    ? Math.max(0, Math.min(MAX_COORDINATE, task.y))
    : 25

  let id = typeof task.id === 'string' && task.id.trim()
    ? task.id.trim()
    : createId()
  if (usedIds.has(id)) id = createId()
  usedIds.add(id)

  const now = new Date()
  const dueDate = (typeof task.dueDate === 'string' ? parseDueDate(task.dueDate) : null)?.toISOString()
    ?? dueDateFromY(row, y, now)

  const createdAtValue = typeof task.createdAt === 'string'
    ? new Date(task.createdAt)
    : null

  return {
    id,
    title: task.title.trim(),
    notes: typeof task.notes === 'string' ? task.notes : '',
    completedAt: normalizeCompletedAt(task.completedAt),
    dueDate,
    ...positionFromDueDate(parseDueDate(dueDate), now),
    column,
    x,
    color: /^#[0-9a-f]{6}$/i.test(task.color || '') ? task.color : '#78d5ff',
    createdAt: createdAtValue && !Number.isNaN(createdAtValue.getTime())
      ? createdAtValue.toISOString()
      : new Date().toISOString(),
  }
}

function App() {
  const [tasks, setTasks] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
      if (!Array.isArray(saved)) return []
      const now = new Date()
      return saved.filter((task) => task && typeof task === 'object').map((task) => ({
        ...task,
        dueDate: parseDueDate(task.dueDate) ? task.dueDate : dueDateFromY(task.row, task.y ?? 25, now),
        completedAt: normalizeCompletedAt(task.completedAt),
      }))
    } catch {
      return []
    }
  })
  const [form, setForm] = useState(emptyTask)
  const [editingId, setEditingId] = useState(null)
  const [message, setMessage] = useState('')
  const [captureModal, setCaptureModal] = useState(null)
  const [draggingId, setDraggingId] = useState(null)
  const [currentTime, setCurrentTime] = useState(() => Date.now())
  const [importMessage, setImportMessage] = useState('')
  const importInput = useRef(null)
  const dragFrame = useRef(null)
  const activeDrag = useRef(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
  }, [tasks])

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 60 * 1000)
    return () => clearInterval(interval)
  }, [])

  const positionedTasks = useMemo(
    () => {
      const now = new Date(currentTime)
      return tasks.filter((task) => !task.completedAt).map((task) => positionTask(task, now))
    },
    [tasks, currentTime],
  )
  const urgentCount = positionedTasks.filter((task) => task.row === 0).length
  const completedTasks = useMemo(
    () => tasks.filter((task) => task.completedAt).sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
    [tasks],
  )

  const completionSections = useMemo(() => {
    return COMPLETION_CATEGORY_ORDER.map((category) => {
      const categoryTasks = positionedTasks.filter(
        (task) => task.row === category.row && task.column === category.column,
      )

      if (category.row === 0 && category.column === 0) {
        const sorted = categoryTasks
          .map((task) => ({ task, ...urgentMustPriority(task) }))
          .sort((a, b) => (
            b.band - a.band ||
            b.distance - a.distance ||
            String(a.task.createdAt || '').localeCompare(String(b.task.createdAt || ''))
          ))

        const bandedTasks = []
        let previousBand = null
        sorted.forEach(({ task, band: bandIndex }) => {
          const band = ELLIPSE_VERTICAL_RADII.length + 1 - bandIndex
          if (band !== previousBand) {
            bandedTasks.push({ type: 'separator', band, key: `band-${band}-${category.label}` })
            previousBand = band
          }
          bandedTasks.push({ type: 'task', task, key: task.id })
        })
        return { ...category, items: bandedTasks }
      }

      const sorted = [...categoryTasks].sort((a, b) => {
        const urgencyDifference = b.y - a.y
        if (category.row === 1) {
          const importanceDifference = b.x - a.x
          if (category.column === 0 && importanceDifference !== 0) return -importanceDifference
        }
        if (urgencyDifference !== 0) return urgencyDifference
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      })

      return {
        ...category,
        items: sorted.map((task) => ({ type: 'task', task, key: task.id })),
      }
    })
  }, [positionedTasks])

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => {
      if (name === 'row') {
        const row = Number(value)
        return { ...current, row, dueDate: formatDateTimeLocal(dueDateFromY(row, current.y)) }
      }
      const dueDate = name === 'dueDate' ? parseDueDate(value) : null
      return {
        ...current,
        [name]: name === 'column' ? Number(value) : value,
        ...(dueDate ? positionFromDueDate(dueDate) : {}),
      }
    })
  }

  function resetForm() {
    setForm(emptyTask)
    setEditingId(null)
    setCaptureModal(null)
    setMessage('')
  }

  function submitTask(event) {
    event.preventDefault()
    if (!form.title.trim()) {
      setMessage('Give your task a title first.')
      return
    }

    const now = new Date()
    const { completed, ...fields } = form
    const previousTask = tasks.find((task) => task.id === editingId)
    const dueDate = previousTask && form.dueDate === formatDateTimeLocal(previousTask.dueDate)
      ? parseDueDate(previousTask.dueDate)
      : parseDueDate(form.dueDate) ?? new Date(dueDateFromY(form.row, form.y, now))
    const values = {
      ...fields,
      dueDate: dueDate.toISOString(),
      ...positionFromDueDate(dueDate, now),
      title: form.title.trim(),
    }
    setCurrentTime(now.getTime())

    if (editingId) {
      setTasks((current) =>
        current.map((task) =>
          task.id === editingId
            ? { ...task, ...values, completedAt: completed ? task.completedAt ?? now.toISOString() : null }
            : task,
        ),
      )
      setMessage('Task updated.')
    } else {
      setTasks((current) => [...current, createTask({ ...values, completedAt: null })])
      setMessage('Task added to your matrix.')
    }
    resetForm()
  }

  function editTask(task) {
    setForm({
      title: task.title,
      notes: task.notes || '',
      completed: Boolean(task.completedAt),
      dueDate: formatDateTimeLocal(task.dueDate),
      column: task.column,
      row: task.row,
      x: task.x,
      y: task.y,
      color: task.color || '#78d5ff',
    })
    setEditingId(task.id)
    setCaptureModal({
      open: true,
      left: Math.max(12, Math.min(window.innerWidth - 380, window.innerWidth / 2 - 180)),
      top: Math.max(12, Math.min(window.innerHeight - 520, window.innerHeight / 2 - 260)),
      column: task.column,
      row: task.row,
    })
  }

  function openCaptureModal(event, rowIndex, columnIndex) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(MAX_COORDINATE, Math.floor(((event.clientX - bounds.left) / bounds.width) * GRID_SIZE)))
    const y = Math.max(0, Math.min(MAX_COORDINATE, Math.floor(((event.clientY - bounds.top) / bounds.height) * GRID_SIZE)))
    const modalWidth = 360
    const modalHeight = 500
    const left = Math.max(12, Math.min(window.innerWidth - modalWidth - 12, event.clientX + 10))
    const top = Math.max(12, Math.min(window.innerHeight - modalHeight - 12, event.clientY + 10))

    setEditingId(null)
    setMessage('')
    setForm({
      ...emptyTask,
      column: columnIndex,
      row: rowIndex,
      x,
      y,
      color: generateTaskColor(tasks),
      dueDate: formatDateTimeLocal(dueDateFromY(rowIndex, y)),
    })
    setCaptureModal({ open: true, left, top, column: columnIndex, row: rowIndex, x, y })
  }

  function deleteTask(id) {
    setTasks((current) => current.filter((task) => task.id !== id))
    if (editingId === id) resetForm()
    setMessage('Task removed.')
  }

  function startTaskDrag(event, task) {
    if (event.button !== 0 || event.target.closest('button')) return

    event.preventDefault()
    event.stopPropagation()
    const cardBounds = event.currentTarget.getBoundingClientRect()
    const drag = {
      offsetX: event.clientX - cardBounds.left,
      offsetY: event.clientY - cardBounds.top,
      row: task.row,
      y: task.y,
    }
    activeDrag.current = drag
    setDraggingId(task.id)

    const applyTaskMove = (moveEvent) => {
      const targetCell = Array.from(document.querySelectorAll('.matrix-cell')).find((cell) => {
        const bounds = cell.getBoundingClientRect()
        return moveEvent.clientX >= bounds.left &&
          moveEvent.clientX <= bounds.right &&
          moveEvent.clientY >= bounds.top &&
          moveEvent.clientY <= bounds.bottom
      })

      if (!targetCell) return

      const bounds = targetCell.getBoundingClientRect()
      const x = Math.max(0, Math.min(MAX_COORDINATE, Math.round(
        ((moveEvent.clientX - drag.offsetX - bounds.left) / bounds.width) * GRID_SIZE,
      )))
      const y = Math.max(0, Math.min(MAX_COORDINATE, Math.round(
        ((moveEvent.clientY - drag.offsetY - bounds.top) / bounds.height) * GRID_SIZE,
      )))
      const row = Number(targetCell.dataset.row)
      const column = Number(targetCell.dataset.column)
      const now = new Date()
      const dueDate = row !== drag.row || y !== drag.y ? dueDateFromY(row, y, now) : null
      drag.row = row
      drag.y = y
      setCurrentTime(now.getTime())

      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? { ...item, x, y, row, column, dueDate: dueDate ?? item.dueDate }
            : item,
        ),
      )
    }

    const moveTask = (moveEvent) => {
      if (activeDrag.current !== drag) return
      if (dragFrame.current) cancelAnimationFrame(dragFrame.current)
      dragFrame.current = requestAnimationFrame(() => {
        dragFrame.current = null
        applyTaskMove(moveEvent)
      })
    }

    const stopTaskDrag = (stopEvent) => {
      if (dragFrame.current) {
        cancelAnimationFrame(dragFrame.current)
        dragFrame.current = null
        if (stopEvent.type === 'pointerup') applyTaskMove(stopEvent)
      }
      activeDrag.current = null
      setDraggingId(null)
      window.removeEventListener('pointermove', moveTask)
      window.removeEventListener('pointerup', stopTaskDrag)
      window.removeEventListener('pointercancel', stopTaskDrag)
    }

    window.addEventListener('pointermove', moveTask)
    window.addEventListener('pointerup', stopTaskDrag)
    window.addEventListener('pointercancel', stopTaskDrag)
  }

  function exportTasks() {
    const blob = new Blob([JSON.stringify({ version: 1, tasks }, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'proteros-tasks.json'
    link.click()
    URL.revokeObjectURL(url)
    setMessage('Your task list was exported.')
  }

  async function importTasks(event) {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const parsed = JSON.parse(await file.text())
      const importedRecords = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? parsed.tasks
          : null

      if (!Array.isArray(importedRecords)) {
        throw new Error('The JSON file must contain a tasks array.')
      }

      const usedIds = new Set()
      const normalizedTasks = []
      let skippedTasks = 0

      importedRecords.forEach((record) => {
        const normalizedTask = normalizeImportedTask(record, usedIds)
        if (normalizedTask) normalizedTasks.push(normalizedTask)
        else skippedTasks += 1
      })

      if (normalizedTasks.length === 0) {
        throw new Error('The JSON file does not contain any valid tasks.')
      }

      setTasks(normalizedTasks)
      setImportMessage(
        skippedTasks > 0
          ? `Imported ${normalizedTasks.length} tasks; skipped ${skippedTasks} invalid tasks.`
          : `Imported ${normalizedTasks.length} tasks.`,
      )
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'The JSON file could not be imported.')
    } finally {
      event.target.value = ''
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Proteros home">
          <LogoMark />
          <span>PROTEROS</span>
        </a>
        <nav className="nav-actions" aria-label="Primary navigation">
          <a href="#matrix">Matrix</a>
          <a href="#about">About</a>
        </nav>
      </header>

      <main className="page">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">Priority dashboard</p>
            <h1>Perfect Prioritization</h1>
            <p className="intro">
              A clearer way to sort your work across urgency and importance.
              Put every task in its place, then get the most balanced order of execution.
            </p>
            <div className="stats">
              <div><span>Total tasks</span><strong>{tasks.length}</strong></div>
              <div><span>Urgent tasks</span><strong>{urgentCount}</strong></div>
              <div className="data-location">
                <div><span>Where Your Data is</span><strong className="saved">Saved locally on Browser</strong></div>
                <div className="data-actions">
                  <input
                    ref={importInput}
                    className="visually-hidden"
                    type="file"
                    accept="application/json,.json"
                    onChange={importTasks}
                  />
                  <button className="export-button" type="button" onClick={() => importInput.current?.click()}>Import (JSON)</button>
                  <button className="export-button" type="button" onClick={exportTasks}>Export (JSON)</button>
                </div>
              </div>
            </div>
            {importMessage && <p className="import-message" role="status">{importMessage}</p>}
          </div>
        </section>

        <div className="priority-dashboard">
        <section className="board-panel" id="matrix" aria-labelledby="matrix-title">
          <div className="board-heading">
            <div>
              <h2 id="matrix-title">Advanced Eisenhower Matrix</h2>
            </div>
          </div>
          <div className="matrix-content">
            <div className="matrix-shell">
              <div className="matrix-axis matrix-axis-importance" aria-label="Importance">
                <span className="matrix-axis-arrow" aria-hidden="true">←</span>
                <strong>Importance</strong>
              </div>
              <div className="matrix-axis matrix-axis-urgency" aria-label="Urgency">
                <span className="matrix-axis-arrow" aria-hidden="true">↑</span>
                <strong>Urgency</strong>
              </div>
              <div className="matrix">
                <div className="matrix-corner" />
                {columns.map((column) => <div className="column-label" key={column.name}><span>{column.short}</span><strong>{column.name.replace('', '')}</strong></div>)}
                {rows.map((row, rowIndex) => (
                  <div className="matrix-row" key={row.name}>
                    <div className="row-label">
                      <strong>{row.name}</strong>
                      <div
                        className="urgency-timescale"
                        style={{ '--timeframe-count': row.timeframes.length }}
                        aria-label="Urgency time frame"
                      >
                        {row.timeframes.map((timeframe) => (
                          <span key={timeframe}>{timeframe}</span>
                        ))}
                      </div>
                    </div>
                    {columns.map((column, columnIndex) => {
                      const cellTasks = positionedTasks.filter((task) => task.row === rowIndex && task.column === columnIndex)
                      return (
                        <div
                          className={`matrix-cell cell-${rowIndex}-${columnIndex}`}
                          key={column.name}
                          data-row={rowIndex}
                          data-column={columnIndex}
                          style={rowIndex === 0 && columnIndex === 0
                            ? { '--eisenhower-grid': `url("${eisenhowerMatrixSquare}")` }
                            : undefined}
                          onDoubleClick={(event) => openCaptureModal(event, rowIndex, columnIndex)}
                        >
                          {rowIndex === 0 && columnIndex === 0 && (
                            <svg
                              className="matrix-ellipse-guides"
                              viewBox={`0 0 ${GRID_SIZE} ${GRID_SIZE}`}
                              aria-hidden="true"
                            >
                              {ELLIPSE_VERTICAL_RADII.map((radius) => (
                                <ellipse
                                  key={radius}
                                  cx={GRID_SIZE}
                                  cy={GRID_SIZE}
                                  rx={radius * ELLIPSE_ASPECT_RATIO}
                                  ry={radius}
                                  vectorEffect="non-scaling-stroke"
                                />
                              ))}
                            </svg>
                          )}
                          {cellTasks.map((task) => (
                            <div key={task.id}>
                              <span
                                className="task-anchor"
                                style={{
                                  '--task-color': task.color,
                                  '--task-x': `${(task.x / GRID_SIZE) * 100}%`,
                                  '--task-y': `${(task.y / GRID_SIZE) * 100}%`,
                                }}
                                aria-hidden="true"
                              >
                              </span>
                              <article
                                className={`task-card${draggingId === task.id ? ' is-dragging' : ''}`}
                                style={{
                                  '--task-color': task.color,
                                  '--task-x': `${(task.x / GRID_SIZE) * 100}%`,
                                  '--task-y': `${(task.y / GRID_SIZE) * 100}%`,
                                }}
                                onPointerDown={(event) => startTaskDrag(event, task)}
                                onDoubleClick={(event) => event.stopPropagation()}
                                title="Drag task on the matrix"
                              >
                                <h3>{task.title}</h3>
                                <button
                                  className="edit-link"
                                  type="button"
                                  onPointerDown={(event) => event.stopPropagation()}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    editTask(task)
                                  }}
                                  aria-label={`Edit ${task.title}`}
                                  title={`Edit ${task.title}`}
                                >
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M4 20h4l10.7-10.7a2 2 0 0 0-4-4L4 16v4Zm12.7-13.3 2.6 2.6" />
                                  </svg>
                                </button>
                              </article>
                            </div>
                          ))}
                          {cellTasks.length === 0 && <span className="empty-cell">Double Click to add task</span>}
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <aside className="completion-list" aria-labelledby="completion-title">
              <div className="completion-heading">
                <p className="eyebrow">Priority sequence</p>
                <h3 id="completion-title">Task completion order</h3>
              </div>
              {completionSections.map((section) => {
                const taskItems = section.items.filter((item) => item.type === 'task')
                if (taskItems.length === 0) return null
                return (
                  <section className="completion-section" key={section.label}>
                    <h4>{section.label}</h4>
                    <ol>
                      {section.items.map((item) => {
                        if (item.type === 'separator') {
                          return <li className="completion-band-separator" key={item.key} aria-label={`Priority band ${item.band}`} />
                        }
                        const task = item.task
                        return (
                          <li className="completion-task" key={item.key}>
                            <button type="button" onClick={() => editTask(task)}>
                              <span className="completion-dot" style={{ backgroundColor: task.color || '#78d5ff' }} />
                              <span>{task.title}</span>
                            </button>
                          </li>
                        )
                      })}
                    </ol>
                  </section>
                )
              })}
              {positionedTasks.length === 0 && <p className="completion-empty">No open tasks.</p>}
        </aside>
        </div>

        <section className="board-panel completed-panel" aria-labelledby="completed-title">
          <h2 id="completed-title">Completed tasks</h2>
          {completedTasks.length === 0 ? (
            <p className="completion-empty">No completed tasks yet.</p>
          ) : (
            <ul className="completed-tasks">
              {completedTasks.map((task) => (
                <li key={task.id}>
                  <button type="button" className="text-button" onClick={() => editTask(task)}>{task.title}</button>
                  <time dateTime={task.completedAt}>{new Date(task.completedAt).toLocaleDateString()}</time>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="about-strip" id="about">
          <p className="eyebrow">About Proteros</p>
          <p>We took the Eisenhower matrix, expanded it, and balanced urgency with importance via an ellyptic curve. So Urgency is valued more and more as it approaches deadlines</p>
        </section>
      </main>

      {captureModal && (
        <div
          className="capture-modal"
          style={{ left: captureModal.left, top: captureModal.top }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-form-title"
        >
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Task capture</p>
              <h2 id="task-form-title">{editingId ? 'Edit task' : 'Add a task'}</h2>
            </div>
            <button className="modal-close" type="button" onClick={resetForm} aria-label="Close task capture">×</button>
          </div>
          <form onSubmit={submitTask}>
            <label>
              Title
              <input name="title" value={form.title} onChange={updateField} placeholder="What needs your attention?" maxLength="120" autoFocus />
            </label>
            <label>
              Notes
              <textarea name="notes" value={form.notes} onChange={updateField} placeholder="Context, links, or next steps" rows="2" />
            </label>
            <div className="form-grid">
              <label>Priority
                <select name="column" value={form.column} onChange={updateField}>
                  {columns.map((column, index) => <option value={index} key={column.name}>{column.name}</option>)}
                </select>
              </label>
              <label>Urgency
                <select name="row" value={form.row} onChange={updateField}>
                  {rows.map((row, index) => <option value={index} key={row.name}>{row.name}</option>)}
                </select>
              </label>
            </div>
            <div className="form-grid">
              <label>Due date
                <input name="dueDate" type="datetime-local" value={form.dueDate} onChange={updateField} />
              </label>
              <label>Color
                <input className="color-input" name="color" type="color" value={form.color} onChange={updateField} />
              </label>
            </div>
            <p className="coordinate-readout">Coordinates: X {form.x} / Y {form.y}</p>
            {editingId && (
              <label className="task-completed-field">
                <input
                  type="checkbox"
                  checked={form.completed}
                  onChange={(event) => setForm({ ...form, completed: event.target.checked })}
                />
                Completed
              </label>
            )}
            <div className="form-actions">
              <button className="primary-button" type="submit">{editingId ? 'Update task' : 'Add task'}</button>
              <button className="secondary-button" type="button" onClick={resetForm}>Cancel</button>
              {editingId && (
                <button className="delete-button" type="button" onClick={() => deleteTask(editingId)}>Delete</button>
              )}
            </div>
            {message && <p className="form-message" role="status">{message}</p>}
          </form>
        </div>
      )}

      <footer>
        PROTEROS
        <a className="contribute-link" href="https://github.com/JohnS333/proteros">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          Contribute
        </a>
      </footer>
    </div>
  )
}

export default App
