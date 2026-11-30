/* Movester move tracker: staff app. Talks to /api/jobs (netlify/functions/jobs.mjs, PIN in header).
   Routes: #/ (board), #/job/<id>, #/reminders, #/settings. Customer links: <site>/t/<id>. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const app = $('#app'), toastEl = $('#toast'), cam = $('#cam'), pick = $('#pick');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ico = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
  const I = {
    back: ico('<path d="M15 5l-7 7 7 7"/>'), gear: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>'),
    plus: ico('<path d="M12 5v14M5 12h14"/>'), cam: ico('<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>'),
    phone: ico('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
    msg: ico('<path d="M4 5h16v11H8l-4 4z"/>'), link: ico('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>'),
    check: ico('<path d="M5 12l5 5 9-10"/>'), eye: ico('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    truck: ico('<path d="M2 6h11v10H2zM13 9h4l4 4v3h-8"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>')
  };
  const ON_THE_WAY = 2;
  let PIN = ''; try { PIN = localStorage.getItem('mv-pin') || ''; } catch (e) {}
  let jobs = [], sizes = [], extras = [], settings = {}, tab = 'up';

  const toast = t => { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('on'), 2200); };
  async function api(path, opts = {}) {
    const r = await fetch('/api/jobs' + path, Object.assign({}, opts, { headers: Object.assign({ 'x-pin': PIN }, opts.json ? { 'content-type': 'application/json' } : {}, opts.headers || {}), body: opts.json ? JSON.stringify(opts.json) : opts.body }));
    if (r.status === 401) { PIN = ''; try { localStorage.removeItem('mv-pin'); } catch (e) {} login('That PIN didn\'t work.'); throw new Error('pin'); }
    const out = await r.json().catch(() => ({}));
    if (!r.ok) { toast(out.error || 'Something went wrong'); throw new Error(out.error || r.status); }
    return out;
  }

  /* ---------- helpers ---------- */
  const cur = j => { const i = j.stages.findIndex(s => !s.at); return i < 0 ? j.stages.length - 1 : i; };
  const doneN = j => j.stages.filter(s => s.at).length;
  const status = j => j.stages[j.stages.length - 1].at ? 'done' : j.stages[ON_THE_WAY].at ? 'now' : 'up';
  const first = j => (j.customer.name || '').split(/\s+/)[0] || 'there';
  const title = j => [j.from, j.to].filter(Boolean).join(' → ') || j.size || 'Move';
  const ago = iso => { if (!iso) return ''; const m = (Date.now() - new Date(iso)) / 6e4; return m < 1 ? 'just now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const when = iso => iso ? new Date(iso).toLocaleString('en-CA', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const day = iso => new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  const localISO = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toLocaleDateString('en-CA'); };   // YYYY-MM-DD, phone's day
  const dDate = s => new Date(s + 'T12:00:00');
  const dayLabel = s => !s ? 'No date' : s === localISO() ? 'Today' : s === localISO(1) ? 'Tomorrow' : s === localISO(-1) ? 'Yesterday' : dDate(s).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' });
  const dateLong = s => s ? dDate(s).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' }) : 'the booked day';
  const base = () => (settings.siteUrl || location.origin).replace(/\/$/, '');
  const link = j => `${base()}/t/${j.id}`;
  const digits = p => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '1' + d; return d; };
  const wa = (j, text) => j.customer.phone ? `https://wa.me/${digits(j.customer.phone)}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
  const sms = (j, text) => `sms:${j.customer.phone ? '+' + digits(j.customer.phone) : ''}?&body=${encodeURIComponent(text)}`;
  const photo = (j, pid) => `/api/track/${j.id}/photo/${pid}`;
  const MSG = {
    link: j => `Hi ${first(j)}, it's Movester! Your move on ${dateLong(j.date)} is booked${j.window ? `, crew arrives ${j.window}` : ''}. You can follow everything live here, with photos at every step:\n${link(j)}`,
    confirm: j => `Hi ${first(j)}, Movester here! Just confirming your move tomorrow, ${dateLong(j.date)}. Our crew arrives ${j.window ? j.window : 'in the morning'}${j.from ? ' in ' + j.from : ''}.\n\nA few things that help on the day:\n- Keep a parking spot free for the truck close to the door\n- Book the elevator if your building has one\n- Keep valuables, documents and medicines with you\n\nYour live tracker: ${link(j)}\nReply YES to confirm, or tell us if anything changed.`,
    onway: j => `Hi ${first(j)}, the Movester crew${j.crew ? ' (' + j.crew + ')' : ''} is on the way to you now! Follow along here:\n${link(j)}`,
    update: j => { const d = j.stages.filter(s => s.at).pop(); return `Hi ${first(j)}, quick update on your move: ${d ? d.label.toLowerCase() + ' is done' : 'we have started'}. See it live here:\n${link(j)}`; },
    review: j => `Thanks for moving with Movester, ${first(j)}! If the crew did a good job, a quick Google review would mean a lot to our small team:\n${settings.reviewUrl}`,
    reminder: (j, r) => /confirm/i.test(r.type) ? MSG.confirm(j) : `Hi ${first(j)}, it's Movester! Hope you're settling in well at the new place. If anything from the move needs a look, just tell us. And if a friend or family member is moving soon, we'd love to help them too.`
  };
  const sendRow = (j, kind, mark, extra) => `<div class="row"><a class="btn wa" href="${wa(j, MSG[kind](j))}" target="_blank" rel="noopener" data-mark="${mark || ''}" ${extra || ''}>${I.msg}WhatsApp</a><a class="btn" href="${sms(j, MSG[kind](j))}" data-mark="${mark || ''}" ${extra || ''}>Text</a></div>`;

  /* ---------- views ---------- */
  function login(err) {
    app.innerHTML = `<form class="login" id="lf"><img src="/movester-mark.png" alt=""><h1>Move <em>tracker</em></h1><p class="muted">Movester crew only</p>
      <input class="i" id="pin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="PIN" maxlength="12" autofocus>
      <div class="err">${esc(err || '')}</div><button class="btn pri" style="min-width:200px">Unlock</button></form>`;
    $('#lf').onsubmit = async e => { e.preventDefault(); PIN = $('#pin').value.trim(); if (!PIN) return; try { localStorage.setItem('mv-pin', PIN); } catch (er) {} await load(); route(); };
  }
  const top = (t, sub, left, right) => `<header class="top"><div class="wrap"><div class="bar">${left || '<img src="/movester-mark.png" alt="">'}<h1>${t}${sub ? `<small>${sub}</small>` : ''}</h1>${right || ''}</div>${tabsHtml()}</div></header>`;
  function tabsHtml() {
    if (!/^#\/?$|^#\/reminders|^$/.test(location.hash)) return '';
    const n = k => jobs.filter(j => status(j) === k).length, due = remindersDue().length;
    const b = (k, l, c) => `<button data-tab="${k}" class="${(location.hash.startsWith('#/reminders') ? 'rem' : tab) === k ? 'on' : ''}">${l}${c ? `<b>${c}</b>` : ''}</button>`;
    return `<nav class="tabs">${b('up', 'Upcoming', n('up'))}${b('now', 'Now', n('now'))}${b('done', 'Done', n('done'))}${b('rem', 'Reminders', due)}</nav>`;
  }
  function board() {
    const list = jobs.filter(j => status(j) === tab);
    if (tab === 'done') list.sort((a, b) => (b.date || '').localeCompare(a.date || '')); else list.sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.window || '').localeCompare(b.window || ''));
    let html = '', lastDay = null;
    for (const j of list) {
      if (tab !== 'done' && j.date !== lastDay) { html += `<div class="dayh${j.date && j.date < localISO() && tab === 'up' ? ' late' : ''}">${esc(dayLabel(j.date))}</div>`; lastDay = j.date; }
      html += card(j);
    }
    const empty = { up: ['No moves booked', 'Tap “New move” when a customer books.'], now: ['No move in progress', 'A move shows here once the crew is on the way.'], done: ['No finished moves yet', ''] }[tab];
    app.innerHTML = top('Moves', 'Movester · ' + new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' }), '', `<a class="ib" href="#/settings" aria-label="Settings">${I.gear}</a>`) +
      `<main class="wrap"><div class="list">${list.length ? html : `<div class="empty"><b>${empty[0]}</b>${empty[1]}</div>`}</div></main>
      <button class="fab" id="new">${I.plus}New move</button>`;
    $('#new').onclick = newJob;
  }
  function card(j) {
    const s = status(j), c = j.stages[cur(j)];
    const label = s === 'done' ? 'Complete · ' + day(j.stages[j.stages.length - 1].at) : s === 'up' ? (j.stages[1].at ? 'Confirmed, waiting for move day' : 'Booked, not confirmed yet') : c.label;
    return `<a class="card ${s}" href="#/job/${j.id}"><span class="age">${s === 'done' ? esc(dayLabel(j.date)) : esc(j.window || '')}</span><div class="v">${esc(title(j))}</div><div class="c">${esc(j.customer.name)}${j.size ? ' · ' + esc(j.size) : ''}${j.crew ? ' · ' + esc(j.crew) : ''}</div>
      ${j.extras.length ? `<div class="svs">${j.extras.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : '<div style="height:8px"></div>'}<div class="stg"><i></i>${esc(label)}</div><div class="pbar"><span style="width:${Math.round(doneN(j) / j.stages.length * 100)}%"></span></div></a>`;
  }
  function jobView(id) {
    const j = jobs.find(x => x.id === id); if (!j) { location.hash = '#/'; return; }
    const ci = cur(j), s = status(j), last = j.stages.length - 1, pct = Math.round(doneN(j) / j.stages.length * 100);
    const steps = j.stages.map((st, i) => {
      const cls = st.at ? 'd' : i === ci ? 'cur' : 'n';
      const ph = st.photos.length ? `<div class="ph">${st.photos.map(p => `<a href="${photo(j, p)}" data-lb><img src="${photo(j, p)}" alt="" loading="lazy"><span class="x" data-rm="${i}:${p}">×</span></a>`).join('')}</div>` : '';
      const box = i === ci && !j.stages[last].at ? `<div class="curbox">
          ${i > ON_THE_WAY ? `<div class="row"><button class="btn" data-cam="${i}">${I.cam}Photo</button><button class="btn" data-note="${i}">Note</button></div>` : ''}
          <button class="btn pri" data-adv>${I.check}Mark “${esc(st.label)}” done</button></div>` : '';
      const addPh = st.at && i > ON_THE_WAY ? `<button class="btn sm ghost" data-cam="${i}" style="margin-top:6px">${I.cam}Add photo</button>` : '';
      return `<li class="${cls}"><i></i><b>${esc(st.label)}</b><span class="t">${st.at ? when(st.at) : i === ci ? (i === last ? 'Last step' : j.stages[ON_THE_WAY].at ? 'In progress' : 'Next up') : ''}</span>${st.note ? `<div class="note">${esc(st.note)}</div>` : ''}${ph}${addPh}${box}</li>`;
    }).join('');
    const confI = j.reminders.findIndex(r => /confirm/i.test(r.type) && !r.sent);
    const alerts =
      s === 'done' ? `<div class="alert info"><b>${j.reviewAsked ? 'Review requested ' + ago(j.reviewAsked) + '. Send again?' : 'Move complete. Ask for a Google review while they’re happy:'}</b>${sendRow(j, 'review', 'review')}</div>`
      : ci === ON_THE_WAY ? `<div class="alert ok"><b>Heading out? Tell ${esc(first(j))} the crew is on the way:</b>${sendRow(j, 'onway', 'link')}</div>`
      : s === 'up' && confI >= 0 && j.date && j.date <= localISO(1) ? `<div class="alert warn"><b>Send the day-before confirmation to ${esc(first(j))}:</b>${sendRow(j, 'confirm', '', `data-rsent-after="${confI}"`)}</div>` : '';
    const rems = j.reminders.length ? `<section class="sec"><h3>Messages to send</h3>${j.reminders.map((r, k) => remRow(j, r, k)).join('')}</section>` : '';
    app.innerHTML = top(esc(title(j)), esc(j.customer.name) + ' · ' + esc(dayLabel(j.date)), `<a class="ib" href="#/" aria-label="Back">${I.back}</a>`, `<a class="ib" href="${link(j)}" target="_blank" rel="noopener" aria-label="Customer view">${I.eye}</a>`) +
      `<main class="wrap">
        <div class="jh"><div class="svs" style="display:flex;flex-wrap:wrap;gap:4px">${[j.size, ...j.extras].filter(Boolean).map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>
          <div class="big"><span class="pct">${pct}%</span><div class="pbar"><span style="width:${pct}%"></span></div></div>
          <div class="quick">${j.customer.phone ? `<a class="btn" href="tel:+${digits(j.customer.phone)}">${I.phone}Call</a>` : `<button class="btn" data-phone>${I.phone}Add phone</button>`}<button class="btn" data-date>${esc(dayLabel(j.date))}</button><button class="btn" data-win>${esc(j.window || 'Arrival time')}</button></div>
          <div class="quick"><button class="btn" data-crew>${I.truck}${esc([j.crew, j.truck].filter(Boolean).join(' · ') || 'Crew & truck')}</button></div></div>
        ${alerts}
        <section class="sec"><h3>Customer link</h3><p class="muted" style="margin-bottom:10px">${j.linkSent ? 'Sent ' + ago(j.linkSent) + '. ' : ''}${esc(first(j))} follows the move here: <a href="${link(j)}" target="_blank" rel="noopener" style="color:var(--tx);text-decoration:underline">${esc(link(j).replace(/^https?:\/\//, ''))}</a></p>
          ${s === 'now' && doneN(j) > ON_THE_WAY + 1 ? sendRow(j, 'update', 'link') : sendRow(j, 'link', 'link')}<button class="btn ghost sm" data-copy style="margin-top:8px;width:100%">${I.link}Copy link</button></section>
        <section class="sec"><h3>Move day</h3><ol class="steps">${steps}</ol>${doneN(j) > 1 ? '<button class="btn sm ghost" data-undo>Undo last step</button>' : ''}</section>
        ${rems}
        <section class="sec"><h3>Crew notes <small class="muted">(staff only)</small></h3><p class="muted" style="white-space:pre-wrap">${esc(j.notes || 'Nothing yet. Addresses, stairs, elevator, parking, heavy items…')}</p><button class="btn sm ghost" data-notes style="margin-top:8px">Edit notes</button></section>
        <button class="btn danger" data-del style="width:100%;margin:6px 0 20px">Delete move</button>
      </main>`;
    const act = async (body, msg) => { const out = await api('/' + j.id, { method: 'PATCH', json: body }); Object.assign(j, out); if (msg) toast(msg); jobView(id); };
    app.onclick = async e => {
      const t = e.target.closest('[data-adv],[data-undo],[data-cam],[data-note],[data-win],[data-date],[data-crew],[data-notes],[data-phone],[data-copy],[data-del],[data-rm],[data-lb],[data-mark],[data-rsent],[data-rsent-after]'); if (!t) return;
      if (t.dataset.rm) { e.preventDefault(); e.stopPropagation(); const [si, pid] = t.dataset.rm.split(':'); if (await confirmBox('Remove this photo?', 'Remove')) act({ action: 'remove-photo', stage: +si, pid }, 'Photo removed'); return; }
      if (t.hasAttribute('data-lb')) { e.preventDefault(); const lb = document.createElement('div'); lb.className = 'lb'; lb.innerHTML = `<img src="${t.href}" alt="">`; lb.onclick = () => lb.remove(); document.body.appendChild(lb); return; }
      if (t.hasAttribute('data-adv')) { t.disabled = true; await act({ action: 'advance' }, j.stages[ci].label + ' ✓'); return; }
      if (t.hasAttribute('data-undo')) { if (await confirmBox('Un-tick the last finished step?', 'Undo')) act({ action: 'undo' }); return; }
      if (t.dataset.cam !== undefined) { snap(j, +t.dataset.cam); return; }
      if (t.dataset.note !== undefined) { const v = await promptBox('Note for the customer', j.stages[+t.dataset.note].note, 'e.g. Sofa and bed wrapped in blankets, TV in its box.'); if (v !== null) act({ action: 'note', stage: +t.dataset.note, note: v }, 'Note saved'); return; }
      if (t.hasAttribute('data-win')) { const v = await promptBox('Crew arrives (shown to the customer)', j.window, 'e.g. 8 to 9 am'); if (v !== null) act({ action: 'edit', window: v }, 'Arrival time saved'); return; }
      if (t.hasAttribute('data-date')) { const v = await promptBox('Move date', j.date, '', 'date'); if (v) act({ action: 'edit', date: v }, 'Date changed'); return; }
      if (t.hasAttribute('data-crew')) { const c = await promptBox('Crew (first names, shown to the customer)', j.crew, 'e.g. Lubin & Raj'); if (c === null) return; const tr = await promptBox('Truck', j.truck, 'e.g. 16 ft truck, cargo van'); act({ action: 'edit', crew: c, truck: tr === null ? j.truck : tr }, 'Saved'); return; }
      if (t.hasAttribute('data-notes')) { const v = await promptBox('Crew notes (staff only)', j.notes, 'Full addresses, stairs, elevator, parking…', 'area'); if (v !== null) act({ action: 'edit', notes: v }, 'Notes saved'); return; }
      if (t.hasAttribute('data-phone')) { const v = await promptBox('Customer phone', j.customer.phone, '519 555 0123', 'tel'); if (v !== null) act({ action: 'edit', phone: v }, 'Phone saved'); return; }
      if (t.hasAttribute('data-copy')) { try { await navigator.clipboard.writeText(link(j)); toast('Link copied'); } catch (er) { promptBox('Copy this link', link(j)); } return; }
      if (t.hasAttribute('data-del')) { if (await confirmBox(`Delete the move for ${j.customer.name}? Photos are deleted too. This can't be undone.`, 'Delete')) { await api('/' + j.id, { method: 'DELETE' }); jobs = jobs.filter(x => x !== j); toast('Move deleted'); location.hash = '#/'; } return; }
      if (t.dataset.rsent !== undefined) { act({ action: 'reminder-sent', index: +t.dataset.rsent }, 'Marked as sent'); return; }
      if (t.dataset.rsentAfter !== undefined) setTimeout(() => act({ action: 'reminder-sent', index: +t.dataset.rsentAfter }), 300);
      if (t.dataset.mark === 'link') setTimeout(() => api('/' + j.id, { method: 'PATCH', json: { action: 'link-sent' } }).then(o => Object.assign(j, o)), 300);
      if (t.dataset.mark === 'review') setTimeout(() => api('/' + j.id, { method: 'PATCH', json: { action: 'review-asked' } }).then(o => { Object.assign(j, o); jobView(id); }), 300);
    };
  }
  function remRow(j, r, k, withMove) {
    const over = new Date(r.due) <= new Date(Date.now() + 2 * 864e5);
    return `<div class="rem ${r.sent ? 'sent' : over ? 'over' : ''}"><div><b>${esc(r.type)}</b>${withMove ? `<div class="muted">${esc(j.customer.name)} · ${esc(title(j))}</div>` : ''}<div class="due">${r.sent ? 'Sent ' + day(r.sent) : 'Send ' + day(r.due)}</div></div>
      ${r.sent ? '' : `<a class="btn wa sm" href="${wa(j, MSG.reminder(j, r))}" target="_blank" rel="noopener">WhatsApp</a><button class="btn sm" data-rsent="${k}" data-job="${j.id}">Sent</button>`}</div>`;
  }
  function remindersDue() { const out = []; jobs.forEach(j => j.reminders.forEach((r, k) => { if (!r.sent) out.push({ j, r, k }); })); return out.filter(x => new Date(x.r.due) <= new Date(Date.now() + 2 * 864e5)); }
  function reminders() {
    const all = []; jobs.forEach(j => j.reminders.forEach((r, k) => all.push({ j, r, k })));
    all.sort((a, b) => (!!a.r.sent - !!b.r.sent) || (a.r.due > b.r.due ? 1 : -1));
    app.innerHTML = top('Reminders', 'Day-before confirmations and check-ins', '', `<a class="ib" href="#/settings" aria-label="Settings">${I.gear}</a>`) +
      `<main class="wrap"><section class="sec">${all.length ? all.map(x => remRow(x.j, x.r, x.k, true)).join('') : '<div class="empty"><b>Nothing to send yet</b>Each booked move adds a day-before confirmation. Each finished move adds a 2-week check-in.</div>'}</section>
      <p class="muted">Orange = send now. Tap WhatsApp to send the message, then “Sent”.</p></main>`;
    app.onclick = async e => { const t = e.target.closest('[data-rsent]'); if (!t) return; const j = jobs.find(x => x.id === t.dataset.job); Object.assign(j, await api('/' + j.id, { method: 'PATCH', json: { action: 'reminder-sent', index: +t.dataset.rsent } })); toast('Marked as sent'); reminders(); };
  }
  function settingsView() {
    app.innerHTML = top('Settings', '', `<a class="ib" href="#/" aria-label="Back">${I.back}</a>`) + `<main class="wrap">
      <section class="sec"><h3>Google review link</h3><p class="muted" style="margin-bottom:10px">Sent to customers when a move is complete. In the Google Business Profile, tap “Ask for reviews” and paste that link here.</p>
        <label class="f"><input class="i" id="rv" value="${esc(settings.reviewUrl)}"></label>
        <h3 style="margin-top:8px">Tracker links use</h3><label class="f"><input class="i" id="su" value="${esc(settings.siteUrl)}" placeholder="${esc(location.origin)}"></label>
        <button class="btn pri" id="sv" style="width:100%">Save</button></section>
      <section class="sec"><h3>Demo</h3><p class="muted" style="margin-bottom:10px">Adds a sample move (2 bedroom, Waterloo to Kitchener, halfway through loading) to show how it works.</p><button class="btn" id="demo" style="width:100%">Add a demo move</button></section>
      <section class="sec"><h3>This phone</h3><p class="muted" style="margin-bottom:10px">Add this page to the home screen to open it like an app.</p><button class="btn danger" id="lock" style="width:100%">Lock (forget PIN)</button></section></main>`;
    $('#sv').onclick = async () => { settings = await api('/settings', { method: 'PUT', json: { reviewUrl: $('#rv').value, siteUrl: $('#su').value } }); toast('Saved'); };
    $('#demo').onclick = async () => { const j = await api('/demo', { method: 'POST' }); jobs.unshift(j); location.hash = '#/job/' + j.id; };
    $('#lock').onclick = () => { PIN = ''; try { localStorage.removeItem('mv-pin'); } catch (e) {} login(); };
  }

  /* ---------- new move ---------- */
  const SIZE_MAP = [[/student/i, 'Student move'], [/^1|one/i, '1 bedroom'], [/^2|two/i, '2 bedroom'], [/^3|three|house/i, '3+ bedroom / house'], [/office|commercial/i, 'Office / commercial']];
  function parsePaste(t) {   // the website's WhatsApp estimate message
    const get = k => { const m = t.match(new RegExp('^\\s*' + k + '\\s*:\\s*(.+)$', 'im')); return m ? m[1].trim() : ''; };
    const nv = v => /not provided/i.test(v) ? '' : v;
    const mt = get('Move type'), size = (SIZE_MAP.find(([re]) => re.test(mt)) || [])[1] || '';
    const date = (get('Date').match(/\d{4}-\d{2}-\d{2}/) || [])[0] || '';
    const stairs = nv(get('Stairs')), est = (t.match(/estimate:\s*([^\n]+)/i) || [])[1] || '';
    return { name: nv(get('Name')), from: nv(get('From')), to: nv(get('To')), size, date, note: [stairs && 'Stairs: ' + stairs, est && 'Website estimate: ' + est.trim()].filter(Boolean).join(' · ') };
  }
  function newJob() {
    const sh = document.createElement('div'); sh.className = 'sheet';
    sh.innerHTML = `<div><h3>New move</h3>
      <label class="f"><span>PASTE THE CUSTOMER'S WHATSAPP ESTIMATE (optional)</span><textarea class="i" id="paste" placeholder="Hi Movester! I got an instant estimate…&#10;Name: …&#10;Move type: 2 Bedroom&#10;From: … To: …"></textarea></label>
      <label class="f"><span>CUSTOMER NAME</span><input class="i" id="nm" autocomplete="off"></label>
      <label class="f"><span>PHONE (for WhatsApp / text)</span><input class="i" id="ph" type="tel" placeholder="519 555 0123"></label>
      <div class="two"><label class="f"><span>FROM (area, shown to customer)</span><input class="i" id="fr" placeholder="Waterloo"></label>
      <label class="f"><span>TO</span><input class="i" id="to" placeholder="Kitchener"></label></div>
      <label class="f"><span>MOVE SIZE</span><div class="chips" id="sz">${sizes.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div></label>
      <label class="f"><span>EXTRAS (each adds a step)</span><div class="chips" id="ex">${extras.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div></label>
      <div class="two"><label class="f"><span>MOVE DATE</span><input class="i" id="dt" type="date" value="${localISO(1)}"></label>
      <label class="f"><span>CREW ARRIVES</span><input class="i" id="win" placeholder="e.g. 8 to 9 am"></label></div>
      <div class="two"><label class="f"><span>CREW (shown to customer)</span><input class="i" id="cr" placeholder="Lubin & Raj"></label>
      <label class="f"><span>TRUCK</span><input class="i" id="tr" placeholder="16 ft truck"></label></div>
      <label class="f"><span>CREW NOTES (staff only)</span><textarea class="i" id="nt" placeholder="Full addresses, stairs, elevator booking, parking, heavy items, price agreed…"></textarea></label>
      <div class="row"><button class="btn ghost" id="cx">Cancel</button><button class="btn pri" id="ok">Create move</button></div></div>`;
    document.body.appendChild(sh);
    const chipT = (box, multi) => box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (!multi) box.querySelectorAll('button').forEach(x => x !== b && x.classList.remove('on')); b.classList.toggle('on'); });
    chipT($('#sz', sh), false); chipT($('#ex', sh), true);
    let autoNote = '';
    $('#paste', sh).addEventListener('input', e => {
      const p = parsePaste(e.target.value);
      if (p.name) $('#nm', sh).value = p.name;
      if (p.from) $('#fr', sh).value = p.from;
      if (p.to) $('#to', sh).value = p.to;
      if (p.date) $('#dt', sh).value = p.date;
      if (p.size) $('#sz', sh).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.textContent === p.size));
      const nt = $('#nt', sh), rest = autoNote ? nt.value.replace(autoNote, '').replace(/^\n/, '') : nt.value;   // replace (not stack) the line we added last time
      autoNote = p.note; nt.value = [p.note, rest].filter(Boolean).join('\n');
    });
    sh.addEventListener('click', e => { if (e.target === sh) sh.remove(); });
    $('#cx', sh).onclick = () => sh.remove();
    $('#ok', sh).onclick = async () => {
      if (!$('#nm', sh).value.trim()) { toast('Add the customer name'); return; }
      if (!$('#dt', sh).value) { toast('Pick the move date'); return; }
      $('#ok', sh).disabled = true;
      try {
        const j = await api('', { method: 'POST', json: { customer: { name: $('#nm', sh).value, phone: $('#ph', sh).value }, from: $('#fr', sh).value, to: $('#to', sh).value,
          size: ($('#sz .on', sh) || {}).textContent || '', extras: [...$('#ex', sh).querySelectorAll('.on')].map(b => b.textContent),
          date: $('#dt', sh).value, window: $('#win', sh).value, crew: $('#cr', sh).value, truck: $('#tr', sh).value, notes: $('#nt', sh).value } });
        jobs.unshift(j); sh.remove(); tab = 'up'; toast('Move booked. Send the customer their link!'); location.hash = '#/job/' + j.id;
      } catch (er) { $('#ok', sh).disabled = false; }
    };
  }

  /* ---------- photos: resize on the phone, then upload ---------- */
  let snapFor = null;
  function snap(j, stage) { snapFor = { j, stage }; (matchMedia('(pointer: coarse)').matches ? cam : pick).click(); }
  [cam, pick].forEach(inp => inp.addEventListener('change', async () => {
    const files = [...inp.files]; inp.value = ''; if (!files.length || !snapFor) return;
    const { j, stage } = snapFor; toast(`Uploading ${files.length} photo${files.length > 1 ? 's' : ''}…`);
    for (const f of files) {
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
        const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
        c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
        Object.assign(j, await api(`/${j.id}/photo?stage=${stage}`, { method: 'POST', body: blob, headers: { 'content-type': 'image/jpeg' } }));
      } catch (er) { if (er.message !== 'pin') toast('A photo failed to upload'); }
    }
    toast('Photos added'); jobView(j.id);
  }));

  /* ---------- small dialogs (no browser alerts) ---------- */
  function confirmBox(text, yes) {
    return new Promise(res => { const sh = document.createElement('div'); sh.className = 'sheet'; sh.innerHTML = `<div><p style="font-size:16px;margin-bottom:16px">${esc(text)}</p><div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn pri" data-y>${esc(yes)}</button></div></div>`;
      sh.onclick = e => { if (e.target === sh || e.target.closest('[data-n]')) { sh.remove(); res(false); } else if (e.target.closest('[data-y]')) { sh.remove(); res(true); } }; document.body.appendChild(sh); });
  }
  function promptBox(heading, val, ph, type) {
    return new Promise(res => { const sh = document.createElement('div'); sh.className = 'sheet';
      const field = type === 'area' ? `<textarea class="i" placeholder="${esc(ph || '')}">${esc(val || '')}</textarea>` : `<input class="i" type="${type || 'text'}" value="${esc(val || '')}" placeholder="${esc(ph || '')}">`;
      sh.innerHTML = `<div><h3>${esc(heading)}</h3><label class="f">${field}</label><div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn pri" data-y>Save</button></div></div>`;
      const inp = sh.querySelector('input,textarea'); setTimeout(() => inp.focus(), 50);
      sh.onclick = e => { if (e.target === sh || e.target.closest('[data-n]')) { sh.remove(); res(null); } else if (e.target.closest('[data-y]')) { sh.remove(); res(inp.value); } };
      if (type !== 'area') inp.onkeydown = e => { if (e.key === 'Enter') { sh.remove(); res(inp.value); } };
      document.body.appendChild(sh); });
  }

  /* ---------- boot ---------- */
  async function load() { const out = await api(''); jobs = out.jobs; sizes = out.sizes; extras = out.extras; settings = out.settings; }
  function route() {
    if (!PIN) return login();
    app.onclick = null; const h = location.hash;
    if (h.startsWith('#/job/')) jobView(h.slice(6));
    else if (h.startsWith('#/reminders')) reminders();
    else if (h.startsWith('#/settings')) settingsView();
    else board();
    scrollTo(0, 0);
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (!b) return; if (b.dataset.tab === 'rem') location.hash = '#/reminders'; else { tab = b.dataset.tab; if (location.hash.startsWith('#/reminders')) location.hash = '#/'; else board(); } });
  addEventListener('hashchange', route);
  // refresh when the app comes back to the foreground (another phone may have updated a move)
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && PIN) { try { await load(); if (!document.querySelector('.sheet')) route(); } catch (e) {} } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/tracker/sw.js').catch(() => {});
  (async () => { if (!PIN) return login(); app.innerHTML = '<div class="loading"><div class="spin"></div></div>'; try { await load(); route(); } catch (e) { if (e.message !== 'pin') app.innerHTML = '<div class="empty"><b>Can’t reach the tracker</b>Check the internet connection and reopen.</div>'; } })();
})();
