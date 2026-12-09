// The first screen of a trip (owner's plan, 17 Oct 2026, after the audit): what needs attention, what comes next, and the three things most
// often looked for. Everything here is only READ from the trip, nothing is changed from this screen.

import { conflictSheet } from './inbox.js';
import { h } from '../dom.js';
import { dateFormat, tripDates, formatTime, formatWeekdayDate, localDateNow } from '../time.js';
import { programOf } from '../program.js';
import { tripWarnings, countIn, dinnerCountIn } from '../rules.js';
import { pageHead } from './chrome.js';
import { jobsOf, jobTodo, TEAM_JOBS } from '../teamJobs.js';
import { rollCallActions } from './destination.js';
import { sendSheet } from './sendSheet.js';
import { searchLauncher } from './searchUi.js';
import { lastSeen, markSeen, changesSince } from '../sinceLast.js';
import { servicesToAnswer, serviceLine, kindLabel } from '../services.js';

// The next tour that has not started yet (not cancelled, with a start time), across the whole trip. Null when there is none.
export function nextTour(trip, now = new Date()) {
  const upcoming = trip.activities.filter((a) => !a.cancelled && a.startsAt && a.startsAt >= now.toISOString());
  upcoming.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return upcoming[0] ?? null;
}

// Every tour of today (not cancelled), each judged in its own destination's time zone, in the order they leave (a tour with no time last).
export function toursOfToday(trip, now = new Date()) {
  const todayIn = (zone) => dateFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const slotIds = new Set(trip.slots.filter((s) => s.date && s.date === todayIn(trip.destinations.find((d) => d.id === s.destinationId)?.timeZone ?? 'UTC')).map((s) => s.id));
  return trip.activities.filter((a) => !a.cancelled && slotIds.has(a.slotId))
    .sort((a, b) => (a.startsAt ?? '9').localeCompare(b.startsAt ?? '9') || a.name.localeCompare(b.name));
}

// Which tour is shown large on Today, and which as lines under it. With tours today: the first one that has not left more than 30 minutes ago
// (or the last of the day once all have left). With none today: the next tour of the trip, alone.
export function mainTour(todays, upcoming, now = new Date()) {
  if (todays.length === 0) return { main: upcoming ?? null, others: [] };
  const limit = new Date(now.getTime() - 30 * 60000).toISOString();
  const main = todays.find((t) => !t.startsAt || t.startsAt >= limit) ?? todays[todays.length - 1];
  return { main, others: todays.filter((t) => t !== main) };
}

// The program days that are today, each judged in its own destination's time zone (a trip can cross zones). Usually one.
export function programToday(trip, now = new Date()) {
  const found = [];
  for (const destination of trip.destinations) {
    const today = dateFormat('en-CA', { timeZone: destination.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    for (const day of programOf(trip, destination.id)) if (day.date === today) found.push({ destination, day });
  }
  return found;
}

export function todayPage(ctx, trip, sections = []) {
  const base = `#/trip/${trip.id}`;
  const role = ctx.roleFor(trip.id);
  const row = (href, label, hint, badge = null) => h('a', { class: 'menu-row', href },
    h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, label), hint ? h('span', { class: 'menu-hint' }, hint) : null),
    h('span', { class: 'menu-side' }, badge ? h('span', { class: 'tile-badge tile-badge--row' }, String(badge)) : null, h('span', { class: 'row-chev' }, '›')));

  // 1. Needs attention: what is waiting for this person (inbox items that ask for a decision) and the trip's own warnings.
  const todo = ctx.inboxFor(trip.id).filter((item) => item.todo);
  const w = tripWarnings(trip);
  const warningCount = w.overbooked.length + w.blank.length + w.unknown.length + w.explorer.length + w.waitlistRoom.length;
  const attention = [
    // A conflict opens the same "which version to keep" choice as the inbox (v0.161.0; it used to open Settings › Check).
    ...todo.slice(0, 4).map((item) => {
      if (item.kind !== 'conflict') return row(item.href, item.title, item.detail);
      const r = row('#', item.title, item.detail);
      r.addEventListener('click', (e) => { e.preventDefault(); conflictSheet(ctx, trip); });
      return r;
    }),
    // Special requests waiting for this person (v0.155.0): a new one for the Advance of its stop (or the owner), another time proposed for whoever asked.
    ...servicesToAnswer(trip, ctx.userFor?.(trip.id) ?? { role }).slice(0, 4).map((x) => row(`${base}/use/services/${x.id}`, `${x.status === 'proposed' ? 'Another time proposed' : 'New request'}: ${x.title || kindLabel(x.kind)} · ${x.guestIds.map((id) => trip.guests.find((g) => g.id === id)).filter(Boolean).map((g) => `${g.first} ${g.last.slice(0, 1)}.`).join(', ')}`, [serviceLine(x).split(' · ').slice(1).join(' · '), trip.destinations.find((d) => d.id === x.destinationId)?.name].filter(Boolean).join(' · '))),
    warningCount > 0 && role !== 'viewer' ? row(`${base}/settings/warnings`, 'Warnings', `${warningCount} thing${warningCount === 1 ? '' : 's'} to look at`, warningCount) : null,
  ].filter(Boolean);
  if (todo.length > 4) attention.push(row(`${base}/settings/requests`, 'And more waiting', `${todo.length - 4} more`));

  // 1b. This person's jobs (Settings > Team): what they ask of them for today's and tomorrow's tours.
  //     A timeline: soonest due first, with the time it is due by; a late one is in red (owner's report of 5 Nov 2026).
  const jobs = jobsOf(trip, ctx.myEmail);
  const jobRows = myJobItems(ctx, trip).map((t) => {
    const r = row(t.href, t.title, t.detail, t.late ? '!' : null);
    if (t.late) r.classList.add('menu-row--late');
    return r;
  });
  const jobsBlock = jobs.length ? [
    h('h3', { class: 'section-title' }, `Your jobs: ${jobs.map((k) => TEAM_JOBS.find((j) => j.key === k)?.label).filter(Boolean).join(', ')}`),
    jobRows.length ? h('div', { class: 'menu' }, jobRows) : h('p', { class: 'muted' }, 'All done for today and tomorrow.'),
  ] : [];

  // 2. The tours. On a day of the trip: EVERY tour of today (v0.152.0), the next one to leave large with its one main button, the others as lines.
  //    On any other day: the next tour of the trip, large. The main button is the roll call when the tour leaves within the next 12 hours (or has
  //    one running), otherwise "Open this tour".
  const zoneOf = (tour) => { const slot = trip.slots.find((s) => s.id === tour.slotId); return { slot, destination: trip.destinations.find((d) => d.id === slot.destinationId) }; };
  const guestsWord = (tour) => { const count = countIn(trip, tour); return `${count}${tour.capacity ? ` of ${tour.capacity}` : ''} guest${count === 1 ? '' : 's'}`; };
  const todays = toursOfToday(trip);
  const { main: tour, others } = mainTour(todays, nextTour(trip));
  let next = h('p', { class: 'muted' }, 'No tour with a start time is coming up.');
  if (tour) {
    const { slot, destination } = zoneOf(tour);
    const href = `${base}/use/destination/${destination.id}/${slot.id}`;
    const soon = tour.startsAt ? Date.parse(tour.startsAt) - Date.now() < 12 * 3600000 : todays.includes(tour);
    const rollCall = soon && role !== 'viewer' ? rollCallActions(ctx, trip, tour).find((a) => a.primary) : null;
    next = h('div', { class: 'next-card' },
      h('div', { class: 'next-when' }, tour.startsAt ? h('span', { class: 'next-time' }, formatTime(tour.startsAt, destination.timeZone)) : null, h('span', { class: 'next-day' }, whenWord(slot.date, destination.timeZone))),
      h('div', { class: 'next-name' }, tour.name),
      h('div', { class: 'next-detail' }, [destination.name, tour.meeting, guestsWord(tour)].filter(Boolean).join(' · ')),
      rollCall ? h('button', { class: 'btn', type: 'button', onclick: rollCall.run }, rollCall.label) : null,
      h('a', { class: `btn${rollCall ? ' btn--plain' : ''}`, href }, rollCall ? 'See who is on this tour' : 'Open this tour'));
  }
  // The rest of today as a timeline (v0.153.0): the other tours and the dinners, by time, with a "Now" line where the day stands.
  const timeline = dayTimeline(trip, others);
  const nowAt = timeline.findIndex((item) => !item.past);
  const otherRows = timeline.flatMap((item, i) => [
    i === nowAt && i > 0 ? h('div', { class: 'tl-now', role: 'separator' }, h('span', {}, 'Now')) : null,
    h('a', { class: `tl-item${item.past ? ' is-past' : ''}`, href: item.href },
      h('span', { class: 'tl-time' }, item.time || '—'),
      h('span', { class: 'tl-text' }, h('span', { class: 'tl-title' }, item.title), h('span', { class: 'tl-detail' }, item.detail)),
      h('span', { class: 'row-chev' }, '›')),
  ]).filter(Boolean);

  // 3. Today's daily program (what the guests are given), when there is one.
  const program = programToday(trip).map(({ destination, day }) => h('div', { class: 'menu' },
    row(`${base}/settings/program/${destination.id}/${day.date}`, day.title || formatWeekdayDate(day.date), `${destination.name} · ${day.items.length} item${day.items.length === 1 ? '' : 's'}`),
    ...day.items.map((i) => h('div', { class: 'menu-row' }, h('span', { class: 'menu-text' },
      h('span', { class: 'menu-label' }, `${i.startsAt ? `${formatTime(i.startsAt, destination.timeZone)} · ` : ''}${i.title}`), i.place ? h('span', { class: 'menu-hint' }, i.place) : null)))));

  const simple = ctx.simpleFor?.(trip.id) ?? false;
  const first = (ctx.owner?.name ?? '').trim().split(/\s+/)[0];
  const todayDestination = trip.destinations.find((d) => trip.slots.some((x) => x.destinationId === d.id && x.date === localDateNow(d.timeZone)));
  return h('div', {},
    pageHead({ eyebrow: trip.name, title: `${greeting()}${first ? `, ${first}` : ''}` }),
    searchLauncher(ctx, trip, sections),
    sinceLastCard(ctx, trip),
    h('h3', { class: 'section-title' }, todays.length > 1 ? `Today's tours (${todays.length})` : todays.length === 1 ? 'Today\'s tour' : 'Next tour'),
    next,
    otherRows.length > 0 ? h('h3', { class: 'section-title' }, 'The rest of today') : null,
    otherRows.length > 0 ? h('div', { class: 'timeline' }, otherRows) : null,
    ...jobsBlock,
    // "Needs attention" only when something does: a calm page says so in one line.
    attention.length > 0 ? h('h3', { class: 'section-title section-title--alert' }, `Needs attention (${attention.length})`) : null,
    attention.length > 0 ? h('div', { class: 'menu' }, attention) : h('p', { class: 'all-clear' }, 'Nothing else needs your attention.'),
    program.length > 0 ? h('h3', { class: 'section-title' }, 'Program of the day') : null,
    // No programme written for today yet: one tap to start it (v0.164.0, owner: the Adventure Guides keep the daily programme; it feeds the guest
    // app, the 15-minute reminders and the screens, and replaces the printed sheet on the desk).
    program.length === 0 && role !== 'viewer' && todayDestination ? h('div', { class: 'menu' }, row(`${base}/settings/program/${todayDestination.id}`, 'Program of the day', `Nothing written for today in ${todayDestination.name} yet: add the onboard activities, the briefing, all aboard…`)) : null,
    ...program,
    // The simple version of the app (a colleague the owner has not unlocked, Settings > Team) stops here: the day, the roll call, what waits. Nothing else.
    role === 'viewer' || simple ? null : h('h3', { class: 'section-title' }, 'Often used'),
    role === 'viewer' || simple ? null : h('div', { class: 'menu' },
      h('button', { class: 'menu-row', type: 'button', onclick: () => sendSheet(ctx, trip) },
        h('span', { class: 'menu-text' }, h('span', { class: 'menu-label' }, 'Send a list or a sheet'), h('span', { class: 'menu-hint' }, 'Guest lists, reservation sheets')),
        h('span', { class: 'menu-side' }, h('span', { class: 'row-chev' }, '›'))),
      row(`${base}/settings/exports`, 'Documents', 'Everything already made: lists, cards and sheets')),
    h('p', { class: 'muted footer-note' }, `${tripDates(trip.start, trip.days)} · ${trip.guests.length} guests`));
}

// "Good morning" by the phone's own clock.
function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

// "Today", "Tomorrow", or the weekday and date, judged in the destination's own time zone.
function whenWord(date, timeZone) {
  const today = localDateNow(timeZone);
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return date === today ? 'Today' : date === tomorrow ? 'Tomorrow' : formatWeekdayDate(date);
}

// This person's job items for a trip (Today's "Your jobs", the red dot on the Today tab, the number on the app icon).
export function myJobItems(ctx, trip) {
  const jobs = jobsOf(trip, ctx.myEmail);
  if (!jobs.length || trip.archivedAt) return [];
  const today = localDateNow(trip.destinations.find((d) => trip.slots.some((x) => x.destinationId === d.id))?.timeZone ?? 'UTC');
  return jobTodo(trip, jobs, { today, guestMessages: ctx.guestMessagesFor?.(trip.id) ?? [], threads: ctx.guestThreadsFor?.(trip.id) ?? [] });
}

// "Since you last looked": what colleagues changed since this person last tapped "Got it" (sinceLast.js). Up to five lines, the rest counted.
// The first time a trip is opened on this phone, the moment is simply set: nothing was missed yet.
function sinceLastCard(ctx, trip) {
  const since = lastSeen(trip.id);
  if (!since) { markSeen(trip.id); return null; }
  const me = ctx.userFor?.(trip.id)?.id ?? ctx.owner?.id;
  const list = changesSince(ctx.journal(trip.id), since, me);
  if (list.length === 0) return null;
  const when = (iso) => new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return h('div', { class: 'since-card' },
    h('div', { class: 'since-head' }, `Since you last looked · ${list.length} change${list.length === 1 ? '' : 's'}`),
    h('ul', { class: 'since-list' }, list.slice(0, 5).map((c) => h('li', {}, h('span', {}, c.text), h('small', {}, `${c.who} · ${when(c.at)}`)))),
    list.length > 5 ? h('p', { class: 'muted' }, `And ${list.length - 5} more${ctx.roleFor(trip.id) === 'owner' ? ', in Menu › Settings › Advanced › Journal' : ''}.`) : null,
    h('button', { class: 'btn', type: 'button', onclick: () => { markSeen(trip.id); ctx.refresh(); } }, 'Got it'));
}

// Today's other tours and the dinners of today, as one list by time: [{ time 'HH:MM', title, detail, href, past }]. A dinner is one line per restaurant and
// seating, with how many guests. `past`: the moment is over (a tour or dinner that began more than 30 minutes ago), judged in the place's own time.
export function dayTimeline(trip, tours, now = new Date()) {
  const base = `#/trip/${trip.id}`;
  const clockIn = (zone) => dateFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(now.getTime() - 30 * 60000));
  const items = [];
  for (const t of tours) {
    const slot = trip.slots.find((x) => x.id === t.slotId); const d = trip.destinations.find((x) => x.id === slot.destinationId);
    const time = t.startsAt ? formatTime(t.startsAt, d.timeZone) : '';
    const count = countIn(trip, t);
    items.push({ time, title: t.name, detail: [t.meeting, `${count} guest${count === 1 ? '' : 's'}`].filter(Boolean).join(' · '), href: `${base}/use/destination/${d.id}/${slot.id}`, past: Boolean(time) && time < clockIn(d.timeZone) });
  }
  const todaySlots = new Set(trip.slots.filter((x) => { const d = trip.destinations.find((y) => y.id === x.destinationId); return x.date && x.date === localDateNow(d?.timeZone ?? 'UTC'); }).map((x) => x.id));
  const dinners = new Map();
  for (const b of trip.dinnerBookings ?? []) {
    if (!todaySlots.has(b.slotId)) continue;
    const r = trip.restaurants.find((x) => x.id === b.restaurantId); if (!r) continue;
    const key = `${r.id}|${b.seating}`;
    if (!dinners.has(key)) dinners.set(key, { r, slotId: b.slotId, seating: b.seating, count: 0 });
    dinners.get(key).count += dinnerCountIn(trip, b);
  }
  for (const { r, slotId, seating, count } of dinners.values()) {
    if (count === 0) continue;
    const slot = trip.slots.find((x) => x.id === slotId); const d = trip.destinations.find((x) => x.id === slot.destinationId);
    items.push({ time: seating ?? '', title: `Dinner at ${r.name}`, detail: `${count} guest${count === 1 ? '' : 's'}`, href: `${base}/use/dining/${d.id}/${slot.id}`, past: Boolean(seating) && seating < clockIn(d.timeZone) });
  }
  // Special requests confirmed for today (v0.155.0): "16:30 · Massage · Anna A.".
  for (const x of trip.services ?? []) {
    if (x.status !== 'confirmed' || !x.confirmed?.date) continue;
    const d = trip.destinations.find((y) => y.id === x.destinationId);
    if (!d || x.confirmed.date !== localDateNow(d.timeZone)) continue;
    const who = x.guestIds.map((id) => trip.guests.find((g) => g.id === id)).filter(Boolean).map((g) => `${g.first} ${g.last.slice(0, 1)}.`).join(', ');
    items.push({ time: x.confirmed.time ?? '', title: `${x.title || kindLabel(x.kind)} · ${who}`, detail: [x.confirmed.place, x.confirmed.provider].filter(Boolean).join(' · ') || d.name, href: `${base}/use/services/${x.id}`, past: Boolean(x.confirmed.time) && x.confirmed.time < clockIn(d.timeZone) });
  }
  return items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
}
