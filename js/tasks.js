// מסך המשימות: שלי / הכל / לפי חבר, עם סינון לפי מצב וועדה
import { icons } from './icons.js';
import { esc, avatar, toast } from './ui.js';
import { state, subscribe, committeeById } from './store.js';
import { dateKey, addDays, today } from './hebrew.js';
import {
  sortTasks, isDone, isOverdue, isMine, canUpdate, checklistProgress, setStatus, isGeneral, isPending
} from './task-data.js';
import { openTaskEditor, openTaskDetails, dueLabel, assigneesHtml } from './task-ui.js';

const VIEWS = [['mine', 'שלי'], ['all', 'הכל'], ['member', 'לפי חבר']];
const STATUS_FILTERS = [['open', 'לא הושלמו'], ['done', 'הושלמו'], ['any', 'הכל']];

let view = sessionStorage.getItem('tasks.view') || 'mine';
let statusFilter = sessionStorage.getItem('tasks.status') || 'open';
let committeeFilter = sessionStorage.getItem('tasks.committee') || '';

function save() {
  sessionStorage.setItem('tasks.view', view);
  sessionStorage.setItem('tasks.status', statusFilter);
  sessionStorage.setItem('tasks.committee', committeeFilter);
}

export function taskRow(t) {
  const com = committeeById(t.committeeId);
  const p = checklistProgress(t);
  const editable = canUpdate(t);
  const meta = [
    t.dueDate && `<span class="${isOverdue(t) ? 'overdue' : ''}">${icons.clock}${esc(dueLabel(t))}</span>`,
    p.total && `<span>☑ ${p.done}/${p.total}</span>`,
    com && `<span><i class="dot" style="background:${esc(com.color)}"></i>${esc(com.name)}</span>`,
    isGeneral(t) && '<span class="general">כללית</span>'
  ].filter(Boolean).join('');
  return `
    <div class="task-row ${isDone(t) ? 'done' : ''} ${isOverdue(t) ? 'is-overdue' : ''}" data-task="${esc(t.id)}">
      <button class="task-check" data-toggle="${esc(t.id)}" ${editable ? '' : 'disabled'}
        aria-label="${isDone(t) ? 'סימון כלא הושלמה' : 'סימון כהושלמה'}">${isDone(t) ? '✓' : ''}</button>
      <div class="grow">
        <div class="title">${t.priority === 'high' ? '<span class="prio" title="דחוף">!</span> ' : ''}${esc(t.title)}${t.status === 'doing' ? ' <span class="badge primary">בטיפול</span>' : ''}</div>
        ${meta ? `<div class="task-meta">${meta}</div>` : ''}
      </div>
      ${assigneesHtml(t)}
    </div>`;
}

const list = (tasks, empty) =>
  `<div class="card task-list">${tasks.map(taskRow).join('') || `<div class="empty">${empty}</div>`}</div>`;

// חלוקה לקבוצות לפי זמן
function byTime(tasks) {
  const t0 = dateKey(today());
  const week = dateKey(addDays(today(), 7));
  const groups = [
    ['באיחור', tasks.filter((t) => isOverdue(t)), 'danger'],
    ['היום ובשבוע הקרוב', tasks.filter((t) => !isDone(t) && t.dueDate && t.dueDate >= t0 && t.dueDate <= week)],
    ['בהמשך', tasks.filter((t) => !isDone(t) && t.dueDate && t.dueDate > week)],
    ['בלי תאריך', tasks.filter((t) => !isDone(t) && !t.dueDate)],
    ['הושלמו', tasks.filter(isDone)]
  ];
  return groups.filter(([, items]) => items.length).map(([title, items, kind]) => `
    <section class="section">
      <div class="section-head"><h2 class="${kind === 'danger' ? 'text-danger' : ''}">${title} (${items.length})</h2></div>
      ${list(items)}
    </section>`).join('');
}

function render(container) {
  save();
  if (committeeFilter && !committeeById(committeeFilter)) committeeFilter = '';
  let tasks = state.tasks;
  if (statusFilter === 'open') tasks = tasks.filter((t) => !isDone(t));
  if (statusFilter === 'done') tasks = tasks.filter(isDone);
  if (committeeFilter) tasks = tasks.filter((t) => t.committeeId === committeeFilter);
  tasks = sortTasks(tasks);

  let content;
  if (!state.tasksLoaded) {
    content = '<div class="empty">טוען…</div>';
  } else if (view === 'mine') {
    const mine = tasks.filter(isMine);
    const general = tasks.filter((t) => isGeneral(t) && !isDone(t));
    content = (mine.length ? byTime(mine) : `<div class="card"><div class="empty">${
      statusFilter === 'done' ? 'עוד לא השלמת משימות.' : 'אין לך משימות פתוחות. 🎉'}</div></div>`)
      + (general.length && statusFilter !== 'done' ? `
      <section class="section">
        <div class="section-head"><h2>משימות כלליות, מחכות למישהו שייקח (${general.length})</h2></div>
        ${list(general)}
      </section>` : '');
  } else if (view === 'all') {
    content = tasks.length ? byTime(tasks) : `<div class="card"><div class="empty">אין משימות${statusFilter === 'open' ? ' פתוחות' : ''}.</div></div>`;
  } else {
    const sections = state.members.filter((m) => m.active !== false).map((m) => {
      const items = tasks.filter((t) => (t.assignees || []).includes(m.id));
      const late = items.filter(isOverdue).length;
      return `
        <section class="section">
          <div class="section-head member-head">
            ${avatar(m, 'xs')}<h2>${esc(m.displayName)} (${items.length})</h2>
            ${late ? `<span class="badge danger">${late} באיחור</span>` : ''}
            <button class="icon-btn sm" data-add-for="${esc(m.id)}" aria-label="משימה חדשה ל${esc(m.displayName)}">${icons.plus}</button>
          </div>
          ${list(items, 'אין משימות.')}
        </section>`;
    });
    // מי שעוד לא הצטרף: קבוצה לכל שם
    const pending = new Map();
    tasks.filter(isPending).forEach((t) => {
      if (!pending.has(t.pendingFor)) pending.set(t.pendingFor, []);
      pending.get(t.pendingFor).push(t);
    });
    [...pending.entries()].sort((a, b) => a[0].localeCompare(b[0], 'he')).forEach(([name, items]) => sections.push(`
      <section class="section">
        <div class="section-head member-head">
          <span class="pending-pill">${esc(name)}</span><h2>(${items.length}) <span class="muted small">עוד לא הצטרף</span></h2>
        </div>
        ${list(items)}
      </section>`));
    const general = tasks.filter(isGeneral);
    sections.push(`
      <section class="section">
        <div class="section-head"><h2>כלליות, בלי אחראי (${general.length})</h2></div>
        ${list(general, 'אין.')}
      </section>`);
    content = sections.join('');
  }

  container.innerHTML = `
    <div class="cal-toolbar">
      <div class="segmented cal-views">
        ${VIEWS.map(([v, l]) => `<button data-view="${v}" class="${v === view ? 'active' : ''}">${l}</button>`).join('')}
      </div>
    </div>
    <div class="task-filters">
      <select data-filter="status" aria-label="סינון לפי מצב">
        ${STATUS_FILTERS.map(([v, l]) => `<option value="${v}" ${v === statusFilter ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      ${state.committees.length ? `
      <select data-filter="committee" aria-label="סינון לפי ועדה">
        <option value="">כל הוועדות</option>
        ${state.committees.map((c) => `<option value="${esc(c.id)}" ${c.id === committeeFilter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>` : ''}
    </div>
    ${content}`;
}

// לחיצה כפולה מהירה נספרת פעם אחת
const busy = new Set();
export async function toggleDone(id) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t || !canUpdate(t) || busy.has(id)) return;
  busy.add(id);
  try {
    await setStatus(t, isDone(t) ? 'open' : 'done');
    if (!isDone(t)) toast('המשימה הושלמה ✓', 'success');
  } catch (e) {
    console.error(e);
    toast('השינוי לא נשמר', 'error');
  } finally {
    setTimeout(() => busy.delete(id), 600);
  }
}

export function mount(container, { setTitle }) {
  setTitle('משימות');

  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.setAttribute('aria-label', 'משימה חדשה');
  fab.innerHTML = icons.plus;
  fab.addEventListener('click', () => openTaskEditor({
    assignee: view === 'mine' ? state.me.id : undefined,
    committeeId: committeeFilter || undefined
  }));
  document.body.append(fab);

  container.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { view = v.dataset.view; render(container); return; }
    const forM = e.target.closest('[data-add-for]');
    if (forM) { openTaskEditor({ assignee: forM.dataset.addFor }); return; }
    const tg = e.target.closest('[data-toggle]');
    if (tg) { toggleDone(tg.dataset.toggle); return; }
    const row = e.target.closest('[data-task]');
    if (row) openTaskDetails(row.dataset.task);
  });
  container.addEventListener('change', (e) => {
    const f = e.target.closest('[data-filter]');
    if (!f) return;
    if (f.dataset.filter === 'status') statusFilter = f.value;
    else committeeFilter = f.value;
    render(container);
  });

  const unsub = subscribe(() => render(container));
  render(container);
  return () => { unsub(); fab.remove(); };
}
