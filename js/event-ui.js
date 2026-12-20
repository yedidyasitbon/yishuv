// חלונות של אירוע: טופס יצירה/עריכה (כולל בחירת תאריך עברי) ומסך פרטים עם תגובות
import { icons } from './icons.js';
import { esc, el, toast, openModal, confirmDialog } from './ui.js';
import { state, committeeById, memberById } from './store.js';
import {
  HDate, months, gematriya, dateKey, parseKey, addDays,
  fmtDayLong, hebFull, hebMonthName
} from './hebrew.js';
import {
  CATEGORIES, RECURRENCE, STATUS, findConflicts, saveEvent, deleteEvent, cancelOccurrence,
  occurrences, timeLabel, locationLabel, recurrenceLabel, eventColor, canEdit, spanOf
} from './events.js';
import { commentsBlock } from './comments.js';

const opt = (value, label, selected) =>
  `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;

// ===== בחירת תאריך עברי =====
// סדר החודשים בשנה העברית: תשרי ... אלול (עם אדר א׳ ואדר ב׳ בשנה מעוברת)
function hebMonthsOf(year) {
  const list = [months.TISHREI, months.CHESHVAN, months.KISLEV, months.TEVET, months.SHVAT, months.ADAR_I];
  if (HDate.isLeapYear(year)) list.push(months.ADAR_II);
  list.push(months.NISAN, months.IYYAR, months.SIVAN, months.TAMUZ, months.AV, months.ELUL);
  return list;
}

function fillHebrewSelects(form, hd) {
  const y = hd.getFullYear();
  const yearSel = form.elements.namedItem('hy');
  const monthSel = form.elements.namedItem('hm');
  const daySel = form.elements.namedItem('hd');
  yearSel.innerHTML = [y - 1, y, y + 1, y + 2].map((yy) => opt(yy, gematriya(yy), yy === y)).join('');
  monthSel.innerHTML = hebMonthsOf(y)
    .map((m) => opt(m, hebMonthName(new HDate(1, m, y)), m === hd.getMonth())).join('');
  const days = HDate.daysInMonth(hd.getMonth(), y);
  daySel.innerHTML = Array.from({ length: days }, (_, i) => opt(i + 1, gematriya(i + 1), i + 1 === hd.getDate())).join('');
}

// ===== טופס אירוע =====
export function openEventEditor({ event = null, date = null } = {}) {
  const ev = event || {};
  const isNew = !event;
  const startDate = ev.date || dateKey(date || new Date());
  const rec = ev.recurrence || { type: 'none' };
  const me = state.me;

  const body = el(`<form class="form event-form" novalidate>
    <label class="field"><span>כותרת</span>
      <input name="title" maxlength="80" value="${esc(ev.title || '')}" placeholder="למשל: ערב שירה בציבור"></label>

    <div class="row-2">
      <label class="field"><span>ועדה</span>
        <select name="committeeId">
          ${opt('', 'ללא ועדה', !(ev.committeeId ?? me.committeeId))}
          ${state.committees.map((c) => opt(c.id, c.name, c.id === (isNew ? me.committeeId : ev.committeeId))).join('')}
        </select></label>
      <label class="field"><span>סוג</span>
        <select name="category">
          ${Object.entries(CATEGORIES).map(([k, l]) => opt(k, l, k === (ev.category || 'community'))).join('')}
        </select></label>
    </div>

    <div class="field"><span>סטטוס</span>
      <div class="segmented" data-radio="status">
        ${Object.entries(STATUS).map(([k, l]) =>
          `<button type="button" data-value="${k}" class="${k === (ev.status || 'confirmed') ? 'active' : ''}">${l}</button>`).join('')}
      </div>
      <span class="hint">״משוריין״ = תופסים את המועד, הפרטים עוד לא סגורים.</span>
    </div>

    <div class="field">
      <span>תאריך</span>
      <div class="segmented" data-radio="dateMode">
        <button type="button" data-value="greg" class="active">לועזי</button>
        <button type="button" data-value="heb">עברי</button>
      </div>
      <input type="date" name="date" value="${esc(startDate)}" data-mode="greg">
      <div class="heb-picker" data-mode="heb" hidden>
        <select name="hd" aria-label="יום"></select>
        <select name="hm" aria-label="חודש"></select>
        <select name="hy" aria-label="שנה"></select>
      </div>
      <span class="hint" data-date-hint></span>
    </div>

    <label class="check"><input type="checkbox" name="multiDay" ${ev.endDate ? 'checked' : ''}> אירוע של כמה ימים</label>
    <label class="field" data-show="multiDay" ${ev.endDate ? '' : 'hidden'}><span>תאריך סיום</span>
      <input type="date" name="endDate" value="${esc(ev.endDate || '')}"></label>

    <label class="check"><input type="checkbox" name="allDay" ${ev.allDay ? 'checked' : ''}> כל היום</label>
    <div class="row-2" data-show="times" ${ev.allDay ? 'hidden' : ''}>
      <label class="field"><span>שעת התחלה</span><input type="time" name="startTime" value="${esc(ev.startTime || '19:00')}"></label>
      <label class="field"><span>שעת סיום</span><input type="time" name="endTime" value="${esc(ev.endTime || '20:00')}"></label>
    </div>

    <label class="field"><span>מקום</span>
      <select name="locationId">
        ${opt('', 'ללא מקום', !ev.locationId && !ev.locationText)}
        ${state.locations.map((l) => opt(l.id, l.name, l.id === ev.locationId)).join('')}
        ${opt('__other', 'מקום אחר…', !ev.locationId && !!ev.locationText)}
      </select></label>
    <label class="field" data-show="locationText" ${!ev.locationId && ev.locationText ? '' : 'hidden'}><span>איפה?</span>
      <input name="locationText" maxlength="60" value="${esc(ev.locationText || '')}"></label>

    <label class="field"><span>תיאור</span>
      <textarea name="description" maxlength="2000" placeholder="פרטים, מה להביא, איש קשר...">${esc(ev.description || '')}</textarea></label>

    <div class="row-2">
      <label class="field"><span>חוזר</span>
        <select name="recurrence">
          ${Object.entries(RECURRENCE).map(([k, l]) => opt(k, l, k === rec.type)).join('')}
        </select></label>
      <label class="field" data-show="until" ${rec.type === 'none' ? 'hidden' : ''}><span>עד תאריך (לא חובה)</span>
        <input type="date" name="until" value="${esc(rec.until || '')}"></label>
    </div>
  </form>`);

  const f = body.elements;
  const $ = (sel) => body.querySelector(sel);
  const radios = {};
  body.querySelectorAll('[data-radio]').forEach((group) => {
    radios[group.dataset.radio] = group.querySelector('.active')?.dataset.value;
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      group.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      radios[group.dataset.radio] = b.dataset.value;
      if (group.dataset.radio === 'dateMode') syncMode();
    });
  });

  // תאריך: מצב לועזי/עברי, והצגת התאריך המקביל
  const hint = $('[data-date-hint]');
  const gregInput = f.namedItem('date');
  const updateHint = () => {
    if (!gregInput.value) { hint.textContent = ''; return; }
    const d = parseKey(gregInput.value);
    hint.textContent = radios.dateMode === 'heb' ? `= ${fmtDayLong(d)}` : `= ${hebFull(d)}`;
  };
  const syncMode = () => {
    const heb = radios.dateMode === 'heb';
    gregInput.hidden = heb;
    $('.heb-picker').hidden = !heb;
    if (heb && gregInput.value) fillHebrewSelects(body, new HDate(parseKey(gregInput.value)));
    updateHint();
  };
  const fromHebrew = () => {
    const y = Number(f.namedItem('hy').value);
    let m = Number(f.namedItem('hm').value);
    if (!hebMonthsOf(y).includes(m)) m = months.ADAR_I;
    const d = Math.min(Number(f.namedItem('hd').value), HDate.daysInMonth(m, y));
    const hd = new HDate(d, m, y);
    fillHebrewSelects(body, hd); // מעדכן רשימות (מספר ימים / אדר ב׳) לפי השנה והחודש
    gregInput.value = dateKey(hd.greg());
    updateHint();
  };
  ['hd', 'hm', 'hy'].forEach((n) => f.namedItem(n).addEventListener('change', fromHebrew));
  gregInput.addEventListener('change', updateHint);
  updateHint();

  // שדות שמופיעים לפי בחירות אחרות
  const toggle = (name, show) => { $(`[data-show="${name}"]`).hidden = !show; };
  f.namedItem('multiDay').addEventListener('change', (e) => toggle('multiDay', e.target.checked));
  f.namedItem('allDay').addEventListener('change', (e) => toggle('times', !e.target.checked));
  f.namedItem('locationId').addEventListener('change', (e) => toggle('locationText', e.target.value === '__other'));
  f.namedItem('recurrence').addEventListener('change', (e) => toggle('until', e.target.value !== 'none'));

  const collect = () => {
    const v = (n) => f.namedItem(n).value.trim();
    const data = {
      title: v('title'),
      committeeId: v('committeeId') || null,
      category: v('category'),
      status: radios.status,
      date: v('date'),
      endDate: f.namedItem('multiDay').checked && v('endDate') > v('date') ? v('endDate') : null,
      allDay: f.namedItem('allDay').checked,
      startTime: null,
      endTime: null,
      locationId: v('locationId') && v('locationId') !== '__other' ? v('locationId') : null,
      locationText: v('locationId') === '__other' ? v('locationText') : '',
      description: v('description'),
      recurrence: { type: v('recurrence'), until: v('recurrence') !== 'none' && v('until') ? v('until') : null }
    };
    if (!data.allDay) {
      data.startTime = v('startTime') || '19:00';
      data.endTime = v('endTime') || data.startTime;
      if (!data.endDate && data.endTime <= data.startTime) throw new Error('שעת הסיום צריכה להיות אחרי שעת ההתחלה');
    }
    if (data.recurrence.type === 'hebrewYearly') {
      const hd = new HDate(parseKey(data.date));
      data.recurrence.hebDay = hd.getDate();
      data.recurrence.hebMonth = hd.getMonth();
    }
    if (!data.title) throw new Error('צריך למלא כותרת');
    if (!data.date) throw new Error('צריך לבחור תאריך');
    return data;
  };

  openModal({
    title: isNew ? 'אירוע חדש' : 'עריכת אירוע',
    body,
    actions: [
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async () => {
          let data;
          try { data = collect(); } catch (e) { toast(e.message, 'error'); return false; }
          const conflicts = await findConflicts({ ...data, exceptions: ev.exceptions || [] }, ev.id);
          if (conflicts.length && !(await confirmConflicts(conflicts))) return false;
          await saveEvent(ev.id, data);
          toast(isNew ? 'האירוע נוסף' : 'נשמר', 'success');
        }
      }
    ]
  });
}

function confirmConflicts(conflicts) {
  const sameLoc = conflicts.some((c) => c.sameLocation);
  const rows = conflicts.map((c) => {
    const o = c.other;
    const com = committeeById(o.event.committeeId);
    const loc = locationLabel(o.event);
    return `<div class="conflict ${c.sameLocation ? 'same' : ''}">
      <span class="dot" style="background:${esc(eventColor(o.event))}"></span>
      <div class="grow">
        <div class="title">${esc(o.event.title)}${com ? ` <span class="muted">· ${esc(com.name)}</span>` : ''}</div>
        <div class="sub">${esc(fmtDayLong(parseKey(c.date)))} · <bdi dir="ltr">${esc(timeLabel(o))}</bdi>${loc ? ` · ${esc(loc)}` : ''}</div>
        ${c.sameLocation ? '<div class="badge danger">אותו מקום תפוס</div>' : ''}
      </div>
    </div>`;
  }).join('');
  return openModal({
    title: sameLoc ? 'המקום כבר תפוס' : 'יש אירוע באותו זמן',
    body: `<p style="margin-top:0">${sameLoc
      ? 'באותו זמן ובאותו מקום כבר קבוע:'
      : 'באותו זמן כבר קבוע (במקום אחר):'}</p><div class="conflicts">${rows}</div>
      <p class="muted small">אפשר לשמור בכל זאת, למשל אם החפיפה מתוכננת.</p>`,
    actions: [
      { label: 'חזרה לעריכה', kind: 'ghost', value: false },
      { label: 'לשמור בכל זאת', kind: sameLoc ? 'danger' : 'primary', onClick: () => true }
    ]
  }).then((v) => v === true);
}

// ===== פרטי אירוע =====
export function openEventDetails(event, occDate) {
  const ev = event;
  const date = occDate || ev.date;
  const occ = occurrences(ev, date, date)[0] || { event: ev, date, start: ev.date, dayIndex: 0, span: spanOf(ev) };
  const startKey = occ.start;
  const com = committeeById(ev.committeeId);
  const creator = memberById(ev.createdBy);
  const loc = locationLabel(ev);
  const recurring = (ev.recurrence?.type || 'none') !== 'none';
  const span = spanOf(ev);
  const endKey = span ? dateKey(addDays(parseKey(startKey), span)) : null;

  const body = el(`<div class="event-details">
    <div class="ev-head" style="--c:${esc(eventColor(ev))}">
      <div class="ev-tags">
        ${com ? `<span class="badge" style="background:color-mix(in srgb, ${esc(com.color)} 18%, transparent);color:var(--text)">${esc(com.name)}</span>` : ''}
        <span class="badge">${esc(CATEGORIES[ev.category] || '')}</span>
        ${ev.status === 'tentative' ? '<span class="badge warning">משוריין</span>' : ''}
      </div>
      <h3>${esc(ev.title)}</h3>
    </div>
    <div class="ev-rows">
      <div class="ev-row">${icons.calendar}<div>
        <div>${esc(fmtDayLong(parseKey(startKey)))}${endKey ? ` – ${esc(fmtDayLong(parseKey(endKey)))}` : ''}</div>
        <div class="muted small">${esc(hebFull(parseKey(startKey)))}${endKey ? ` – ${esc(hebFull(parseKey(endKey)))}` : ''}</div>
      </div></div>
      <div class="ev-row">${icons.clock}<div>${ev.allDay ? 'כל היום' : `<bdi dir="ltr">${esc(ev.startTime)}–${esc(ev.endTime)}</bdi>`}</div></div>
      ${loc ? `<div class="ev-row">${icons.pin}<div>${esc(loc)}</div></div>` : ''}
      ${recurring ? `<div class="ev-row">${icons.repeat}<div>${esc(recurrenceLabel(ev))}</div></div>` : ''}
      ${ev.description ? `<div class="ev-desc">${esc(ev.description)}</div>` : ''}
      <div class="muted small">נוצר על ידי ${esc(creator?.displayName || 'חבר לשעבר')}</div>
    </div>
  </div>`);

  const comments = commentsBlock(['events', ev.id]);
  body.append(comments.el);

  const actions = [
    { label: 'שיתוף', kind: 'ghost', onClick: () => { shareEvent(ev, startKey); return false; } }
  ];
  if (canEdit(ev)) {
    actions.push(
      { label: 'מחיקה', kind: 'danger', onClick: () => deleteFlow(ev, startKey, recurring) },
      'spacer',
      { label: 'עריכה', kind: 'primary', onClick: () => { setTimeout(() => openEventEditor({ event: ev }), 160); } }
    );
  }

  openModal({ title: 'פרטי אירוע', body, actions }).then(() => comments.stop());
}

async function deleteFlow(ev, startKey, recurring) {
  if (!recurring) {
    if (!(await confirmDialog(`למחוק את ״${ev.title}״?`, { okLabel: 'מחיקה', danger: true }))) return false;
    await deleteEvent(ev.id);
    toast('האירוע נמחק', 'success');
    return true;
  }
  const choice = await openModal({
    title: 'מחיקת אירוע חוזר',
    body: `<p style="margin:0">״${esc(ev.title)}״ הוא אירוע חוזר. מה למחוק?</p>`,
    actions: [
      { label: 'ביטול', kind: 'ghost', value: null },
      'spacer',
      { label: 'רק את המופע הזה', kind: 'outline', onClick: () => 'one' },
      { label: 'את כל הסדרה', kind: 'danger', onClick: () => 'all' }
    ]
  });
  if (choice === 'one') {
    await cancelOccurrence(ev.id, startKey);
    toast('המופע בוטל', 'success');
    return true;
  }
  if (choice === 'all') {
    await deleteEvent(ev.id);
    toast('הסדרה נמחקה', 'success');
    return true;
  }
  return false;
}

async function shareEvent(ev, startKey) {
  const d = parseKey(startKey);
  const com = committeeById(ev.committeeId);
  const lines = [
    `📅 ${ev.title}`,
    `${fmtDayLong(d)} · ${hebFull(d)}`,
    ev.allDay ? 'כל היום' : `🕖 ${ev.startTime}–${ev.endTime}`,
    locationLabel(ev) && `📍 ${locationLabel(ev)}`,
    com && `(${com.name})`,
    ev.description
  ].filter(Boolean);
  const text = lines.join('\n');
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
