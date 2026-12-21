// נושאים לדיון: שורה ברשימה וטופס הוספה/עריכה
import { esc, el, toast, openModal, confirmDialog, avatar } from './ui.js';
import { state, committeeById, memberById } from './store.js';
import { parseKey, fmtDayLong } from './hebrew.js';
import {
  saveTopic, setDiscussed, deleteTopic, isDiscussed, canDeleteTopic, upcomingMeetings, meetingKey, isLeadMeeting
} from './topic-data.js';

// ״מפגש צוות מוביל · יום שלישי, 22 בדצמבר 2026 · 20:30״
export function meetingLabel(title, date, time) {
  return [title, date && fmtDayLong(parseKey(date)), time].filter(Boolean).join(' · ');
}

export function topicRow(t, { showMeeting = false } = {}) {
  const who = memberById(t.createdBy) || { displayName: 'חבר לשעבר', color: '#98a2b3' };
  const com = committeeById(t.committeeId);
  const meta = [
    `<span>${esc(who.displayName)}</span>`,
    com && `<span><i class="dot" style="background:${esc(com.color)}"></i>${esc(com.name)}</span>`,
    showMeeting && t.eventId && `<span>${esc(meetingLabel(t.eventTitle, t.eventDate))}</span>`
  ].filter(Boolean).join('');
  return `
    <div class="task-row topic-row ${isDiscussed(t) ? 'done' : ''}" data-topic="${esc(t.id)}">
      <button class="task-check" data-discussed="${esc(t.id)}"
        aria-label="${isDiscussed(t) ? 'החזרה לרשימה' : 'סימון שדיברנו על זה'}">${isDiscussed(t) ? '✓' : ''}</button>
      <div class="grow">
        <div class="title">${esc(t.title)}</div>
        ${t.description ? `<div class="topic-desc">${esc(t.description)}</div>` : ''}
        <div class="task-meta">${meta}</div>
      </div>
      ${avatar(who, 'xs')}
    </div>`;
}

// לחיצה כפולה מהירה נספרת פעם אחת
const busy = new Set();
export async function toggleDiscussed(id) {
  const t = state.topics.find((x) => x.id === id);
  if (!t || busy.has(id)) return;
  busy.add(id);
  try {
    await setDiscussed(t, !isDiscussed(t));
    if (!isDiscussed(t)) toast('סומן שדיברו על זה ✓', 'success');
  } catch (e) {
    console.error(e);
    toast('השינוי לא נשמר', 'error');
  } finally {
    setTimeout(() => busy.delete(id), 600);
  }
}

/**
 * טופס נושא. meeting = { eventId, date, title } כדי לשייך מראש למפגש מסוים.
 * בלי meeting, נושא חדש משויך כברירת מחדל למפגש הקרוב.
 */
export function openTopicEditor({ topic = null, meeting = undefined } = {}) {
  const isNew = !topic;
  const t = topic || {};
  // קודם מפגשי הצוות המוביל, ואחריהם מפגשים של ועדות
  const options = upcomingMeetings().map((o) => ({
    key: meetingKey(o.event.id, o.date), eventId: o.event.id, date: o.date, title: o.event.title,
    label: meetingLabel(o.event.title, o.date, o.event.startTime), lead: isLeadMeeting(o.event)
  }));
  const lead = options.filter((o) => o.lead).slice(0, 6);
  const others = options.filter((o) => !o.lead).slice(0, 8);
  // מפגש שכבר שויך (או שהגיעו ממנו) ולא ברשימה, למשל אירוע שאינו ישיבה
  const current = !isNew && t.eventId ? { eventId: t.eventId, date: t.eventDate, title: t.eventTitle }
    : meeting || null;
  if (current && ![...lead, ...others].some((o) => o.key === meetingKey(current.eventId, current.date))) {
    const o = { key: meetingKey(current.eventId, current.date), ...current, label: meetingLabel(current.title, current.date) };
    if (isLeadMeeting(current)) lead.unshift(o); else others.unshift(o);
  }
  const all = [...lead, ...others];
  // ברירת מחדל לנושא חדש: המפגש הקרוב של הצוות המוביל
  const selectedKey = current ? meetingKey(current.eventId, current.date)
    : (isNew && meeting === undefined ? (lead[0] || others[0])?.key || '' : '');
  const optList = (list) => list.map((o) => `<option value="${esc(o.key)}" ${o.key === selectedKey ? 'selected' : ''}>${esc(o.label)}</option>`).join('');

  const body = el(`<form class="form" onsubmit="return false">
    <label class="field"><span>על מה רוצים לדבר?</span>
      <input name="title" value="${esc(t.title || '')}" maxlength="120" placeholder="למשל: תקציב לחנוכה" required></label>
    <label class="field"><span>פירוט (לא חובה)</span>
      <textarea name="description" rows="3" maxlength="2000" placeholder="רקע, שאלות, מה צריך להחליט…">${esc(t.description || '')}</textarea></label>
    <label class="field"><span>לאיזה מפגש?</span>
      <select name="meeting">
        ${lead.length ? `<optgroup label="מפגשי הצוות המוביל">${optList(lead)}</optgroup>` : ''}
        ${others.length ? `<optgroup label="מפגשים של ועדות">${optList(others)}</optgroup>` : ''}
        <option value="">עוד לא, רק לרשימה</option>
      </select>
      ${all.length ? '' : '<span class="hint">אין מפגשים בלוח בחודשיים הקרובים. מפגש = אירוע מסוג ״ישיבה״ או ששמו כולל ״צוות מוביל״.</span>'}</label>
    ${state.committees.length ? `<label class="field"><span>ועדה (לא חובה)</span>
      <select name="committeeId">
        <option value="">כללי</option>
        ${state.committees.map((c) => `<option value="${esc(c.id)}" ${c.id === t.committeeId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select></label>` : ''}
  </form>`);

  const actions = [];
  if (!isNew && canDeleteTopic(t)) {
    actions.push({
      label: 'מחיקה', kind: 'danger', onClick: async () => {
        if (!(await confirmDialog(`למחוק את הנושא ״${t.title}״?`, { okLabel: 'מחיקה', danger: true }))) return false;
        await deleteTopic(t.id);
        toast('הנושא נמחק', 'success');
      }
    }, 'spacer');
  }
  actions.push(
    { label: 'ביטול', kind: 'ghost' },
    {
      label: 'שמירה', kind: 'primary', onClick: async () => {
        const f = body.elements;
        const v = (n) => (f.namedItem(n)?.value || '').trim();
        const m = all.find((o) => o.key === v('meeting'));
        const data = {
          title: v('title'),
          description: v('description'),
          committeeId: v('committeeId') || null,
          eventId: m?.eventId || null,
          eventDate: m?.date || null,
          eventTitle: m?.title || null
        };
        if (!data.title) { toast('צריך לכתוב את הנושא', 'error'); return false; }
        await saveTopic(t.id, data);
        toast(isNew ? (m ? 'הנושא נוסף למפגש' : 'הנושא נוסף') : 'נשמר', 'success');
      }
    }
  );
  openModal({ title: isNew ? 'נושא חדש לדיון' : 'עריכת נושא', body, actions });
  setTimeout(() => { if (isNew) body.querySelector('[name=title]').focus(); }, 50);
}
