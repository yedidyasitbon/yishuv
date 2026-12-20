// חלונות של משימה: טופס יצירה/עריכה ומסך פרטים (צ׳קליסט, סטטוס, תגובות)
import { icons } from './icons.js';
import { esc, el, toast, openModal, confirmDialog, avatar } from './ui.js';
import { state, subscribe, committeeById, memberById, memberName, memberCommittees } from './store.js';
import { dateKey, parseKey, addDays, today, fmtDayMonth, fmtDayLong, hebShort } from './hebrew.js';
import {
  PRIORITY, TASK_STATUS, saveTask, setStatus, setChecklist, deleteTask,
  isOverdue, isDone, canUpdate, canDelete, checklistProgress, newItemId, isPending
} from './task-data.js';
import { commentsBlock } from './comments.js';
import { openEventDetails } from './event-ui.js';

const opt = (value, label, selected) =>
  `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;

// סוגר את החלון העליון ופותח אחר אחריו (בלי חלונות אחד על השני)
export function switchModal(open) {
  const overlays = document.querySelectorAll('.modal-overlay');
  overlays[overlays.length - 1]?.querySelector('[data-close]')?.click();
  setTimeout(open, 170);
}

// ״היום״, ״מחר״, ״באיחור 3 ימים״, או תאריך
export function dueLabel(t) {
  if (!t.dueDate) return '';
  const diff = Math.round((parseKey(t.dueDate) - today()) / 86400000);
  if (!isDone(t) && diff < 0) return diff === -1 ? 'באיחור של יום' : `באיחור ${-diff} ימים`;
  if (diff === 0) return 'היום';
  if (diff === 1) return 'מחר';
  return fmtDayMonth(parseKey(t.dueDate));
}

export function assigneesHtml(t, max = 3) {
  const list = (t.assignees || []).map((uid) => memberById(uid) || { displayName: 'חבר לשעבר', color: '#98a2b3' });
  if (!list.length && isPending(t)) return `<span class="pending-pill" title="עוד לא הצטרף לאפליקציה">${esc(t.pendingFor)}</span>`;
  if (!list.length) return '';
  return `<span class="avatars">${list.slice(0, max).map((m) => avatar(m, 'xs')).join('')}${
    list.length > max ? `<span class="more">+${list.length - max}</span>` : ''}</span>`;
}

// ===== טופס משימה =====
export function openTaskEditor({ task = null, eventId = null, date = null, committeeId, assignee } = {}) {
  const t = task || {};
  const isNew = !task;
  const me = state.me;
  const selected = new Set(t.assignees || (assignee ? [assignee] : []));
  const linkedEventId = t.eventId ?? eventId;
  const linkedEvent = linkedEventId ? state.events.get(linkedEventId) : null;
  const com = isNew ? (committeeId !== undefined ? committeeId : (memberCommittees(me)[0]?.id || null)) : t.committeeId;
  const due = t.dueDate ?? (date ? dateKey(date) : '');
  let priority = t.priority || 'normal';

  const body = el(`<form class="form task-form" novalidate>
    <label class="field"><span>מה צריך לעשות?</span>
      <input name="title" maxlength="120" value="${esc(t.title || '')}" placeholder="למשל: להזמין כיבוד לערב"></label>

    <div class="field"><span>אחראים <span class="muted small">(בלי אחראי = משימה כללית שכל אחד יכול לקחת)</span></span>
      <div class="pick-list">
        ${state.members.filter((m) => m.active !== false || selected.has(m.id)).map((m) => `
          <label class="pick ${selected.has(m.id) ? 'on' : ''}">
            <input type="checkbox" value="${esc(m.id)}" ${selected.has(m.id) ? 'checked' : ''}>
            ${avatar(m, 'xs')}<span>${esc(m.displayName)}${m.id === me.id ? ' (אני)' : ''}</span>
          </label>`).join('')}
      </div>
    </div>

    <label class="field"><span>או: שם של מי שעוד לא הצטרף <span class="muted small">(המשימה תעבור אליו כשיאושר)</span></span>
      <input name="pendingFor" maxlength="40" value="${esc(selected.size ? '' : (t.pendingFor || ''))}" placeholder="למשל: מישל בנגייב"></label>

    <div class="row-2">
      <label class="field"><span>תאריך יעד</span>
        <input type="date" name="dueDate" value="${esc(due)}"></label>
      <label class="field"><span>ועדה</span>
        <select name="committeeId">
          ${opt('', 'ללא ועדה', !com)}
          ${state.committees.map((c) => opt(c.id, c.name, c.id === com)).join('')}
        </select></label>
    </div>

    <div class="field"><span>דחיפות</span>
      <div class="segmented" data-group="priority">
        ${['low', 'normal', 'high'].map((p) => `<button type="button" data-value="${p}" class="${p === priority ? 'active' : ''}">${PRIORITY[p]}</button>`).join('')}
      </div>
    </div>

    <label class="field"><span>פירוט</span>
      <textarea name="description" maxlength="4000" placeholder="פרטים, טלפונים, מה כבר נעשה...">${esc(t.description || '')}</textarea></label>

    ${linkedEventId ? `
    <div class="linked-event" data-linked>
      ${icons.calendar}
      <div class="grow">קשורה לאירוע: <b>${esc(linkedEvent?.title || 'אירוע')}</b></div>
      <button type="button" class="link-btn" data-unlink>הסרת הקישור</button>
    </div>` : ''}
  </form>`);

  let keepEvent = !!linkedEventId;
  body.querySelector('[data-unlink]')?.addEventListener('click', () => {
    keepEvent = false;
    body.querySelector('[data-linked]').remove();
  });
  body.querySelector('.pick-list').addEventListener('change', (e) => {
    const cb = e.target;
    cb.closest('.pick').classList.toggle('on', cb.checked);
    if (cb.checked) selected.add(cb.value); else selected.delete(cb.value);
  });
  body.querySelector('[data-group="priority"]').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    priority = b.dataset.value;
    body.querySelectorAll('[data-group="priority"] button').forEach((x) => x.classList.toggle('active', x === b));
  });

  openModal({
    title: isNew ? 'משימה חדשה' : 'עריכת משימה',
    body,
    actions: [
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async () => {
          const f = body.elements;
          const v = (n) => f.namedItem(n).value.trim();
          const data = {
            title: v('title'),
            description: v('description'),
            assignees: [...selected],
            pendingFor: selected.size ? null : (v('pendingFor') || null),
            dueDate: v('dueDate') || null,
            committeeId: v('committeeId') || null,
            priority,
            eventId: keepEvent ? linkedEventId : null
          };
          if (!data.title) { toast('צריך לכתוב מה המשימה', 'error'); return false; }
          await saveTask(t.id, data);
          toast(isNew ? 'המשימה נוספה' : 'נשמר', 'success');
        }
      }
    ]
  });
}

// ===== פרטי משימה =====
export function openTaskDetails(taskOrId) {
  const id = typeof taskOrId === 'string' ? taskOrId : taskOrId.id;
  const current = () => state.tasks.find((x) => x.id === id);
  if (!current()) return;

  const body = el(`<div class="task-details">
    <div class="td-main"></div>
    <div class="checklist-wrap">
      <div class="section-head"><h2 data-cl-title>צ׳קליסט</h2></div>
      <div class="checklist"></div>
      <form class="cl-add" hidden>
        <input name="item" maxlength="200" placeholder="הוספת שלב…">
        <button class="btn btn-sm btn-outline" type="submit">${icons.plus}</button>
      </form>
    </div>
  </div>`);
  const main = body.querySelector('.td-main');
  const listEl = body.querySelector('.checklist');
  const addForm = body.querySelector('.cl-add');

  const render = () => {
    const t = current();
    if (!t) { main.innerHTML = '<div class="empty">המשימה נמחקה.</div>'; listEl.innerHTML = ''; addForm.hidden = true; return; }
    const editable = canUpdate(t);
    const com = committeeById(t.committeeId);
    const ev = t.eventId ? state.events.get(t.eventId) : null;
    const assignees = (t.assignees || []);
    main.innerHTML = `
      <div class="ev-tags">
        ${isOverdue(t) ? '<span class="badge danger">באיחור</span>' : ''}
        ${t.priority === 'high' ? '<span class="badge warning">דחוף</span>' : ''}
        ${com ? `<span class="badge" style="background:color-mix(in srgb, ${esc(com.color)} 18%, transparent);color:var(--text)">${esc(com.name)}</span>` : ''}
        ${!assignees.length && !isPending(t) ? '<span class="badge primary">משימה כללית</span>' : ''}
      </div>
      <h3 class="td-title ${isDone(t) ? 'done' : ''}">${esc(t.title)}</h3>

      <div class="segmented td-status ${editable ? '' : 'readonly'}">
        ${Object.entries(TASK_STATUS).map(([k, l]) => `<button type="button" data-status="${k}" class="${k === (t.status || 'open') ? 'active' : ''}" ${editable ? '' : 'disabled'}>${l}</button>`).join('')}
      </div>

      <div class="ev-rows">
        ${t.dueDate ? `<div class="ev-row ${isOverdue(t) ? 'overdue' : ''}">${icons.clock}<div>
          <div>${esc(fmtDayLong(parseKey(t.dueDate)))}</div>
          <div class="small ${isOverdue(t) ? '' : 'muted'}">${esc(hebShort(parseKey(t.dueDate)))} · ${esc(dueLabel(t))}</div></div></div>` : ''}
        <div class="ev-row">${icons.users}<div>${assignees.length
          ? assignees.map((uid) => esc(memberName(uid))).join(', ')
          : isPending(t) ? `${esc(t.pendingFor)} <span class="muted small">(עוד לא הצטרף; המשימה תעבור אליו כשיאושר)</span>`
          : 'אין אחראי. כל אחד יכול לקחת.'}</div></div>
        ${t.eventId ? `<div class="ev-row">${icons.calendar}<div>${ev
          ? `<button type="button" class="link-btn strong" data-open-event>${esc(ev.title)}</button>`
          : '<span class="muted">קשורה לאירוע</span>'}</div></div>` : ''}
        ${t.description ? `<div class="ev-desc">${esc(t.description)}</div>` : ''}
        <div class="muted small">נוצרה על ידי ${esc(memberName(t.createdBy))}</div>
        ${editable && assignees.length === 0 && !isPending(t) ? `<button type="button" class="btn btn-sm btn-outline" data-take>אני לוקח את זה</button>` : ''}
      </div>`;

    const items = t.checklist || [];
    const p = checklistProgress(t);
    body.querySelector('[data-cl-title]').textContent = p.total ? `צ׳קליסט (${p.done}/${p.total})` : 'צ׳קליסט';
    listEl.innerHTML = items.map((i) => `
      <div class="cl-item ${i.done ? 'done' : ''}">
        <label class="check"><input type="checkbox" data-item="${esc(i.id)}" ${i.done ? 'checked' : ''} ${editable ? '' : 'disabled'}>
          <span>${esc(i.text)}</span></label>
        ${editable ? `<button type="button" class="icon-btn sm" data-remove="${esc(i.id)}" aria-label="הסרה">${icons.close}</button>` : ''}
      </div>`).join('') || (editable ? '' : '<div class="muted small">אין שלבים.</div>');
    addForm.hidden = !editable;
    body.querySelector('.checklist-wrap').hidden = !editable && !items.length;
  };

  const run = async (fn) => { try { await fn(); } catch (e) { console.error(e); toast('השינוי לא נשמר', 'error'); } };

  body.addEventListener('click', (e) => {
    const t = current();
    if (!t) return;
    const st = e.target.closest('[data-status]');
    if (st && !st.disabled && st.dataset.status !== t.status) {
      run(() => setStatus(t, st.dataset.status));
      if (st.dataset.status === 'done') toast('כל הכבוד! המשימה הושלמה', 'success');
      return;
    }
    if (e.target.closest('[data-take]')) {
      run(() => saveTask(t.id, { assignees: [state.me.id], status: t.status === 'open' ? 'doing' : t.status }));
      return;
    }
    if (e.target.closest('[data-open-event]')) {
      const ev = state.events.get(t.eventId);
      if (ev) switchModal(() => openEventDetails(ev));
      return;
    }
    const rm = e.target.closest('[data-remove]');
    if (rm) run(() => setChecklist(t, (t.checklist || []).filter((i) => i.id !== rm.dataset.remove)));
  });
  listEl.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-item]');
    const t = current();
    if (!cb || !t) return;
    run(() => setChecklist(t, (t.checklist || []).map((i) => (i.id === cb.dataset.item ? { ...i, done: cb.checked } : i))));
  });
  addForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = addForm.elements.namedItem('item');
    const text = input.value.trim();
    const t = current();
    if (!text || !t) return;
    input.value = '';
    run(() => setChecklist(t, [...(t.checklist || []), { id: newItemId(), text, done: false }]));
  });
  // Enter בשדה הצ׳קליסט מוסיף שלב (ולא לוחץ על הכפתור הראשי של החלון)
  addForm.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.stopPropagation(); });

  const comments = commentsBlock(['tasks', id], {
    activity: () => { const t = current() || {}; return { title: t.title, owner: t.createdBy, forUids: t.assignees }; }
  });
  body.append(comments.el);

  const unsub = subscribe(render);
  render();

  const t = current();
  const actions = [];
  if (canDelete(t)) {
    actions.push({
      label: 'מחיקה', kind: 'danger', onClick: async () => {
        if (!(await confirmDialog(`למחוק את המשימה ״${t.title}״?`, { okLabel: 'מחיקה', danger: true }))) return false;
        await deleteTask(id);
        toast('המשימה נמחקה', 'success');
      }
    });
  }
  actions.push('spacer');
  if (canUpdate(t)) {
    actions.push({ label: 'עריכה', kind: 'primary', onClick: () => { setTimeout(() => openTaskEditor({ task: current() }), 160); } });
  } else {
    actions.push({ label: 'סגירה', kind: 'ghost' });
  }

  openModal({ title: 'משימה', body, actions }).then(() => { unsub(); comments.stop(); });
}
