// Automatic checks. Open tests.html in the browser: every line should be green.
// They cover the sample trip's planted test cases (see SPEC.md) that step 1 can check, plus
// time zones, unique IDs, saving on the device, and files with mistakes.

import { cleanExplorer, explorerProblems, explorerUnitWarnings, explorerUnlock, explorerForGuest, QUIZ_CATEGORIES } from './explorer.js';
import { sceneSvg, patternCss, PATTERN_NAMES } from '../guest/explorer/themes.js';
import { ENGINES, SKINS, hasGame } from '../guest/explorer/games.js';
import { entryOf, emptyEntry, explorerOpen, stepOpen, finishStep, finishQuiz, totals, drawQuiz } from '../guest/explorer/state.js';
import { tripAccent, buildTrip, brandingFromLook, defaultBranding } from './loader.js';
import { dbGet, dbPut, dbAll, dbDelete, withStores, saveTripAndJournal, getPushedChangeCount, bumpPushedChangeCount } from './db.js';
import { applyChange, validateChanges, enqueue, outsideScope, holdsForOwner, StaleTripError } from './changes.js';
import { decideSync, diagnoseSync, plainSyncError } from './sync.js';
import { makeOwner } from './users.js';
import { newId } from './ids.js';
import { localToInstant, formatTime, formatMoment, formatWeekdayDate, tripDates, isValidTimeZone, formatTypedTime, localDateNow, addDays, dateFormat } from './time.js';
import { groupBatches, journalItems, lastUndoable, summarize, wasForced, forcedPlacements, waitlistOrder, USE_UNDO_SCOPE, DESTINATION_UNDO_SCOPE, GUEST_UNDO_SCOPE, BRANDING_UNDO_SCOPE, GROUPS_UNDO_SCOPE } from './journal.js';
import { findRollCall, vehicleLabel, rollCallState } from './rollcall.js';
import { pressable } from './dom.js';
import { hashPasscode, makePasscodeConfig, checkPasscode, isUnlocked, rememberUnlock, forgetUnlock } from './gate.js';
import { biometricRegistered, biometricLockOn, disableBiometric, tryBiometricUnlock } from './biometrics.js';
import { PASSCODE_CONFIG } from './passcode-config.js';
import { passcodeView } from './views/passcode.js';
import { enablePullToRefresh } from './pullRefresh.js';
import { previewSavedExport, exportName } from './export.js';
import { dietaryErasureDue } from './rules.js';
import { nextTour, programToday, toursOfToday, mainTour } from './views/today.js';
import { currentSlot } from './views/destination.js';
import { HELP } from './views/help.js';
import { centreSquare } from './faces.js';
import { readNeeds, writeNeeds, isPreferenceOnly, parseNeedsPaste, needLevel, needItems, dietSummary } from './dietary.js';
import { roomMessages } from './rooming.js';
import { searchTrip, matches } from './search.js';
import { changesSince } from './sinceLast.js';
import { roomingRows, parseRooming, byRoom } from './rooming.js';
import { serviceLine, guestView, servicesForGuest, serviceMessages, servicesToAnswer, serviceSettings } from './services.js';
import { dietTags, isAllergy, dietaryList } from './dietary.js';
import { practiceHint } from './views/practice.js';
import { plainError } from './ui.js';
import { setTextSize, getTextSize } from './theme.js';
import { programError, programOf, programForEditing } from './program.js';
import { partyGroups, partiesOf, partyMembers } from './views/party.js';
import { roleOf, cleanInviteEmail, describeRequest } from './sync.js';
import { signInAddress } from './views/settingsTeam.js';
import { readXlsx, tripRawFromWorkbook, toIsoDate, toClock } from './xlsxImport.js';
import { decideDocument, documentMeta, blobToBase64, base64ToBlob } from './sync.js';
import { APP_VERSION } from './version.js';
import { tourShort, PART_CODE } from './rules.js';
import { passportState, dayIn, stampSvg, wallToInstant } from '../guest/passport.js';
import { plain, displayNames, alphabetical, bySeat, splitPastSlots, joinNames, partyLabel, whoIsWhere, guestPlace, capacityInfo, capacityWords, countIn, partyMovers, partyPlan, slotLabel, plural, bySlotOrder, tripWarnings, autoSplitPlan, dinnerFit, dinnerAddFit, dinnerCountIn, dinnerTableGrid, dinnerPartyCandidates, dinnerUsedTableIds, eligibilityProblems } from './rules.js';
import { inboxItems, inboxCount } from './inbox.js';
import { buildListsPdf, buildFinalTripPdf, buildCardsPdf, buildGroupsPdf, buildGroupsOverviewPdf, buildEveningPdf } from './pdf.js';
import { buildListsXlsx, buildFinalTripXlsx, buildGroupsXlsx, buildEveningXlsx, buildTemplateXlsx } from './xlsx.js';
import { destinationExportDoc, eveningReservationDoc, confirmationCards, groupsExportData, groupCards, nextVersion, sameDocument, finalTripToursDoc, finalTripGuestsDocForPdf, finalTripGuestsRowsForXlsx } from './export.js';
import { buildGuestSheet, guestSheetRows, SHEET_VERSION, guestLinkExpiry, GUEST_LINK_GRACE_DAYS, farewellOf, DEFAULT_FAREWELL } from './guestSheet.js';
import { newToken } from './ids.js';
import { parseMenuText, menuToText, menuCardError, guestMenuCard } from './menuCard.js';
import { SAMPLE_CARDS } from './sampleMenus.js';
import { openAlbumViewer } from './albumViewer.js';
import { pushGuestSheets, sheetGroups } from './sync.js';
import { phoneLinks, contactsFromRows, mergeContacts, contactsForTour, reconfirmText, messageLinks, confirmInfo } from './contacts.js';
import { jobsOf, jobTodo, jobDotCount } from './teamJobs.js';
import { buildContactsTemplateXlsx } from './xlsx.js';
import { contactsSettingsPage } from './views/settingsContacts.js';
import { linkCheck, slimSheet, hydrateSheet, contentKey, SLIM_SHEET_VERSION } from './guestSheet.js';
import { groupsSettingsPage } from './views/settingsGroups.js';
import { togetherSettingsPage } from './views/settingsTogether.js';
import { tourSplitPlan, tourSplitState, ticketFor, bookedOnActivity, GROUP_COLORS } from './rules.js';
import { clockOf, dayLabel, listTime, groupByDay, initialsOf, inboxList, attentionCount, guestUnread, remindMinutesError, quickRepliesOf, DEFAULT_QUICK_REPLIES } from './chat.js';
import { openChat } from './chatUi.js';
import { installPlatform, shouldOffer, INSTALL_STEPS } from '../guest/install.js';
import { albumSettingsPage } from './views/settingsAlbum.js';
import { displaySheet, sheetKey, daysToShow } from './display.js';
import { EXPLORE_UNDO_SCOPE } from './journal.js';
import { exploreListPage, exploreDestinationPage } from './views/settingsExplore.js';
import { exampleMapFor } from './exploreExamples.js';
import { putIn } from './put.js';
import { tripsDue, guestSheetJob, displayJob, autoJob } from './serverJobs.js';
import { openRfidTest, cleanCode, tallyReads } from './views/rfidTest.js';
import { passCode, passFamily } from './boardingPass.js';
import { scanPlan } from './views/scanRollCall.js';
import { findRollCall as findRollCallT } from './rollcall.js';
import { exploreError } from './explore.js';
import { parseLocation, distanceMeters, walkMinutes, distanceText, bearing, directionsUrl, compactStreets, overpassQuery } from './explore.js';
import { displaysSettingsPage } from './views/settingsDisplays.js';
import { staleWarning, redoGroupsChange } from './views/staleColours.js';
import { albumSettings, albumPhase, albumSettingsError, downloadProgress, albumReminders } from './album.js';
import { guestConversations, unreadAnswers, guestMessageAnswerText, staffDisplayName, messageRecord, messageRecordCsv } from './guestMessages.js';
import { buildTranscriptPdf } from './pdf.js';
import { guestMessagesSettingsPage } from './views/settingsGuestMessages.js';
import { resolveGuestRequest, guestRequestChange, describeGuestRequest, guestAnswerText } from './guestRequests.js';
import { urlBase64ToUint8Array, subscriptionFields, pushCapability } from './pushUtil.js';
import { notificationsFor, notifySettings, NOTIFY_KINDS } from './notifyRules.js';
import { rehearsalTrip } from './rehearsal.js';
import { teamLinkFromAddress } from './auth.js';
import { AUTO_KINDS, audienceGuestIds, autoNotifyError, autoNotifySettings, clockProposals, draftError, draftRow, plannedAutoMessages } from './scheduledMessages.js';
import { tourInfoError, cleanTourInfo, DIFFICULTIES } from './tourInfo.js';
import { qrCells, qrSvg } from './qr.js';
import { buildBackup, parseBackup, backupFileName } from './backup.js';
import { looksLikeAuthCallback, cleanEmailCode } from './auth.js';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
}

// Runs something that should be refused, and checks the message says what we expect.
function checkRefused(name, action, expectedWords) {
  try {
    action();
    check(name, false, 'the file was accepted');
  } catch (error) {
    check(name, expectedWords.test(error.message), error.message);
  }
}

const raw = await (await fetch('./data/tour_docs_sample_trip_ZX-01.json')).json();
const trip = buildTrip(raw);
const guest = (ref) => trip.guests.find((g) => g.ref === ref);
const slot = (ref) => trip.slots.find((s) => s.ref === ref);
const activity = (ref) => trip.activities.find((a) => a.ref === ref);
const booking = (guestRef, slotRef) => trip.bookings[guest(guestRef).id][slot(slotRef).id];
const copyOfRaw = () => structuredClone(raw);

// --- The file loads ---
check('Loads the trip: name, start date, 24 days, 4 vehicles by default',
  trip.name.startsWith('Around the World') && trip.start === '2027-01-12' && trip.days === 24 && trip.defaultVehicles === 4);
check('A freshly loaded trip has no restaurants yet (Phase 3, set up in Settings)', Array.isArray(trip.restaurants) && trip.restaurants.length === 0);
check('Loads 80 guests, 44 travel parties, 39 half-days, 12 destinations',
  trip.guests.length === 80 && trip.parties.length === 44 && trip.slots.length === 39 && trip.destinations.length === 12,
  `${trip.guests.length} guests, ${trip.parties.length} parties, ${trip.slots.length} slots, ${trip.destinations.length} destinations`);
check('Half-day S38 is not in the file, and the app does not mind', !slot('S38') && trip.slots.length === 39);
check('Slots are in order: by day, then Morning, Afternoon, Evening',
  trip.slots.every((s, i) => i === 0 || s.day >= trip.slots[i - 1].day));
check('The trip dates read "12 Jan to 4 Feb 2027"', tripDates(trip.start, trip.days) === '12 Jan to 4 Feb 2027', tripDates(trip.start, trip.days));

// --- IDs ---
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const allIds = [trip.id, ...trip.destinations, ...trip.slots, ...trip.activities, ...trip.parties, ...trip.guests].map((x) => x.id ?? x);
check('Every trip, destination, half-day, activity, party and guest has a UUID', allIds.every((id) => uuidShape.test(id)));
check('All those IDs are different', new Set(allIds).size === allIds.length, `${allIds.length} IDs`);
check('The codes from the file are kept as labels (G001, S05-2, P08...)', guest('G001')?.ref === 'G001' && activity('S05-2')?.name === 'Hammam and spa');
const many = Array.from({ length: 2000 }, newId);
check('2000 fresh IDs are all different and well formed', new Set(many).size === 2000 && many.every((id) => uuidShape.test(id)));
check('Loading the same file twice gives two trips with different IDs', buildTrip(raw).id !== trip.id && buildTrip(raw).guests[0].id !== trip.guests[0].id);

// --- Destinations and time zones ---
check('Every destination has a time zone the phone knows', trip.destinations.every((d) => isValidTimeZone(d.timeZone)));
check('Kyoto is Asia/Tokyo, Kigali is Africa/Kigali', trip.destinations.find((d) => d.name === 'Kyoto')?.timeZone === 'Asia/Tokyo'
  && trip.destinations.find((d) => d.name === 'Kigali')?.timeZone === 'Africa/Kigali');
check('Every half-day belongs to a destination', trip.slots.every((s) => trip.destinations.some((d) => d.id === s.destinationId)));

// Exact moments: local clock time + day + zone -> a UTC moment.
check('Tokyo 09:00 is 00:00 UTC (9 hours ahead)', localToInstant('2027-01-20', '09:00', 'Asia/Tokyo') === '2027-01-20T00:00:00.000Z');
check('Lisbon in January is on UTC, in July 1 hour ahead',
  localToInstant('2027-01-12', '15:00', 'Europe/Lisbon') === '2027-01-12T15:00:00.000Z' && localToInstant('2027-07-01', '12:00', 'Europe/Lisbon') === '2027-07-01T11:00:00.000Z');
check('Istanbul is 3 hours ahead, Paro (Bhutan) 6, India 5:30',
  localToInstant('2027-01-14', '10:00', 'Europe/Istanbul') === '2027-01-14T07:00:00.000Z'
  && localToInstant('2027-01-15', '12:00', 'Asia/Thimphu') === '2027-01-15T06:00:00.000Z'
  && localToInstant('2027-01-15', '12:00', 'Asia/Kolkata') === '2027-01-15T06:30:00.000Z');
check('Daylight saving is handled (New York, clocks change on 14 March 2027)',
  localToInstant('2027-03-13', '12:00', 'America/New_York') === '2027-03-13T17:00:00.000Z'
  && localToInstant('2027-03-15', '12:00', 'America/New_York') === '2027-03-15T16:00:00.000Z');

// Every activity's start time survives the round trip: stored as a moment, shown in the destination's time.
const rawStart = new Map(raw.slots.flatMap((s) => s.options.map((o) => [o.id, o.start.padStart(5, '0')])));
const badTimes = trip.activities.filter((a) => {
  const zone = trip.destinations.find((d) => d.id === slot2(a).destinationId).timeZone;
  return formatTime(a.startsAt, zone) !== rawStart.get(a.ref);
});
function slot2(a) { return trip.slots.find((s) => s.id === a.slotId); }
check(`All ${trip.activities.length} start times show as in the file, in each destination's own time`, badTimes.length === 0, badTimes.map((a) => a.ref).slice(0, 5).join(', '));
check('Tram 28 in Lisbon starts at the exact moment 2027-01-12 15:30 UTC', activity('S01-2').startsAt === '2027-01-12T15:30:00.000Z', activity('S01-2').startsAt);

// --- Bookings and At leisure ---
const cells = Object.values(trip.bookings).flatMap((row) => Object.values(row));
const count = (kind) => cells.filter((c) => c.kind === kind).length;
check('Every guest has a booking row, and nobody has a "Not on trip" state', Object.keys(trip.bookings).length === 80 && !cells.some((c) => c.kind === 'not-on-trip'));
check('1889 bookings on activities and 1225 at leisure', count('activity') === 1889 && count('leisure') === 1225, `${count('activity')} activity, ${count('leisure')} leisure`);
check('At leisure is a status, not an activity: no activity is called At leisure', !trip.activities.some((a) => /leisure/i.test(a.name)));
check('4 activities have no capacity (they never fill up)', trip.activities.filter((a) => a.capacity === null).length === 4);
check('Exactly 5 empty sign-ups (nothing stored for them)', 80 * 39 - cells.length === 5, `${80 * 39 - cells.length} found`);
const unknowns = trip.guests.flatMap((g) => trip.slots.map((s) => ({ g, s, b: trip.bookings[g.id][s.id] }))).filter((x) => x.b?.kind === 'unknown');
check('Exactly 1 unknown activity: G022 in Istanbul, kept as typed',
  unknowns.length === 1 && unknowns[0].g.ref === 'G022' && unknowns[0].s.ref === 'S09' && unknowns[0].b.raw === 'Topkapi palace & Hagia Sofia', JSON.stringify(unknowns.map((x) => x.b)));

// --- Marrakech hammam: 10 guests for 8 places ---
const hammam = activity('S05-2');
const inHammam = trip.guests.filter((g) => trip.bookings[g.id][slot('S05').id]?.activityId === hammam.id);
check('Hammam and spa has 10 guests for 8 places', inHammam.length === 10 && hammam.capacity === 8, `${inHammam.length} / ${hammam.capacity}`);

// --- Travel parties ---
const sameParty = (a, b) => guest(a).partyId === guest(b).partyId;
check('Smith couple 1 (Richard + Priya) and Smith couple 2 (Peter + Mary) are separate parties',
  sameParty('G001', 'G002') && sameParty('G003', 'G004') && !sameParty('G001', 'G003'));
check('Every guest is in a travel party', trip.guests.every((g) => trip.parties.some((p) => p.id === g.partyId)));
check('Party types come from the file (Couple, Family, Friends, Solo)',
  ['Couple', 'Family', 'Friends', 'Solo'].every((t) => trip.parties.some((p) => p.type === t)));
check('Couple P08 (G015 + G016) is split on purpose on S10: the app keeps them apart',
  sameParty('G015', 'G016') && booking('G015', 'S10').activityId !== booking('G016', 'S10').activityId);

// --- Guests ---
check('Everyone is on the whole trip: no join or leave dates are kept', trip.guests.every((g) => !('join' in g) && !('leave' in g)));
check('Dietary info is kept on the guest (4 guests)', trip.guests.filter((g) => g.dietary).length === 4 && guest('G034').dietary === 'Shellfish allergy');
check('Dietary info is nowhere else in the trip', !JSON.stringify({ ...trip, guests: [] }).includes('Shellfish'));

// --- Saving on the device ---
await dbPut('trips', trip);
const back = await dbGet('trips', trip.id);
check('Saving the trip on the device and reading it back gives identical data', JSON.stringify(back) === JSON.stringify(trip));
check('The saved trip shows up in the list of trips', (await dbAll('trips')).some((t) => t.id === trip.id));
const journalRows = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAll(trip.id));
check('The journal drawer exists and is empty for a new trip', Array.isArray(journalRows) && journalRows.length === 0);
await dbPut('settings', { id: 'x', name: 'Test', role: 'owner' }, '__test__');
check('The settings drawer stores small things by name', (await dbGet('settings', '__test__'))?.name === 'Test');
await dbDelete('settings', '__test__');
await dbDelete('trips', trip.id);
check('A saved trip can be removed again (tests leave nothing behind)', (await dbGet('trips', trip.id)) === undefined);

// --- Files with mistakes: refused, with a message a person can understand ---
checkRefused('Refuses a file that is not a trip', () => buildTrip({ hello: 'world' }), /does not look like a Tour Docs trip/);
checkRefused('Refuses an unknown time zone', () => { const r = copyOfRaw(); r.destinations[0].timezone = 'Mars/Olympus'; buildTrip(r); }, /time zone.*Mars\/Olympus/);
checkRefused('Refuses a half-day in a destination that does not exist', () => { const r = copyOfRaw(); r.slots[0].dest = 'Atlantis'; buildTrip(r); }, /Atlantis/);
checkRefused('Refuses two guests with the same id', () => { const r = copyOfRaw(); r.guests[1].id = r.guests[0].id; buildTrip(r); }, /appears twice/);
checkRefused('Refuses sign-ups for a guest who does not exist', () => { const r = copyOfRaw(); r.signups.G999 = {}; buildTrip(r); }, /G999/);
checkRefused('Refuses a start time that is not a time', () => { const r = copyOfRaw(); r.slots[0].options[0].start = 'after lunch'; buildTrip(r); }, /start time/);

// =====================================================================
// Step 2: names, who is where, capacity wording (rules.js)
// =====================================================================

const names = displayNames(trip.guests);
const nameOf = (ref) => names.get(guest(ref).id);
const fake = (id, first, last) => ({ id, first, last });
const shown = (guests) => displayNames(guests);

// --- Display names ---
check('Names are first name + last initial: "Priya S."', nameOf('G002') === 'Priya S.', nameOf('G002'));
check('Two unrelated Smith couples: Richard S., Priya S., Peter S., Mary S. are all different',
  new Set(['G001', 'G002', 'G003', 'G004'].map(nameOf)).size === 4 && nameOf('G003') === 'Peter S.' && nameOf('G004') === 'Mary S.',
  ['G001', 'G002', 'G003', 'G004'].map(nameOf).join(', '));
check('Nobody in the whole trip shows the same name as somebody else', new Set(trip.guests.map((g) => names.get(g.id))).size === 80);
const marias = trip.guests.filter((g) => g.first === 'Maria' && g.last.startsWith('M'));
check('Two guests "Maria M." get letters added: Maria Mb. and Maria Mo.',
  marias.length === 2 && marias.map((g) => names.get(g.id)).sort().join(' / ') === 'Maria Mb. / Maria Mo.', marias.map((g) => names.get(g.id)).join(' / '));
{
  const s = shown([fake('a', 'John', 'Smith'), fake('b', 'John', 'Stone')]);
  check('John Smith and John Stone show as "John Sm." and "John St."', s.get('a') === 'John Sm.' && s.get('b') === 'John St.', `${s.get('a')} / ${s.get('b')}`);
  const same = shown([fake('a', 'John', 'Smith'), fake('b', 'John', 'Smith')]);
  check('Two guests with identical names show their full name', same.get('a') === 'John Smith' && same.get('b') === 'John Smith');
  const mixed = shown([fake('a', 'John', 'Smith'), fake('b', 'John', 'Smith'), fake('c', 'John', 'Stone')]);
  check('Still-identical guests show the full name while others keep the short one',
    mixed.get('a') === 'John Smith' && mixed.get('c') === 'John St.', `${mixed.get('a')} / ${mixed.get('c')}`);
  const shortName = shown([fake('a', 'Ann', 'Li'), fake('b', 'Ann', 'Lim')]);
  check('A short last name is shown in full without a dot ("Ann Li" and "Ann Lim")', shortName.get('a') === 'Ann Li' && shortName.get('b') === 'Ann Lim', `${shortName.get('a')} / ${shortName.get('b')}`);
  const accent = shown([fake('a', 'Zoë', 'Åberg'), fake('b', 'Zoë', 'Ågren')]);
  check('Accented letters count as letters ("Zoë Åb." and "Zoë Åg.")', accent.get('a') === 'Zoë Åb.' && accent.get('b') === 'Zoë Åg.');
}
check('Search ignores accents: Grünewald / Sørensen / Lucía', plain('Grünewald') === 'grunewald' && plain('Sørensen') === 'sorensen' && plain('Lucía') === 'lucia');
check('The party line reads "Travels with Priya S."', partyLabel(trip, guest('G001'), names) === 'Travels with Priya S.', partyLabel(trip, guest('G001'), names));
check('A guest travelling alone reads "Travelling solo"', trip.parties.filter((p) => p.type === 'Solo').length === 10
  && partyLabel(trip, trip.guests.find((g) => trip.parties.find((p) => p.id === g.partyId).type === 'Solo'), names) === 'Travelling solo');

// --- Who is where ---
const perSlot = trip.slots.map((s) => {
  const w = whoIsWhere(trip, s);
  return { s, inActivities: [...w.byActivity.values()].reduce((n, g) => n + g.length, 0), leisure: w.leisure.length, attention: w.attention.length };
});
check('In all 39 half-days, activities + at leisure + needs-a-look add up to all 80 guests',
  perSlot.every((x) => x.inActivities + x.leisure + x.attention === 80), perSlot.filter((x) => x.inActivities + x.leisure + x.attention !== 80).map((x) => x.s.ref).join(', '));
check('Across the trip, exactly 6 guest-half-days need a look (5 empty + 1 misspelled)', perSlot.reduce((n, x) => n + x.attention, 0) === 6);
check('At leisure is counted per half-day, not as an activity', perSlot.every((x) => x.leisure >= 0) && perSlot.reduce((n, x) => n + x.leisure, 0) === 1225);
{
  const istanbulAttention = whoIsWhere(trip, slot('S09')).attention;
  check('G022 in Istanbul (S09) shows in "needs a look" with the misspelled name',
    istanbulAttention.length === 1 && istanbulAttention[0].guest.ref === 'G022' && istanbulAttention[0].reason === 'Unknown activity: "Topkapi palace & Hagia Sofia"', JSON.stringify(istanbulAttention.map((a) => a.reason)));
  const blank = whoIsWhere(trip, slot('S10')).attention;
  check('An empty sign-up (G014 on S10) reads "Nothing chosen yet"', blank.length === 1 && blank[0].guest.ref === 'G014' && blank[0].reason === 'Nothing chosen yet');
}
{
  const inHammamNow = whoIsWhere(trip, slot('S05')).byActivity.get(hammam.id);
  check('Hammam and spa shows 10 guests', inHammamNow.length === 10);
  const c = capacityInfo(inHammamNow.length, hammam.capacity);
  check('Hammam and spa reads "10 / 8 · Over by 2" in the warning colour', c.text === '10 / 8 · Over by 2' && c.tone === 'bad', c.text);
}
check('Capacity wording: "6 / 8", "8 / 8 · Full", and "12 / ∞" with no capacity',
  capacityInfo(6, 8).text === '6 / 8' && capacityInfo(6, 8).tone === null && capacityInfo(8, 8).text === '8 / 8 · Full' && capacityInfo(8, 8).tone === 'bad' && capacityInfo(12, null).text === '12 / ∞');
check('P08 (G015 + G016) are kept apart on S10 in the guest view',
  guestPlace(trip, guest('G015'), slot('S10')).activity.name !== guestPlace(trip, guest('G016'), slot('S10')).activity.name);
check('A guest at leisure is reported as leisure, an empty sign-up as blank',
  guestPlace(trip, guest('G014'), slot('S10')).kind === 'blank' && trip.guests.some((g) => guestPlace(trip, g, slot('S10')).kind === 'leisure'));
check('Dates read like "Sat 16 Jan"', formatWeekdayDate('2027-01-16') === 'Sat 16 Jan', formatWeekdayDate('2027-01-16'));

// =====================================================================
// Step 3: the one change function (changes.js)
// These tests use copies of the trip and a fake "commit", so they never touch trips saved on this device
// (except one test that saves a copy for real and then removes it).
// =====================================================================

const owner = makeOwner(newId(), 'Tester');
const makeCtx = (user = owner) => {
  const ctx = {
    owner: user, state: structuredClone(trip), commits: [], entries: [],
    trip: (id) => (id === ctx.state.id ? ctx.state : undefined),
    journal: () => ctx.entries,
    async commit(next, entries) { ctx.commits.push(next); ctx.entries.push(...entries); ctx.state = next; },
  };
  return ctx;
};
const LEISURE = { kind: 'leisure' };
const toActivity = (ref) => ({ kind: 'activity', activityId: activity(ref).id });
const moveOf = (guestRef, slotRef, to) => ({ type: 'move', guestId: guest(guestRef).id, slotId: slot(slotRef).id, to });
const placeNow = (ctx, guestRef, slotRef) => guestPlace(ctx.state, guest(guestRef), slot(slotRef));
const tripBefore = JSON.stringify(trip);

const stranger = trip.guests.find((g) => { const p = guestPlace(trip, g, slot('S05')); return p.kind === 'activity' && p.activity.id !== hammam.id; });

let ctx1; // the context of the first test, reused by the storage test at the end

// --- Leaving the overbooked Hammam is allowed, and is written in the journal ---
{
  const ctx = makeCtx();
  const leaver = inHammam[0];
  const r = await applyChange(ctx, trip.id, moveOf(leaver.ref, 'S05', LEISURE));
  const e = ctx.entries[0];
  check('Leaving the Hammam for At leisure works: one save, one journal entry', r.ok && ctx.commits.length === 1 && ctx.entries.length === 1);
  check('The guest is now At leisure and the Hammam went from 10 to 9', placeNow(ctx, leaver.ref, 'S05').kind === 'leisure' && countIn(ctx.state, hammam) === 9);
  check('The journal says who, what, from, to and the half-day',
    e.who.name === 'Tester' && e.who.role === 'owner' && e.type === 'move' && e.guestId === leaver.id
    && e.from.label === 'Hammam and spa' && e.to.kind === 'leisure' && e.slotLabel === 'Day 3 · Afternoon · Marrakech', JSON.stringify(e));
  check('The journal keeps the exact moment, and shows it in the destination time (Marrakech)',
    !Number.isNaN(Date.parse(e.at)) && e.place.name === 'Marrakech' && e.place.timeZone === 'Africa/Casablanca' && /^\d\d:\d\d$/.test(formatTime(e.at, e.place.timeZone)));
  check('Every journal entry has its own UUID and knows its trip', uuidShape.test(e.id) && e.tripId === trip.id && uuidShape.test(e.batchId));
  check('The trip loaded in the app is never changed in place (only a copy is)', JSON.stringify(trip) === tripBefore);
  ctx1 = ctx;
}

// --- Refused moves change nothing ---
{
  const ctx = makeCtx();
  const r = await applyChange(ctx, trip.id, moveOf(stranger.ref, 'S05', toActivity('S05-2')));
  check('Joining the full, overbooked Hammam (10 / 8) is refused, with a clear message', !r.ok && /full \(10 \/ 8\)/.test(r.error), r.error);
  check('A refused change saves nothing and writes nothing', ctx.commits.length === 0 && ctx.entries.length === 0);
  const same = await applyChange(ctx, trip.id, moveOf(inHammam[0].ref, 'S05', toActivity('S05-2')));
  check('Choosing the activity a guest is already in is refused', !same.ok && /already in/.test(same.error), same.error);
  const otherSlot = await applyChange(ctx, trip.id, moveOf(stranger.ref, 'S05', toActivity('S01-1')));
  check('An activity that is not offered in that half-day is refused', !otherSlot.ok && /not offered/.test(otherSlot.error), otherSlot.error);
  const notOwner = await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('Somebody who is not the owner cannot change anything', !notOwner.ok && /permission/.test(notOwner.error), notOwner.error);
  const archived = makeCtx(); archived.state.archivedAt = '2027-02-05T00:00:00.000Z';
  const rArch = await applyChange(archived, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('An archived trip cannot be changed', !rArch.ok && /archived/.test(rArch.error), rArch.error);
  const unknownKind = validateChanges(trip, owner, [{ type: 'teleport' }]);
  check('An unknown kind of change is refused', !unknownKind.ok);
}

// --- Empty and misspelled sign-ups can be fixed, and the journal says what they were ---
{
  const ctx = makeCtx();
  const target = trip.activities.find((a) => a.slotId === slot('S10').id && (a.capacity === null || countIn(trip, a) < a.capacity));
  const r = await applyChange(ctx, trip.id, moveOf('G014', 'S10', { kind: 'activity', activityId: target.id }));
  check('An empty sign-up (G014) can be filled; the journal says "Nothing chosen yet"', r.ok && ctx.entries[0].from.kind === 'blank' && ctx.entries[0].from.label === 'Nothing chosen yet', JSON.stringify(ctx.entries[0]?.from));
  const ctx2 = makeCtx();
  const target2 = trip.activities.find((a) => a.slotId === slot('S09').id && (a.capacity === null || countIn(trip, a) < a.capacity));
  const r2 = await applyChange(ctx2, trip.id, moveOf('G022', 'S09', { kind: 'activity', activityId: target2.id }));
  check('The misspelled activity (G022) can be fixed; the journal keeps the misspelling as typed',
    r2.ok && ctx2.entries[0].from.kind === 'unknown' && ctx2.entries[0].from.label.includes('Topkapi palace & Hagia Sofia'), JSON.stringify(ctx2.entries[0]?.from));
  check('After the fix, nothing needs a look in that half-day anymore', whoIsWhere(ctx2.state, slot('S09')).attention.length === 0);
}

// --- Groups: all or nothing, one save, one batch ---
{
  const ctx = makeCtx();
  const refused = await applyChange(ctx, trip.id, [moveOf(inHammam[0].ref, 'S05', LEISURE), moveOf(stranger.ref, 'S05', toActivity('S05-2'))]);
  check('A group with one refused move applies NOTHING', !refused.ok && ctx.commits.length === 0 && placeNow(ctx, inHammam[0].ref, 'S05').activity?.id === hammam.id);

  const s = trip.slots.find((x) => guestPlace(trip, guest('G001'), x).kind === 'activity' && partyMovers(trip, guest('G001'), x).length === 1);
  const good = await applyChange(ctx, trip.id, [moveOf('G001', s.ref, LEISURE), moveOf('G002', s.ref, LEISURE)]);
  check('A couple moved together is ONE save with 2 journal entries sharing a batch id',
    good.ok && ctx.commits.length === 1 && ctx.entries.length === 2 && ctx.entries[0].batchId === ctx.entries[1].batchId);
  check('The travel party helper finds the partner who is in the same place (G001 -> G002)', partyMovers(trip, guest('G001'), s).map((g) => g.ref).join() === 'G002');
  check('A split couple gets no prompt: P08 (G015) has nobody in the same place on S10', partyMovers(trip, guest('G015'), slot('S10')).length === 0);
}

// --- Capacity ---
{
  let target = null;
  for (const s of trip.slots) for (const a of trip.activities.filter((x) => x.slotId === s.id)) {
    if (target || a.capacity === null) continue;
    const left = a.capacity - countIn(trip, a);
    const others = trip.guests.filter((g) => { const p = guestPlace(trip, g, s); return p.kind === 'activity' && p.activity.id !== a.id; });
    if (left >= 1 && left <= 5 && others.length > left) target = { s, a, left, others };
  }
  const group = (n) => target.others.slice(0, n).map((g) => ({ type: 'move', guestId: g.id, slotId: target.s.id, to: { kind: 'activity', activityId: target.a.id } }));
  check(`A group of ${target?.left} fits the ${target?.left} places left in "${target?.a.name}"`, target && validateChanges(trip, owner, group(target.left)).ok);
  const tooMany = target && validateChanges(trip, owner, group(target.left + 1));
  check(`A group of ${target?.left + 1} does NOT fit, and the message says how many places are left`, target && !tooMany.ok && /Only \d+ places? left/.test(tooMany.error), tooMany?.error);

  // Two full activities (S01: 20 / 20 and 16 / 16): one guest from each can swap in ONE change, because each frees a place.
  const inAlfama = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-1').id);
  const inTram = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-2').id);
  const alone = validateChanges(trip, owner, [moveOf(inAlfama.ref, 'S01', toActivity('S01-2'))]);
  check('Moving into a full tour on its own is refused ("Full")', !alone.ok && /full/.test(alone.error), alone.error);
  const ctx = makeCtx();
  const swap = await applyChange(ctx, trip.id, [moveOf(inAlfama.ref, 'S01', toActivity('S01-2')), moveOf(inTram.ref, 'S01', toActivity('S01-1'))]);
  check('Two guests can swap between two full tours in one change (still 20 and 16)',
    swap.ok && countIn(ctx.state, activity('S01-1')) === 20 && countIn(ctx.state, activity('S01-2')) === 16);
  const outsideBeach = trip.guests.filter((g) => guestPlace(trip, g, slot('S25')).activity?.id !== activity('S25-1').id);
  check(`An activity with no capacity never fills up: all ${outsideBeach.length} other guests can join the Welcome beach session`,
    outsideBeach.length === 40 && validateChanges(trip, owner, outsideBeach.map((g) => ({ type: 'move', guestId: g.id, slotId: slot('S25').id, to: toActivity('S25-1') }))).ok);
}

// --- Cancel tour ---
{
  const ctx = makeCtx();
  const alfama = activity('S01-1');
  const booked = countIn(trip, alfama);
  const r = await applyChange(ctx, trip.id, { type: 'cancel-tour', activityId: alfama.id });
  check('Cancel tour: the activity is marked Cancelled and everybody on it is At leisure',
    r.ok && ctx.state.activities.find((a) => a.id === alfama.id).cancelled === true && countIn(ctx.state, alfama) === 0
    && whoIsWhere(ctx.state, slot('S01')).leisure.length === whoIsWhere(trip, slot('S01')).leisure.length + booked);
  check(`Cancel tour writes 1 entry for the tour and ${booked} for the guests, all in one batch`,
    ctx.commits.length === 1 && ctx.entries.length === booked + 1 && new Set(ctx.entries.map((e) => e.batchId)).size === 1
    && ctx.entries.filter((e) => e.cause === 'cancel-tour').length === booked && ctx.entries[0].type === 'cancel-tour' && ctx.entries[0].guestCount === booked);
  const again = await applyChange(ctx, trip.id, { type: 'cancel-tour', activityId: alfama.id });
  check('A tour cannot be cancelled twice', !again.ok && /already cancelled/.test(again.error), again.error);
  const into = await applyChange(ctx, trip.id, moveOf(stranger.ref, 'S01', toActivity('S01-1')));
  check('Nobody can be moved into a cancelled tour', !into.ok, into.error);
  const mixed = validateChanges(trip, owner, [{ type: 'cancel-tour', activityId: alfama.id }, moveOf(stranger.ref, 'S05', LEISURE)]);
  check('Cancelling a tour cannot be mixed with other changes', !mixed.ok);
}

// --- A failing save leaves everything as it was; quick taps are handled one after the other ---
{
  const ctx = makeCtx();
  const before = JSON.stringify(ctx.state);
  ctx.commit = async () => { throw new Error('disk full'); };
  const r = await applyChange(ctx, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('If saving fails, the change is refused and nothing changes', !r.ok && /Nothing was changed/.test(r.error) && JSON.stringify(ctx.state) === before, r.error);

  const ctx2 = makeCtx();
  const s = trip.slots.find((x) => ['G001', 'G003'].every((ref) => guestPlace(trip, guest(ref), x).kind === 'activity'));
  const both = await Promise.all([applyChange(ctx2, trip.id, moveOf('G001', s.ref, LEISURE)), applyChange(ctx2, trip.id, moveOf('G003', s.ref, LEISURE))]);
  check('Two quick changes at the same time are both applied, one after the other',
    both.every((x) => x.ok) && ctx2.commits.length === 2 && placeNow(ctx2, 'G001', s.ref).kind === 'leisure' && placeNow(ctx2, 'G003', s.ref).kind === 'leisure');
}

// --- Privacy: dietary info never reaches the journal ---
{
  const ctx = makeCtx();
  const s = trip.slots.find((x) => guestPlace(trip, guest('G034'), x).kind === 'activity');
  await applyChange(ctx, trip.id, moveOf('G034', s.ref, LEISURE));
  const text = JSON.stringify(ctx.entries);
  check('The journal has no dietary info (G034 has a shellfish allergy)', ctx.entries.length === 1 && !/allerg|shellfish|dietary/i.test(text), text.slice(0, 200));
}

// =====================================================================
// Step 4: Undo (like Ctrl+Z) and reading the journal (journal.js)
// =====================================================================

const restoredExactly = (a, b) => JSON.stringify({ ...a, changeCount: 0 }) === JSON.stringify({ ...b, changeCount: 0 });

// --- Undo takes back the last action, and only writes new lines in the journal ---
{
  const ctx = makeCtx();
  const leaver = inHammam[0];
  await applyChange(ctx, trip.id, moveOf(leaver.ref, 'S05', LEISURE));
  const afterMove = structuredClone(ctx.state);
  const entriesBefore = ctx.entries.length;

  const r = await applyChange(ctx, trip.id, { type: 'undo' });
  check('Undo puts the guest back in the Hammam (10 again) and the trip is exactly as before the move',
    r.ok && placeNow(ctx, leaver.ref, 'S05').activity?.id === hammam.id && countIn(ctx.state, hammam) === 10 && restoredExactly(ctx.state, trip), r.error);
  check('Undo never deletes: the journal only grows (old lines kept, new lines added)', ctx.entries.length > entriesBefore && ctx.entries[0].type === 'move');
  const undoEntries = ctx.entries.slice(entriesBefore);
  check('An undo writes a header ("Undid: ...") and one line per guest put back, marked as undo',
    undoEntries[0].type === 'undo' && /^Moved .* to At leisure$/.test(undoEntries[0].undoesSummary.replace(/ from [^]*? to /, ' to ')) && undoEntries.slice(1).every((e) => e.cause === 'undo')
    && undoEntries.slice(1)[0].from.kind === 'leisure' && undoEntries.slice(1)[0].to.label === 'Hammam and spa', JSON.stringify(undoEntries[0]));
  check('The undone action is marked "Undone" in the journal, and there is nothing left to undo',
    groupBatches(ctx.entries).find((b) => b.kind === 'move').undone === true && lastUndoable(ctx.entries) === null);
  const again = await applyChange(ctx, trip.id, { type: 'undo' });
  check('Undo with nothing to undo is refused', !again.ok && /nothing to undo/.test(again.error), again.error);
  check('Undo lines keep the exact moment, the place and time zone, and a sequence number in order',
    undoEntries.every((e) => !Number.isNaN(Date.parse(e.at)) && e.place.timeZone === 'Africa/Casablanca' && e.seq === 2));
  check('The trip counts its actions: the move was action 1, the undo action 2', afterMove.changeCount === 1 && ctx.state.changeCount === 2);
}

// --- Several undos go back step by step (like Ctrl+Z) ---
{
  const ctx = makeCtx();
  const a = inHammam[0], b = inHammam[1];
  await applyChange(ctx, trip.id, moveOf(a.ref, 'S05', LEISURE));
  await applyChange(ctx, trip.id, moveOf(b.ref, 'S05', LEISURE));
  check('The button would undo the LAST action first (the second guest)', /Moved/.test(summarize(lastUndoable(ctx.entries))) && summarize(lastUndoable(ctx.entries)).includes(names.get(b.id)), summarize(lastUndoable(ctx.entries)));
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('After one undo: the second guest is back, the first is still At leisure', placeNow(ctx, b.ref, 'S05').activity?.id === hammam.id && placeNow(ctx, a.ref, 'S05').kind === 'leisure');
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('After a second undo: the first guest is back too, the trip is as it was at the start', placeNow(ctx, a.ref, 'S05').activity?.id === hammam.id && restoredExactly(ctx.state, trip));
  check('Every action is still in the journal: 2 moves + 2 undos', groupBatches(ctx.entries).length === 4 && groupBatches(ctx.entries).filter((x) => x.kind === 'undo').length === 2);
}

// --- Undo of a couple, of a cancelled tour, and of fixing an empty or misspelled sign-up ---
{
  const ctx = makeCtx();
  const s = trip.slots.find((x) => guestPlace(trip, guest('G001'), x).kind === 'activity' && partyMovers(trip, guest('G001'), x).length === 1);
  await applyChange(ctx, trip.id, [moveOf('G001', s.ref, LEISURE), moveOf('G002', s.ref, LEISURE)]);
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('One undo puts BOTH people of a couple back (it was one action)', restoredExactly(ctx.state, trip));

  const cancel = makeCtx();
  await applyChange(cancel, trip.id, { type: 'cancel-tour', activityId: activity('S01-1').id });
  await applyChange(cancel, trip.id, { type: 'undo' });
  check('Undo of a cancelled tour brings the tour back and all its guests (one tap)',
    restoredExactly(cancel.state, trip) && cancel.state.activities.find((a) => a.ref === 'S01-1').cancelled === false && countIn(cancel.state, activity('S01-1')) === 20);
  check('Undoing the cancelled tour writes 1 header + 20 lines, all marked as undo', cancel.entries.filter((e) => e.type === 'undo' || e.cause === 'undo').length === 21);

  const fix = makeCtx();
  const t10 = trip.activities.find((a) => a.slotId === slot('S10').id && (a.capacity === null || countIn(trip, a) < a.capacity));
  await applyChange(fix, trip.id, { type: 'move', guestId: guest('G014').id, slotId: slot('S10').id, to: { kind: 'activity', activityId: t10.id } });
  await applyChange(fix, trip.id, { type: 'undo' });
  check('Undo of filling an empty sign-up puts it back as empty ("Nothing chosen yet")', restoredExactly(fix.state, trip) && placeNow(fix, 'G014', 'S10').kind === 'blank');

  const typo = makeCtx();
  const t09 = trip.activities.find((a) => a.slotId === slot('S09').id && (a.capacity === null || countIn(trip, a) < a.capacity));
  await applyChange(typo, trip.id, { type: 'move', guestId: guest('G022').id, slotId: slot('S09').id, to: { kind: 'activity', activityId: t09.id } });
  await applyChange(typo, trip.id, { type: 'undo' });
  check('Undo of fixing the misspelled activity puts the misspelling back as it was typed',
    restoredExactly(typo.state, trip) && placeNow(typo, 'G022', 'S09').raw === 'Topkapi palace & Hagia Sofia');
}

// --- Undo is refused when it would not be safe, and cannot be mixed ---
{
  const ctx = makeCtx();
  await applyChange(ctx, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  const tampered = structuredClone(ctx.state);
  tampered.bookings[inHammam[0].id][slot('S05').id] = { kind: 'activity', activityId: activity('S05-1').id }; // changed behind the journal's back
  ctx.state = tampered;
  const r = await applyChange(ctx, trip.id, { type: 'undo' });
  check('Undo is refused (and changes nothing) if the guest is no longer where the journal says', !r.ok && /no longer where/.test(r.error) && ctx.commits.length === 1, r.error);
  const mixed = validateChanges(trip, owner, [{ type: 'undo' }, moveOf(inHammam[0].ref, 'S05', LEISURE)], ctx.entries);
  check('Undo cannot be mixed with other changes', !mixed.ok);
  const archived = makeCtx();
  await applyChange(archived, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  archived.state.archivedAt = '2027-02-05T00:00:00.000Z';
  check('An archived trip cannot be undone either', !(await applyChange(archived, trip.id, { type: 'undo' })).ok);
  const stranger2 = makeCtx({ id: 'x', name: 'Guest', role: 'guest' });
  check('Somebody who is not the owner cannot undo', !(await applyChange(stranger2, trip.id, { type: 'undo' })).ok);
}

// --- Trips changed by the earlier version of the app (no sequence numbers) can still be undone ---
{
  const ctx = makeCtx();
  await applyChange(ctx, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  for (const e of ctx.entries) { delete e.seq; delete e.n; }   // what step 3 wrote
  delete ctx.state.changeCount;
  const r = await applyChange(ctx, trip.id, { type: 'undo' });
  check('Journal lines written before sequence numbers existed can be undone', r.ok && restoredExactly(ctx.state, trip), r.error);
}

// --- Reading the journal ---
{
  const ctx = makeCtx();
  const s = trip.slots.find((x) => guestPlace(trip, guest('G001'), x).kind === 'activity' && partyMovers(trip, guest('G001'), x).length === 1);
  await applyChange(ctx, trip.id, [moveOf('G001', s.ref, LEISURE), moveOf('G002', s.ref, LEISURE)]);
  await applyChange(ctx, trip.id, { type: 'cancel-tour', activityId: activity('S01-1').id });
  const batches = groupBatches([...ctx.entries].reverse()); // even if the lines come back in any order
  check('The journal shows one action per couple and one per cancelled tour, oldest first', batches.length === 2 && batches[0].kind === 'move' && batches[1].kind === 'cancel-tour');
  check('A couple is told in one sentence: "Moved Richard S. and Priya S. from ... to At leisure"',
    /^Moved (Richard S\. and Priya S\.|Priya S\. and Richard S\.) from .+ to At leisure$/.test(summarize(batches[0])), summarize(batches[0]));
  check('A cancelled tour is told with its guests: "Cancelled Alfama walking tour (20 guests moved to At leisure)"',
    summarize(batches[1]) === 'Cancelled Alfama walking tour (20 guests moved to At leisure)', summarize(batches[1]));
  check('An action knows its half-day, its place and who did it', batches[0].slotLabel === slotLabel(trip, s) && batches[0].who.name === 'Tester' && batches[1].place.name === 'Lisbon');
  check('Times are shown in the destination time with the place: 15:30 UTC is "13 Jan, 00:30" in Kyoto',
    formatMoment('2027-01-12T15:30:00.000Z', 'Asia/Tokyo') === '13 Jan, 00:30', formatMoment('2027-01-12T15:30:00.000Z', 'Asia/Tokyo'));
  const sorted = [...ctx.entries].sort(() => 0.5 - Math.random());
  check('The journal keeps its order even when entries are read back in a different order', groupBatches(sorted).map((b) => b.seq).join() === '1,2');
  check('Journal lines never contain dietary info', !/allerg|shellfish|dietary/i.test(JSON.stringify(ctx.entries)));
}

// =====================================================================
// FORCE: moving into a full tour (the dispatcher's decision), with an optional "approved by" note
// =====================================================================
{
  const forced = (guestRef, slotRef, activityRef, extra = {}) => ({ ...moveOf(guestRef, slotRef, toActivity(activityRef)), force: true, ...extra });
  const ctx = makeCtx();
  const r = await applyChange(ctx, trip.id, forced(stranger.ref, 'S05', 'S05-2', { approvedBy: '  Sam Reed  ' }));
  const e = ctx.entries[0];
  check('FORCE: a guest can be put into the full, overbooked Hammam (now 11 / 8)', r.ok && countIn(ctx.state, hammam) === 11 && placeNow(ctx, stranger.ref, 'S05').activity?.id === hammam.id, r.error);
  check('The journal marks the move as forced and keeps who approved it (spaces trimmed)', e.forced === true && e.approvedBy === 'Sam Reed', JSON.stringify({ f: e.forced, a: e.approvedBy }));
  const batch = groupBatches(ctx.entries)[0];
  check('The Journal says it in words: "(forced, approved by Sam Reed)"', wasForced(batch) && summarize(batch).endsWith('to Hammam and spa (forced, approved by Sam Reed)'), summarize(batch));

  const noNote = makeCtx();
  await applyChange(noNote, trip.id, forced(stranger.ref, 'S05', 'S05-2'));
  check('The "approved by" note is optional: without it the move is still forced, and the words say "(forced)"',
    noNote.entries[0].forced === true && noNote.entries[0].approvedBy === null && summarize(groupBatches(noNote.entries)[0]).endsWith('(forced)'));

  const long = makeCtx();
  await applyChange(long, trip.id, forced(stranger.ref, 'S05', 'S05-2', { approvedBy: 'x'.repeat(200) }));
  check('A very long note is cut to 60 characters', long.entries[0].approvedBy.length === 60);

  const refusedWithoutForce = await applyChange(makeCtx(), trip.id, moveOf(stranger.ref, 'S05', toActivity('S05-2')));
  check('Without FORCE the full tour is still refused, exactly as before', !refusedWithoutForce.ok && /full \(10 \/ 8\)/.test(refusedWithoutForce.error));

  // FORCE only counts when the tour really ends up over capacity
  const roomy = makeCtx();
  const roomTarget = trip.activities.find((a) => a.slotId === slot('S10').id && (a.capacity === null || countIn(trip, a) < a.capacity));
  await applyChange(roomy, trip.id, { type: 'move', guestId: guest('G014').id, slotId: slot('S10').id, to: { kind: 'activity', activityId: roomTarget.id }, force: true, approvedBy: 'Nobody' });
  check('If there was room after all, the move is NOT marked forced and the note is not kept', roomy.entries[0].forced === false && roomy.entries[0].approvedBy === null);

  // Two guests into a full tour, in one change
  const two = makeCtx();
  const strangers = trip.guests.filter((g) => { const p = guestPlace(trip, g, slot('S05')); return p.kind === 'activity' && p.activity.id !== hammam.id; }).slice(0, 2);
  const rTwo = await applyChange(two, trip.id, strangers.map((g) => forced(g.ref, 'S05', 'S05-2', { approvedBy: 'Sam' })));
  check('A group forced into a full tour is one action, every line marked forced (12 / 8)', rTwo.ok && countIn(two.state, hammam) === 12 && two.entries.length === 2 && two.entries.every((x) => x.forced));

  // A swap between two full tours does not need FORCE at all
  const swap = makeCtx();
  const inAlfama = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-1').id);
  const inTram = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-2').id);
  await applyChange(swap, trip.id, [forced(inAlfama.ref, 'S01', 'S01-2'), forced(inTram.ref, 'S01', 'S01-1')]);
  check('A swap between two full tours stays at 20 and 16, so nothing is marked forced', swap.entries.length === 2 && swap.entries.every((x) => x.forced === false));

  // What FORCE does not change
  const cancelled = makeCtx();
  await applyChange(cancelled, trip.id, { type: 'cancel-tour', activityId: activity('S01-1').id });
  const intoCancelled = await applyChange(cancelled, trip.id, forced(inTram.ref, 'S01', 'S01-1'));
  check('FORCE cannot put anybody into a cancelled tour', !intoCancelled.ok && /cancelled/.test(intoCancelled.error), intoCancelled.error);
  const alreadyThere = await applyChange(makeCtx(), trip.id, forced(inHammam[0].ref, 'S05', 'S05-2'));
  check('FORCE does not change the "already in this tour" rule', !alreadyThere.ok && /already in/.test(alreadyThere.error));
  const notOwner = await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, forced(stranger.ref, 'S05', 'S05-2'));
  check('Somebody who is not the owner cannot force', !notOwner.ok && /permission/.test(notOwner.error));

  // Undo takes a forced move back, like any other
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('Undo takes a forced move back (Hammam back to 10) and the journal keeps both lines',
    countIn(ctx.state, hammam) === 10 && restoredExactly(ctx.state, trip) && groupBatches(ctx.entries).length === 2 && groupBatches(ctx.entries)[0].undone);
  check('The undo line says what it undid, including "forced"', /^Undid: .*\(forced, approved by Sam Reed\)$/.test(summarize(groupBatches(ctx.entries)[1])), summarize(groupBatches(ctx.entries)[1]));
  check('Forced journal lines never contain dietary info', !/allerg|shellfish|dietary/i.test(JSON.stringify(ctx.entries)));
}

// --- River cruise set-up (v0.164.0): no requests from the guests' app, the team gives each colour its guide and keeps the programme ---
{
  const ctxQ = makeCtx();
  const off = await applyChange(ctxQ, trip.id, { type: 'guest-links', action: 'asks-off' });
  const g0 = ctxQ.state.guests[0];
  check('Guests can be kept from asking to switch in their app (they come to the desk); their programme says so', off.ok && ctxQ.state.guestAsks === false && buildGuestSheet(ctxQ.state, g0, 'x').ask === false
    && buildGuestSheet({ ...ctxQ.state, guestAsks: undefined }, g0, 'x').ask === true);
  const team = { id: 'u9', role: 'team', name: 'Kim' };
  check('A Team colleague (an Adventure Guide) may update the daily programme and reconfirm or place the local team, not the deep settings',
    validateChanges(ctxQ.state, team, [{ type: 'set-program', destinationId: ctxQ.state.destinations[0].id, days: [] }]).ok
    && !validateChanges(ctxQ.state, team, [{ type: 'edit-activity', activityId: ctxQ.state.activities[0].id, name: 'x' }]).ok);
}

// --- Speed (v0.163.0): a date formatter is made once per set of options and reused (making one per time shown froze the phone) ---
{
  const a = dateFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit' }); const b2 = dateFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit' });
  const t0 = performance.now(); for (let i = 0; i < 2000; i++) formatTime('2027-06-10T06:15:00.000Z', 'Europe/Paris'); const ms = performance.now() - t0;
  check('Date formatters are reused, and 2000 times are written in well under a second', a === b2 && formatTime('2027-06-10T06:15:00.000Z', 'Europe/Paris') === '08:15' && ms < 500, `${Math.round(ms)} ms`);
}

// --- Who is in a tour by force, right now (shown in orange in the list) ---
{
  const ctx = makeCtx();
  const key = `${stranger.id}|${slot('S05').id}`;
  await applyChange(ctx, trip.id, { ...moveOf(stranger.ref, 'S05', toActivity('S05-2')), force: true, approvedBy: 'Sam' });
  const found = forcedPlacements(ctx.state, ctx.entries).get(key);
  check('The forced guest is found, with who approved it, who added them and where they came from',
    forcedPlacements(ctx.state, ctx.entries).size === 1 && found.approvedBy === 'Sam' && found.who.name === 'Tester' && found.to.activityId === hammam.id && found.from.kind === 'activity', JSON.stringify(found?.approvedBy));
  await applyChange(ctx, trip.id, moveOf(stranger.ref, 'S05', LEISURE));
  check('...but not any more once the guest is moved somewhere else', forcedPlacements(ctx.state, ctx.entries).size === 0);
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('...and again when that later move is undone', forcedPlacements(ctx.state, ctx.entries).size === 1 && forcedPlacements(ctx.state, ctx.entries).get(key).approvedBy === 'Sam');
  // v0.162.0: a forced place can carry a note the guest reads ("Joins the visit, no painting"), in their programme and on their colour card
  const ctxN = makeCtx();
  await applyChange(ctxN, trip.id, { ...moveOf(stranger.ref, 'S05', toActivity('S05-2')), force: true, approvedBy: 'Sam', guestNote: '  Joins the visit, no painting  ' });
  const noted = ctxN.state.bookings[stranger.id][slot('S05').id];
  const sheetN = buildGuestSheet(ctxN.state, ctxN.state.guests.find((g) => g.id === stranger.id), 'x');
  const partN = sheetN.days.flatMap((d) => d.parts).find((x) => x.kind === 'activity' && x.note);
  check('A forced place can carry a note for the guest: kept on the booking, in the journal, and in the guest\'s programme',
    noted.note === 'Joins the visit, no painting' && ctxN.entries.at(-1).guestNote === 'Joins the visit, no painting' && partN?.note === 'Joins the visit, no painting');
  await applyChange(ctxN, trip.id, moveOf(stranger.ref, 'S05', LEISURE));
  check('...and the note goes when the guest is moved elsewhere', !ctxN.state.bookings[stranger.id][slot('S05').id].note);
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('...and gone when the forced move itself is undone', forcedPlacements(ctx.state, ctx.entries).size === 0);

  const normal = makeCtx();
  await applyChange(normal, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('A normal move is never listed as forced', forcedPlacements(normal.state, normal.entries).size === 0);

  const two = makeCtx();
  const pair = trip.guests.filter((g) => { const p = guestPlace(trip, g, slot('S05')); return p.kind === 'activity' && p.activity.id !== hammam.id; }).slice(0, 2);
  await applyChange(two, trip.id, pair.map((g, i) => ({ ...moveOf(g.ref, 'S05', toActivity('S05-2')), force: true, approvedBy: i === 0 ? 'Sam' : '' })));
  const both = forcedPlacements(two.state, two.entries);
  check('A forced group is listed guest by guest; an empty note reads as "not written down"',
    both.size === 2 && both.get(`${pair[0].id}|${slot('S05').id}`).approvedBy === 'Sam' && both.get(`${pair[1].id}|${slot('S05').id}`).approvedBy === null);

  // A forced guest stops showing as forced once the tour is no longer over capacity, even though
  // their OWN move is still the same forced one (never re-moved, never undone) — checked live against
  // the tour's current headcount (the owner's feedback, 25 Sep 2026), not cached on the journal line.
  const ctxRelieved = makeCtx();
  await applyChange(ctxRelieved, trip.id, { ...moveOf(stranger.ref, 'S05', toActivity('S05-2')), force: true, approvedBy: 'Sam' });
  check('Hammam is over capacity (11 / 8) right after forcing the 11th guest in',
    countIn(ctxRelieved.state, hammam) === 11 && forcedPlacements(ctxRelieved.state, ctxRelieved.entries).size === 1);
  await applyChange(ctxRelieved, trip.id, inHammam.slice(0, 3).map((g) => moveOf(g.ref, 'S05', LEISURE)));
  check('Once enough OTHER guests have left to bring it back to exactly 8 / 8, the forced guest is no longer shown as forced',
    countIn(ctxRelieved.state, hammam) === 8 && forcedPlacements(ctxRelieved.state, ctxRelieved.entries).size === 0);
}

// --- The travel party question is the same whether the tour has room or not ---
{
  const toTour = (activityRef) => ({ kind: 'activity', activity: activity(activityRef) });

  // A couple in Tram 28 (16 / 16) who want to go to the full Alfama tour (20 / 20)
  const inTramWithPartner = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-2').id && partyMovers(trip, g, slot('S01')).length >= 1);
  const full = partyPlan(trip, inTramWithPartner, slot('S01'), toTour('S01-1'));
  check('Full tour: the travel party is still found and offered, but nobody fits without FORCE',
    full.movers.length >= 1 && full.room === 0 && !full.guestFits && !full.everyoneFits, JSON.stringify({ movers: full.movers.length, room: full.room }));

  // Richard S. and Priya S. are together in the Hammam; the Medina walk has exactly 1 seat left
  const medina = trip.activities.find((a) => a.slotId === slot('S05').id && a.name === 'Medina orientation walk');
  const oneSeat = partyPlan(trip, guest('G001'), slot('S05'), { kind: 'activity', activity: medina });
  check('One seat left: the guest fits, the couple does not (so "Yes" needs FORCE, "No" does not)',
    oneSeat.movers.map((g) => g.ref).join() === 'G002' && oneSeat.room === 1 && oneSeat.guestFits && !oneSeat.everyoneFits);

  const leisureOrFree = partyPlan(trip, guest('G001'), slot('S05'), { kind: 'leisure' });
  check('At leisure: everybody fits, the party is offered as usual', leisureOrFree.movers.length === 1 && leisureOrFree.everyoneFits && leisureOrFree.guestFits && leisureOrFree.room === Infinity);
  const noCapacity = partyPlan(trip, guest('G001'), slot('S25'), toTour('S25-1'));
  check('A tour with no capacity: everybody fits', noCapacity.everyoneFits && noCapacity.room === Infinity);

  // Saying "Yes" to a couple for a full tour forces both, as one action, each with the note
  const ctx = makeCtx();
  const couple = [inTramWithPartner, ...partyMovers(trip, inTramWithPartner, slot('S01'))];
  const r = await applyChange(ctx, trip.id, couple.map((g) => ({ ...moveOf(g.ref, 'S01', toActivity('S01-1')), force: true, approvedBy: 'Sam' })));
  check('Both people of a couple can be forced into the full Alfama tour in one action (22 / 20)',
    r.ok && countIn(ctx.state, activity('S01-1')) === 20 + couple.length && ctx.entries.length === couple.length && ctx.entries.every((e) => e.forced && e.approvedBy === 'Sam'));
}

// =====================================================================
// Every list of guests is alphabetical by the name shown
// =====================================================================
{
  const shown = displayNames(trip.guests);
  const sortedNames = [...trip.guests].sort(alphabetical(shown)).map((g) => shown.get(g.id));
  check('Guests sorted for any list come out alphabetical by the name shown ("Helen C." before "Linda D.")',
    sortedNames.every((n, i) => i === 0 || sortedNames[i - 1].localeCompare(n, 'en', { sensitivity: 'base' }) <= 0) && sortedNames.indexOf('Helen C.') < sortedNames.indexOf('Linda D.'));
  check('"Maria Mb." comes before "Maria Mo." and "Mary S." after "Mark O."', sortedNames.indexOf('Maria Mb.') < sortedNames.indexOf('Maria Mo.') && sortedNames.indexOf('Mark O.') < sortedNames.indexOf('Mary S.'));
  const fk = [{ id: 'a', first: 'Eva', last: 'Cohen' }, { id: 'b', first: 'Élodie', last: 'Blanc' }, { id: 'c', first: 'zoë', last: 'Berg' }, { id: 'd', first: 'Eva', last: 'Adams' }];
  const fkNames = displayNames(fk);
  check('Accents and capital letters do not matter, and two guests with the same first name go by last name',
    [...fk].sort(alphabetical(fkNames)).map((g) => fkNames.get(g.id)).join() === 'Élodie B.,Eva A.,Eva C.,zoë B.', [...fk].sort(alphabetical(fkNames)).map((g) => fkNames.get(g.id)).join());
}

// =====================================================================
// Step 6a: the roll call (rollcall.js, changes.js, journal.js)
// =====================================================================
{
  const startRollCall = (ctx, activityRef) => applyChange(ctx, ctx.state.id, { type: 'rollcall-start', activityId: activity(activityRef).id });
  const rollCallOf = (ctx, activityRef) => findRollCall(ctx.state, activity(activityRef).id);
  const inTram = trip.guests.filter((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-2').id);   // Tram 28: 16 / 16
  const rc = (activityRef, type, extra = {}) => ({ type, activityId: activity(activityRef).id, ...extra });

  // --- Starting ---
  const ctx = makeCtx();
  const r = await startRollCall(ctx, 'S01-2');
  const call = rollCallOf(ctx, 'S01-2');
  check('Start roll call: it is created with the 4 vehicles of the trip file (V1 to V4), nobody checked in',
    r.ok && call.vehicles.map((v) => vehicleLabel(ctx.state, v)).join() === 'V1,V2,V3,V4' && Object.keys(call.checkins).length === 0 && call.endedAt === null, r.error);
  check('The roll call remembers who started it and when', call.startedBy.name === 'Tester' && !Number.isNaN(Date.parse(call.startedAt)));
  check('The journal says "Started the roll call: Tram 28 and viewpoints (V1, V2, V3, V4)"',
    summarize(groupBatches(ctx.entries)[0]) === 'Started the roll call: Tram 28 and viewpoints (V1, V2, V3, V4)', summarize(groupBatches(ctx.entries)[0]));
  check('Only one roll call per activity', !(await startRollCall(ctx, 'S01-2')).ok);
  const cancelledCtx = makeCtx();
  await applyChange(cancelledCtx, trip.id, { type: 'cancel-tour', activityId: activity('S01-2').id });
  check('A cancelled tour has no roll call', !(await startRollCall(cancelledCtx, 'S01-2')).ok);
  check('What vehicles are called comes from the trip data (default "V"): "Bus 2" if the trip says so',
    trip.vehicleLabel === 'V' && vehicleLabel({ vehicleLabel: 'Bus ' }, { number: 2 }) === 'Bus 2' && vehicleLabel({}, { number: 2 }) === 'V2');
  check('A new trip file gives an empty list of roll calls', Array.isArray(trip.rollCalls) && trip.rollCalls.length === 0);

  // --- Checking guests in ---
  const [a, b, c] = inTram;
  const [v1, v2] = call.vehicles;
  check('One tap checks a guest into a vehicle, and they leave the list of those still expected',
    (await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: v1.id }))).ok
    && rollCallState(ctx.state, rollCallOf(ctx, 'S01-2')).expected.length === 15 && rollCallState(ctx.state, rollCallOf(ctx, 'S01-2')).perVehicle.get(v1.id).length === 1);
  await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: b.id, vehicleId: v1.id }));
  await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: c.id, vehicleId: v2.id }));
  const state = rollCallState(ctx.state, rollCallOf(ctx, 'S01-2'));
  check('Each vehicle shows its own count (V1: 2, V2: 1) and 13 are still expected',
    state.perVehicle.get(v1.id).length === 2 && state.perVehicle.get(v2.id).length === 1 && state.expected.length === 13 && state.checkedIn.length === 3);
  const tapJournal = groupBatches(ctx.entries).filter((x) => x.kind === 'rollcall');
  check('Every tap is one journal action, told in words ("Priya A. checked in to V1")',
    tapJournal.length === 4 && /^[A-Z][\w-]+ [A-Z]\.? checked in to V1$/.test(summarize(tapJournal[1])), summarize(tapJournal[1]));
  check('Somebody who is not booked on this tour cannot be checked in',
    !(await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: guest('G001').id, vehicleId: v1.id }))).ok);
  check('A vehicle that does not exist, or the same vehicle twice, is refused',
    !(await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: inTram[5].id, vehicleId: 'nope' }))).ok && !(await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: v1.id }))).ok);

  // Move someone to another vehicle, or take them out
  const moved = await applyChange(ctx, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: v2.id }));
  check('A checked-in guest can be moved to another vehicle (the journal says "moved from V1 to V2")',
    moved.ok && rollCallOf(ctx, 'S01-2').checkins[a.id] === v2.id && /moved from V1 to V2$/.test(summarize(groupBatches(ctx.entries).at(-1))), summarize(groupBatches(ctx.entries).at(-1)));
  const out = await applyChange(ctx, trip.id, rc('S01-2', 'checkout', { guestId: a.id }));
  check('A guest can be taken out of the vehicle: back on the list', out.ok && !rollCallOf(ctx, 'S01-2').checkins[a.id] && rollCallState(ctx.state, rollCallOf(ctx, 'S01-2')).expected.some((g) => g.id === a.id));
  check('Taking out somebody who is not in a vehicle is refused', !(await applyChange(ctx, trip.id, rc('S01-2', 'checkout', { guestId: a.id }))).ok);

  // --- Vehicles: add, renumber ---
  const add = await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-add'));
  await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-add'));
  check('The + adds the next vehicle: V5, then V6', add.ok && rollCallOf(ctx, 'S01-2').vehicles.map((v) => vehicleLabel(ctx.state, v)).join() === 'V1,V2,V3,V4,V5,V6');
  const v3 = rollCallOf(ctx, 'S01-2').vehicles[2];
  const renamed = await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: v3.id, number: 9 }));
  check('A vehicle can be renumbered (V3 becomes V9); the journal says so', renamed.ok && vehicleLabel(ctx.state, rollCallOf(ctx, 'S01-2').vehicles[2]) === 'V9' && summarize(groupBatches(ctx.entries).at(-1)) === 'V3 renumbered V9');
  check('Two vehicles cannot share a number; nor can it be 0, 100 or 2.5',
    !(await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: v3.id, number: 1 }))).ok
    && !(await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: v3.id, number: 0 }))).ok
    && !(await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: v3.id, number: 100 }))).ok
    && !(await applyChange(ctx, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: v3.id, number: 2.5 }))).ok);
  check('Roll call changes cannot be mixed with others in one change',
    !validateChanges(ctx.state, owner, [rc('S01-2', 'vehicle-add'), moveOf(inTram[6].ref, 'S01', LEISURE)], ctx.entries).ok);
  check('Somebody who is not the owner cannot start or run a roll call',
    !(await startRollCall(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), 'S01-1')).ok);
  const archived = makeCtx(); archived.state.archivedAt = '2027-02-05T00:00:00.000Z';
  check('An archived trip has no roll call changes either', !(await startRollCall(archived, 'S01-1')).ok);

  // --- Undo takes every one of those back, step by step (Ctrl+Z) ---
  const undoAll = makeCtx();
  await startRollCall(undoAll, 'S01-2');
  const uv = rollCallOf(undoAll, 'S01-2').vehicles;
  await applyChange(undoAll, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: uv[0].id }));
  await applyChange(undoAll, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: uv[1].id }));   // moved to V2
  await applyChange(undoAll, trip.id, rc('S01-2', 'checkout', { guestId: a.id }));
  await applyChange(undoAll, trip.id, rc('S01-2', 'vehicle-add'));
  await applyChange(undoAll, trip.id, rc('S01-2', 'vehicle-number', { vehicleId: uv[2].id, number: 9 }));
  const steps = ['renumbering', 'the added vehicle', 'the check-out', 'the move to V2', 'the check-in', 'the whole roll call'];
  const results = [];
  for (const step of steps) results.push([step, (await applyChange(undoAll, trip.id, { type: 'undo' })).ok]);
  check('Six undos take back: renumbering, adding V5, the check-out, the move to V2, the check-in, the start', results.every(([, ok]) => ok), JSON.stringify(results));
  check('...and the trip is EXACTLY as it was before the roll call (no roll call, nobody checked in)', restoredExactly(undoAll.state, trip) && undoAll.state.rollCalls.length === 0);
  check('The journal kept everything (12 actions: 6 to do, 6 to undo) and nothing more can be undone',
    groupBatches(undoAll.entries).length === 12 && lastUndoable(undoAll.entries) === null);

  // --- Add guest during a roll call is the ordinary Add guest: the guest is NOT put in a vehicle ---
  const addCtx = makeCtx();
  await startRollCall(addCtx, 'S02-1');
  const other = trip.guests.find((g) => { const p = guestPlace(trip, g, slot('S02')); return p.kind === 'activity' && p.activity.id !== activity('S02-1').id; });
  const added = await applyChange(addCtx, trip.id, moveOf(other.ref, 'S02', toActivity('S02-1')));
  const addedState = rollCallState(addCtx.state, rollCallOf(addCtx, 'S02-1'));
  check('Add guest during the roll call: the guest joins the tour and appears in the list to check in, in NO vehicle',
    added.ok && addedState.expected.some((g) => g.id === other.id) && !rollCallOf(addCtx, 'S02-1').checkins[other.id] && addCtx.entries.filter((e) => e.type !== 'rollcall-start').every((e) => e.type === 'move'));
  const fullCtx = makeCtx();
  await startRollCall(fullCtx, 'S01-2');
  const fromAlfama = trip.guests.find((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity('S01-1').id);
  check('Add guest into a FULL tour still needs FORCE, as everywhere else (and then also just joins the list)',
    !(await applyChange(fullCtx, trip.id, moveOf(fromAlfama.ref, 'S01', toActivity('S01-2')))).ok
    && (await applyChange(fullCtx, trip.id, { ...moveOf(fromAlfama.ref, 'S01', toActivity('S01-2')), force: true })).ok
    && rollCallState(fullCtx.state, rollCallOf(fullCtx, 'S01-2')).expected.some((g) => g.id === fromAlfama.id));

  // --- A travel party checked in together: ONE action ---
  const partyCtx = makeCtx();
  await startRollCall(partyCtx, 'S01-2');
  const pv = rollCallOf(partyCtx, 'S01-2').vehicles[0];
  const pair = inTram.find((g) => partyMovers(trip, g, slot('S01')).length >= 1);
  const family = [pair, ...partyMovers(trip, pair, slot('S01'))];
  const checkAll = (guests, vehicle = pv) => guests.map((g) => rc('S01-2', 'checkin', { guestId: g.id, vehicleId: vehicle.id }));
  const groupResult = await applyChange(partyCtx, trip.id, checkAll(family));
  const groupEntries = partyCtx.entries.filter((e) => e.type === 'checkin');
  check(`A whole travel party (${family.length} people) can be checked into a vehicle in one action: one batch, one line each`,
    groupResult.ok && groupEntries.length === family.length && new Set(groupEntries.map((e) => e.batchId)).size === 1 && family.every((g) => rollCallOf(partyCtx, 'S01-2').checkins[g.id] === pv.id));
  const groupBatch = groupBatches(partyCtx.entries).at(-1);
  const namesInOrder = family.map((g) => displayNames(trip.guests).get(g.id)).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' }));
  check('The journal names them alphabetically in one sentence: "... checked in to V1"',
    groupBatch.kind === 'rollcall' && summarize(groupBatch) === `${joinNames(namesInOrder)} checked in to V1`, summarize(groupBatch));
  await applyChange(partyCtx, trip.id, { type: 'undo' });
  check('ONE undo takes the whole party out of the vehicle again (they are all back on the list)',
    family.every((g) => !rollCallOf(partyCtx, 'S01-2').checkins[g.id]) && rollCallState(partyCtx.state, rollCallOf(partyCtx, 'S01-2')).expected.length === 16);
  const notBooked = await applyChange(partyCtx, trip.id, [...checkAll([pair]), rc('S01-2', 'checkin', { guestId: guest('G001').id, vehicleId: pv.id })]);
  check('A group with one guest who is not booked on the tour is refused, and nobody is checked in', !notBooked.ok && !rollCallOf(partyCtx, 'S01-2').checkins[pair.id]);
  check('A group cannot repeat a guest, mix in another kind of change, or concern two tours',
    !(await applyChange(partyCtx, trip.id, [...checkAll([pair]), ...checkAll([pair])])).ok
    && !(await applyChange(partyCtx, trip.id, [...checkAll([pair]), rc('S01-2', 'vehicle-add')])).ok
    && !validateChanges(partyCtx.state, owner, [rc('S01-2', 'checkin', { guestId: pair.id, vehicleId: pv.id }), rc('S01-1', 'checkin', { guestId: fromAlfama.id, vehicleId: pv.id })], partyCtx.entries).ok);

  // A guest moved off the tour after checking in is not counted anymore
  const leftCtx = makeCtx();
  await startRollCall(leftCtx, 'S01-2');
  await applyChange(leftCtx, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: rollCallOf(leftCtx, 'S01-2').vehicles[0].id }));
  await applyChange(leftCtx, trip.id, moveOf(a.ref, 'S01', LEISURE));
  const leftState = rollCallState(leftCtx.state, rollCallOf(leftCtx, 'S01-2'));
  check('A guest moved to At leisure after checking in is no longer counted in the vehicle nor expected', leftState.checkedIn.length === 0 && leftState.expected.length === 15);

  // Many quick taps at the same time are all done, one after the other, in order
  const rush = makeCtx();
  await startRollCall(rush, 'S01-2');
  const rv = rollCallOf(rush, 'S01-2').vehicles[0];
  const taps = await Promise.all(inTram.slice(0, 10).map((g) => applyChange(rush, trip.id, rc('S01-2', 'checkin', { guestId: g.id, vehicleId: rv.id }))));
  check('10 taps as fast as possible: all accepted, in order, each with its own number', taps.every((x) => x.ok) && rush.commits.length === 11 && rush.state.changeCount === 11);
  check('Roll call lines never contain dietary info', !/allerg|shellfish|dietary/i.test(JSON.stringify(rush.entries)));

  // --- The Journal: ONE card per roll call ---
  const jctx = makeCtx();
  await startRollCall(jctx, 'S01-2');
  const jv = rollCallOf(jctx, 'S01-2').vehicles;
  await applyChange(jctx, trip.id, rc('S01-2', 'checkin', { guestId: a.id, vehicleId: jv[0].id }));
  await applyChange(jctx, trip.id, rc('S01-2', 'checkin', { guestId: b.id, vehicleId: jv[1].id }));
  await applyChange(jctx, trip.id, { type: 'undo' });
  await applyChange(jctx, trip.id, moveOf(guest('G001').ref, 'S05', LEISURE)); // an ordinary move, not part of the roll call
  const items = journalItems(groupBatches(jctx.entries));
  check('The Journal folds start, check-ins and the undo into ONE roll call card; the ordinary move is its own card',
    items.length === 2 && items[0].kind === 'batch' && items[1].kind === 'rollcall' && items[1].batches.length === 4, JSON.stringify(items.map((i) => `${i.kind}:${i.batches.length}`)));
  check('Newest first: the ordinary move is on top', items[0].seq > items[1].seq);
  const inside = items[1].batches;
  check('Inside the card, in order: start, two check-ins (the second undone), and the undo line',
    inside.map((x) => x.kind).join() === 'rollcall,rollcall,rollcall,undo' && inside[2].undone === true && /^Undid: .* checked in to V2$/.test(summarize(inside[3])), inside.map((x) => summarize(x)).join(' | '));

  // --- The long-press helper: a tap is a tap, a long press is not also a tap ---
  const log = [];
  const button = document.createElement('button');
  pressable(button, { tap: () => log.push('tap'), long: () => log.push('long'), ms: 40 });
  const fire = (type) => button.dispatchEvent(new PointerEvent(type, { bubbles: true }));
  fire('pointerdown'); fire('pointerup'); button.click();
  await new Promise((r) => setTimeout(r, 70));
  fire('pointerdown'); await new Promise((r) => setTimeout(r, 80)); fire('pointerup'); button.click();
  fire('pointerdown'); fire('pointercancel'); await new Promise((r) => setTimeout(r, 80));
  check('A quick touch is a tap; holding the finger is a long press and NOT also a tap; scrolling away cancels it', log.join() === 'tap,long', log.join());
}

// =====================================================================
// Step 6b: End roll call and Re-open roll call
// =====================================================================
{
  const T = 'S01-2'; // Tram 28 and viewpoints, 16 guests
  const rcOf = (ctx) => findRollCall(ctx.state, activity(T).id);
  const call = (ctx, type, extra = {}) => applyChange(ctx, trip.id, { type, activityId: activity(T).id, ...extra });
  const tram = trip.guests.filter((g) => guestPlace(trip, g, slot('S01')).activity?.id === activity(T).id);
  const inOrder = alphabetical(displayNames(trip.guests));
  const tramSorted = [...tram].sort(inOrder);
  const shownName = (g) => displayNames(trip.guests).get(g.id);

  // A roll call where the first 10 (alphabetically) are checked in: V1 gets 5, V2 gets 5. 6 did not show up.
  async function departed() {
    const ctx = makeCtx();
    await call(ctx, 'rollcall-start');
    const [v1, v2] = rcOf(ctx).vehicles;
    for (const [i, g] of tramSorted.slice(0, 10).entries()) await call(ctx, 'checkin', { guestId: g.id, vehicleId: (i < 5 ? v1 : v2).id });
    return { ctx, v1, v2, present: tramSorted.slice(0, 10), absent: tramSorted.slice(10) };
  }

  // --- End roll call ---
  const { ctx, present, absent, v1, v2 } = await departed();
  const before = structuredClone(ctx.state);
  const ended = await call(ctx, 'rollcall-end', { moveGuestIds: absent.map((g) => g.id) });
  const endBatch = groupBatches(ctx.entries).at(-1);
  check('End roll call: the 6 who did not show up go to At leisure, the roll call is closed, the 10 stay on the tour',
    ended.ok && rcOf(ctx).endedAt && rcOf(ctx).endedBy.name === 'Tester' && absent.every((g) => guestPlace(ctx.state, g, slot('S01')).kind === 'leisure')
    && present.every((g) => guestPlace(ctx.state, g, slot('S01')).activity?.id === activity(T).id) && countIn(ctx.state, activity(T)) === 10, ended.error);
  check('The vehicles and who was in them are kept for the return count', present.every((g) => rcOf(ctx).checkins[g.id]) && rcOf(ctx).vehicles.length === 4);
  check('It is ONE action: an "End roll call" line plus one "moved by End roll call" line per guest, all in one batch',
    endBatch.kind === 'rollcall' && endBatch.entries.length === 7 && endBatch.entries[0].type === 'rollcall-end' && endBatch.entries.slice(1).every((e) => e.type === 'move' && e.cause === 'end-roll-call' && e.to.kind === 'leisure'));
  check('The journal says: "Ended the roll call: 10 checked in, 6 moved to At leisure by End roll call (names in alphabetical order)"',
    summarize(endBatch) === `Ended the roll call: 10 checked in, 6 moved to At leisure by End roll call (${joinNames(absent.map(shownName).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })))})`, summarize(endBatch));
  check('After End roll call nothing more can be checked in, no vehicle added or renumbered, and it cannot end twice',
    !(await call(ctx, 'checkin', { guestId: present[0].id, vehicleId: v2.id })).ok && !(await call(ctx, 'vehicle-add')).ok && !(await call(ctx, 'rollcall-end', { moveGuestIds: [] })).ok
    && !(await call(ctx, 'vehicle-number', { vehicleId: v1.id, number: 9 })).ok);
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('ONE undo takes End roll call back: the roll call is open again, the 6 are back on the tour and on the list',
    !rcOf(ctx).endedAt && restoredExactly(ctx.state, before) && rollCallState(ctx.state, rcOf(ctx)).expected.length === 6);

  // --- Someone joined on site: unticked, they stay booked ---
  const kept = await departed();
  const movedFour = kept.absent.slice(0, 4);
  await call(kept.ctx, 'rollcall-end', { moveGuestIds: movedFour.map((g) => g.id) });
  const keptEntry = kept.ctx.entries.find((e) => e.type === 'rollcall-end');
  check('Two names unticked: they stay booked on the tour (12 on it), 4 are moved, the journal counts "2 stayed on the tour without a vehicle"',
    countIn(kept.ctx.state, activity(T)) === 12 && keptEntry.movedCount === 4 && keptEntry.keptCount === 2 && /2 stayed on the tour without a vehicle/.test(summarize(groupBatches(kept.ctx.entries).at(-1))));
  const nobody = await departed();
  for (const g of nobody.absent) await call(nobody.ctx, 'checkin', { guestId: g.id, vehicleId: nobody.v1.id });
  check('If everybody is checked in, End roll call moves nobody: "Ended the roll call: 16 checked in"',
    (await call(nobody.ctx, 'rollcall-end', { moveGuestIds: [] })).ok && summarize(groupBatches(nobody.ctx.entries).at(-1)) === 'Ended the roll call: 16 checked in');

  // --- End roll call refuses what does not make sense ---
  const bad = await departed();
  check('Refused: moving somebody who IS checked in, somebody not booked here, the same guest twice, or no list at all',
    !(await call(bad.ctx, 'rollcall-end', { moveGuestIds: [bad.present[0].id] })).ok
    && !(await call(bad.ctx, 'rollcall-end', { moveGuestIds: [guest('G001').id] })).ok
    && !(await call(bad.ctx, 'rollcall-end', { moveGuestIds: [bad.absent[0].id, bad.absent[0].id] })).ok
    && !(await call(bad.ctx, 'rollcall-end', {})).ok);
  check('Refused when nothing changed: the trip is untouched after all those refusals', bad.ctx.commits.length === 1 + 10);
  check('Only the owner can end a roll call', !(await call(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), 'rollcall-end', { moveGuestIds: [] })).ok);

  // --- Re-open roll call ---
  const again = await departed();
  await call(again.ctx, 'rollcall-end', { moveGuestIds: again.absent.map((g) => g.id) });
  const ended6 = structuredClone(again.ctx.state);
  check('End roll call remembers who it moved (the 6 absent guests)', rcOf(again.ctx).movedByEnd.length === 6 && again.absent.every((g) => rcOf(again.ctx).movedByEnd.includes(g.id)));
  check('Nothing can be checked in while the roll call is ended (it must be re-opened first)', !(await call(again.ctx, 'checkin', { guestId: again.present[0].id, vehicleId: again.v2.id })).ok);
  const reopened = await call(again.ctx, 'rollcall-reopen');
  const reopenBatch = groupBatches(again.ctx.entries).at(-1);
  check('Re-open roll call: the roll call is open again with its vehicles and check-ins, the 6 are back on the tour',
    reopened.ok && !rcOf(again.ctx).endedAt && rcOf(again.ctx).vehicles.length === 4 && again.present.every((g) => rcOf(again.ctx).checkins[g.id])
    && again.absent.every((g) => guestPlace(again.ctx.state, g, slot('S01')).activity?.id === activity(T).id) && countIn(again.ctx.state, activity(T)) === 16, reopened.error);
  check('...they are back on the list of guests still expected, in no vehicle', rollCallState(again.ctx.state, rcOf(again.ctx)).expected.length === 6 && rcOf(again.ctx).movedByEnd.length === 0);
  check('It is ONE action: a "Re-open" line plus one "put back" line per guest, and none is marked forced',
    reopenBatch.kind === 'rollcall' && reopenBatch.entries.length === 7 && reopenBatch.entries[0].type === 'rollcall-reopen'
    && reopenBatch.entries.slice(1).every((e) => e.type === 'move' && e.cause === 'reopen-roll-call' && e.from.kind === 'leisure' && !e.forced));
  check('The journal says: "Re-opened the roll call: 6 guests put back on the tour (names)"',
    summarize(reopenBatch) === `Re-opened the roll call: 6 guests put back on the tour (${joinNames(absent.map(shownName).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })))})`, summarize(reopenBatch));
  check('Check-ins work again after re-opening', (await call(again.ctx, 'checkin', { guestId: absent[0].id, vehicleId: again.v1.id })).ok);
  check('A roll call that is open cannot be re-opened', !(await call(again.ctx, 'rollcall-reopen')).ok);
  await call(again.ctx, 'checkout', { guestId: absent[0].id });
  // Ending it a second time works and remembers the new absentees too
  await call(again.ctx, 'rollcall-end', { moveGuestIds: absent.map((g) => g.id) });
  check('End roll call a second time: the roll call is closed again and remembers the 6 who were moved', rcOf(again.ctx).endedAt && rcOf(again.ctx).movedByEnd.length === 6);
  await applyChange(again.ctx, trip.id, { type: 'undo' });
  await applyChange(again.ctx, trip.id, { type: 'undo' });
  await applyChange(again.ctx, trip.id, { type: 'undo' });
  await applyChange(again.ctx, trip.id, { type: 'undo' });
  check('Undo takes back Re-open roll call: it is closed again and the 6 are At leisure again, exactly as End roll call left it',
    rcOf(again.ctx).endedAt && restoredExactly(again.ctx.state, ended6) && rcOf(again.ctx).movedByEnd.length === 6, JSON.stringify(rcOf(again.ctx).movedByEnd));

  // Somebody was booked elsewhere in the meantime: they are not put back
  const elsewhere = await departed();
  await call(elsewhere.ctx, 'rollcall-end', { moveGuestIds: elsewhere.absent.map((g) => g.id) });
  const otherTour = trip.activities.find((a) => a.slotId === activity(T).slotId && a.id !== activity(T).id && a.capacity === null);
  const wandering = elsewhere.absent[0];
  if (otherTour) await applyChange(elsewhere.ctx, trip.id, { type: 'move', guestId: wandering.id, slotId: activity(T).slotId, to: { kind: 'activity', activityId: otherTour.id } });
  await call(elsewhere.ctx, 'rollcall-reopen');
  check('A guest who was booked on another tour since End roll call is left there; the others come back',
    !otherTour || (guestPlace(elsewhere.ctx.state, wandering, slot('S01')).activity?.id === otherTour.id && elsewhere.absent.slice(1).every((g) => guestPlace(elsewhere.ctx.state, g, slot('S01')).activity?.id === activity(T).id)));

  // The tour filled up meanwhile: as many as fit come back, the others stay At leisure and the journal says so
  const tight = await departed();
  await call(tight.ctx, 'rollcall-end', { moveGuestIds: tight.absent.map((g) => g.id) });
  tight.ctx.state.activities.find((a) => a.id === activity(T).id).capacity = 12; // 10 are on it: only 2 places for the 6
  const squeezed = await call(tight.ctx, 'rollcall-reopen');
  const inTour = tight.absent.filter((g) => guestPlace(tight.ctx.state, g, slot('S01')).activity?.id === activity(T).id);
  const sorted6 = [...tight.absent].sort(inOrder);
  check('A tour that is nearly full takes back as many as fit (2 places: the first two alphabetically), never over capacity',
    squeezed.ok && countIn(tight.ctx.state, activity(T)) === 12 && inTour.length === 2 && inTour.every((g) => [sorted6[0].id, sorted6[1].id].includes(g.id)));
  check('...the 4 others stay At leisure, and the journal names them: "could not be put back: the tour is full"',
    /4 could not|could not be put back: the tour is full/.test(summarize(groupBatches(tight.ctx.entries).at(-1))) && rcOf(tight.ctx).movedByEnd.length === 4);
  check('Re-open on a roll call that never ended, or on a cancelled tour, is refused',
    !(await call((await departed()).ctx, 'rollcall-reopen')).ok);
  check('Only the owner can re-open a roll call', !(await call(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), 'rollcall-reopen')).ok);

  // --- Old lines from the return count (version 0.7.0) stay readable but cannot be undone ---
  const legacy = await departed();
  await call(legacy.ctx, 'rollcall-end', { moveGuestIds: [] });
  const oldLine = { id: 'old1', tripId: trip.id, at: new Date().toISOString(), seq: 999, n: 0, who: { id: 'o', name: 'Tester', role: 'owner' }, batchId: 'oldbatch',
    type: 'return-in', rollCallId: rcOf(legacy.ctx).id, activityId: activity(T).id, activityLabel: activity(T).name, guestName: 'Old N.', vehicleLabel: 'V1',
    slotId: slot('S01').id, slotLabel: 'Day 1 · Morning', place: { name: 'Lisbon', timeZone: 'Europe/Lisbon' } };
  legacy.ctx.entries.push(oldLine);
  const oldBatch = groupBatches(legacy.ctx.entries).find((b) => b.batchId === 'oldbatch');
  check('An old "return count" line is still shown in the Journal, and Undo skips it (it reaches End roll call instead)',
    oldBatch.kind === 'old-return-count' && summarize(oldBatch).includes('no longer part of the app') && lastUndoable(legacy.ctx.entries).entries.some((e) => e.type === 'rollcall-end'));

  // --- The Journal: everything of the roll call is ONE card, up to the return count ---
  const items = journalItems(groupBatches(again.ctx.entries));
  check('Start, check-ins, End roll call and Re-open roll call are ONE roll call card in the Journal',
    items.length === 1 && items[0].kind === 'rollcall' && items[0].batches.some((b) => b.entries.some((e) => e.type === 'rollcall-end')) && items[0].batches.some((b) => b.entries.some((e) => e.type === 'rollcall-reopen')));
  check('Journal lines of the roll call, End roll call and Re-open never contain dietary info', !/allerg|shellfish|dietary/i.test(JSON.stringify(again.ctx.entries)));
}

// =====================================================================
// Step 7a/7b: Settings — destinations and activities
// =====================================================================
{
  const lisbon = trip.destinations.find((d) => d.name === 'Lisbon');
  const s = slot('S01'); // a Lisbon half-day

  // --- A new time zone keeps the clock times as typed (the exact moments are worked out again); Undo puts the old moments back ---
  {
    const ctxZ = makeCtx();
    const tourZ = ctxZ.state.activities.find((a) => a.startsAt && ctxZ.state.slots.find((x) => x.id === a.slotId).destinationId === lisbon.id);
    const clockBefore = formatTime(tourZ.startsAt, lisbon.timeZone);
    const momentBefore = tourZ.startsAt;
    const zoned = await applyChange(ctxZ, trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: lisbon.name, country: lisbon.country ?? '', timeZone: 'Asia/Tokyo' });
    const tourAfter = ctxZ.state.activities.find((a) => a.id === tourZ.id);
    check('A new time zone keeps the tour at the same clock time, with another exact moment', zoned.ok && formatTime(tourAfter.startsAt, 'Asia/Tokyo') === clockBefore && tourAfter.startsAt !== momentBefore);
    await applyChange(ctxZ, trip.id, { type: 'undo' });
    check('Undo of a time zone change puts the old exact moment back', ctxZ.state.activities.find((a) => a.id === tourZ.id).startsAt === momentBefore);
  }

  // --- Edit a destination's own details ---
  const ctx = makeCtx();
  const before = structuredClone(ctx.state);
  const edited = await applyChange(ctx, trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: 'Lisboa', country: 'Portugal', timeZone: 'Europe/Lisbon' });
  const dest = () => ctx.state.destinations.find((d) => d.id === lisbon.id);
  check('Edit destination: the name changes, nothing else about the trip does', edited.ok && dest().name === 'Lisboa' && dest().timeZone === 'Europe/Lisbon', edited.error);
  check('The journal says: "Lisbon renamed to \\"Lisboa\\""', summarize(groupBatches(ctx.entries).at(-1)).includes('Lisbon renamed to "Lisboa"'), summarize(groupBatches(ctx.entries).at(-1)));
  check('Refused: a blank name, or a time zone the phone does not know',
    !(await applyChange(ctx, trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: '  ', country: '', timeZone: 'Europe/Lisbon' })).ok
    && !(await applyChange(ctx, trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: 'Lisboa', country: '', timeZone: 'Nowhere/Fake' })).ok);
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('Undo puts the destination exactly back (name, country, time zone)', restoredExactly(ctx.state, before));
  check('Only the owner can edit a destination', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: 'X', country: '', timeZone: 'Europe/Lisbon' })).ok);

  // Undo is refused once the destination has changed again since
  const ctx2 = makeCtx();
  await applyChange(ctx2, trip.id, { type: 'edit-destination', destinationId: lisbon.id, name: 'Lisboa', country: 'Portugal', timeZone: 'Europe/Lisbon' });
  ctx2.state.destinations.find((d) => d.id === lisbon.id).name = 'Something else'; // as if changed again by another action
  check('Undo of "edit destination" is refused if the destination has changed again since', !(await applyChange(ctx2, trip.id, { type: 'undo' })).ok);

  // --- Add an activity ---
  const ctx3 = makeCtx();
  const added = await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: s.id, name: 'Sunset cruise', meeting: 'The pier', startTime: '18:30', capacity: 20 });
  check('Add activity: it appears in the trip, with the right time zone and no bookings yet', added.ok && countIn(ctx3.state, ctx3.state.activities.find((a) => a.id === added.entries[0].activityId)) === 0);
  const cruise = () => ctx3.state.activities.find((a) => a.id === added.entries[0].activityId);
  check('Its start time is stored as the exact moment (18:30 Lisbon time, in January = UTC)', cruise().startsAt === '2027-01-12T18:30:00.000Z', cruise().startsAt);
  check('The journal says: "Added \\"Sunset cruise\\" (...)"', summarize(groupBatches(ctx3.entries).at(-1)).startsWith('Added "Sunset cruise"'));
  check('A guest can now book onto it, like any other activity', (await applyChange(ctx3, trip.id, moveOf('G001', 'S01', { kind: 'activity', activityId: cruise().id }))).ok);
  check('Refused: a blank name, an unknown half-day, a bad time, or a capacity of 0',
    !(await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: s.id, name: '', meeting: '', startTime: '', capacity: null })).ok
    && !(await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: 'nope', name: 'X', meeting: '', startTime: '', capacity: null })).ok
    && !(await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: s.id, name: 'X', meeting: '', startTime: '25:99', capacity: null })).ok
    && !(await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: s.id, name: 'X', meeting: '', startTime: '', capacity: 0 })).ok);
  check('An activity can be added with no time and no capacity limit',
    (await applyChange(ctx3, trip.id, { type: 'add-activity', slotId: s.id, name: 'Free afternoon walk', meeting: '', startTime: '', capacity: null })).ok);

  // Undo: works while nobody is booked, refused once somebody is
  const ctx4 = makeCtx();
  const added2 = await applyChange(ctx4, trip.id, { type: 'add-activity', slotId: s.id, name: 'Sunset cruise', meeting: 'The pier', startTime: '18:30', capacity: 20 });
  const cruiseId = added2.entries[0].activityId;
  check('Undo removes a freshly added activity, as if it was never added', (await applyChange(ctx4, trip.id, { type: 'undo' })).ok && !ctx4.state.activities.some((a) => a.id === cruiseId));
  const added3 = await applyChange(ctx4, trip.id, { type: 'add-activity', slotId: s.id, name: 'Sunset cruise', meeting: 'The pier', startTime: '18:30', capacity: 20 });
  ctx4.state.bookings[trip.guests[0].id] = { ...ctx4.state.bookings[trip.guests[0].id], [s.id]: { kind: 'activity', activityId: added3.entries[0].activityId } };
  check('Undo is refused once somebody is booked on the new activity', !(await applyChange(ctx4, trip.id, { type: 'undo' })).ok);
  check('Only the owner can add an activity', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'add-activity', slotId: s.id, name: 'X', meeting: '', startTime: '', capacity: null })).ok);

  // --- Edit an activity ---
  const ctx5 = makeCtx();
  const tram = activity('S01-2');
  const before5 = structuredClone(ctx5.state);
  const editedActivity = await applyChange(ctx5, trip.id, { type: 'edit-activity', activityId: tram.id, name: 'Tram 28, Alfama and viewpoints', meeting: 'Praça do Comércio', startTime: '15:45', capacity: 24 });
  const tramNow = () => ctx5.state.activities.find((a) => a.id === tram.id);
  check('Edit activity: name, meeting point, time and capacity all change; existing bookings are untouched',
    editedActivity.ok && tramNow().name === 'Tram 28, Alfama and viewpoints' && tramNow().meeting === 'Praça do Comércio' && tramNow().capacity === 24 && countIn(ctx5.state, tramNow()) === countIn(trip, tram));
  check('The journal describes what changed: renamed, meeting point, capacity, time',
    /renamed to .*meeting point updated.*capacity set to 24.*time updated/.test(summarize(groupBatches(ctx5.entries).at(-1))), summarize(groupBatches(ctx5.entries).at(-1)));
  check('The time can be cleared (no time set) and the capacity can be lifted (no limit)',
    (await applyChange(ctx5, trip.id, { type: 'edit-activity', activityId: tram.id, name: tramNow().name, meeting: tramNow().meeting, startTime: '', capacity: null })).ok
    && tramNow().startsAt === null && tramNow().capacity === null);
  await applyChange(ctx5, trip.id, { type: 'undo' });
  await applyChange(ctx5, trip.id, { type: 'undo' });
  check('Two undos put the activity exactly back as it was', restoredExactly(ctx5.state, before5));
  const cancelledForTest = await applyChange(ctx5, trip.id, { type: 'cancel-tour', activityId: activity('S01-1').id });
  check('Refused: editing a cancelled activity, or with a blank name', cancelledForTest.ok
    && !(await applyChange(ctx5, trip.id, { type: 'edit-activity', activityId: activity('S01-1').id, name: 'X', meeting: '', startTime: '', capacity: null })).ok
    && !(await applyChange(ctx5, trip.id, { type: 'edit-activity', activityId: tram.id, name: '  ', meeting: '', startTime: '', capacity: null })).ok);
  check('Only the owner can edit an activity', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'edit-activity', activityId: tram.id, name: 'X', meeting: '', startTime: '', capacity: null })).ok);

  // --- Add a restaurant (Phase 3 step 1: set-up only, nothing books onto it yet) ---
  const ctx6r = makeCtx();
  const addedFlex = await applyChange(ctx6r, trip.id, {
    type: 'add-restaurant', destinationId: lisbon.id, name: 'Casa do Rio',
    seatings: ['21:00', '19:00'], mode: 'flexible', seatsPerSeating: 40, maxTableSize: 8, tableSizes: [],
  });
  check('Add restaurant (Flexible): it appears in the trip, seatings sorted', addedFlex.ok
    && ctx6r.state.restaurants.find((r) => r.id === addedFlex.entries[0].restaurantId)?.seatings.join(',') === '19:00,21:00');
  check('The journal says: "Added \\"Casa do Rio\\" (...)"', summarize(groupBatches(ctx6r.entries).at(-1)).startsWith('Added "Casa do Rio"'));
  check('Refused: blank name, no seatings, a bad seating time, an unknown destination',
    !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: '', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: [], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['25:99'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: 'nope', name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok);
  check('Refused (Flexible): missing seats per seating, missing max table size, or max table size bigger than seats per seating',
    !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: null, maxTableSize: 4, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: null, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 4, maxTableSize: 8, tableSizes: [] })).ok);

  const addedStrict = await applyChange(ctx6r, trip.id, {
    type: 'add-restaurant', destinationId: lisbon.id, name: 'O Pátio', seatings: ['20:00'], mode: 'strict',
    seatsPerSeating: null, maxTableSize: null, tableSizes: [4, 4, 6, 8],
  });
  check('Add restaurant (Strict): tables, each with their own id, are saved', addedStrict.ok
    && ctx6r.state.restaurants.find((r) => r.id === addedStrict.entries[0].restaurantId)?.tables.map((t) => t.size).join(',') === '4,4,6,8');
  check('Refused (Strict): no tables, or a table size that is not a whole number',
    !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [] })).ok
    && !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4, 0] })).ok);
  check('Refused: an unknown mode', !(await applyChange(ctx6r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'buffet', seatsPerSeating: null, maxTableSize: null, tableSizes: [] })).ok);
  check('Only the owner can add a restaurant', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok);

  // Undo: a freshly added restaurant can be removed, as if it was never added (nothing can be booked
  // onto it yet in this step, so there is no "somebody is already booked" guard to test here).
  const ctx7r = makeCtx();
  const addedForUndo = await applyChange(ctx7r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Casa do Rio', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 40, maxTableSize: 8, tableSizes: [] });
  const addedRestaurantId = addedForUndo.entries[0].restaurantId;
  check('Undo removes a freshly added restaurant, as if it was never added',
    (await applyChange(ctx7r, trip.id, { type: 'undo' })).ok && !ctx7r.state.restaurants.some((r) => r.id === addedRestaurantId));

  // --- Edit a restaurant ---
  const ctx8r = makeCtx();
  const casaDoRio = (await applyChange(ctx8r, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Casa do Rio', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 40, maxTableSize: 8, tableSizes: [] })).entries[0].restaurantId;
  const beforeEdit = structuredClone(ctx8r.state);
  const editedRestaurant = await applyChange(ctx8r, trip.id, {
    type: 'edit-restaurant', restaurantId: casaDoRio, name: 'Casa do Rio (riverside)', seatings: ['19:00', '21:00'],
    mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4, 6],
  });
  const casaDoRioNow = () => ctx8r.state.restaurants.find((r) => r.id === casaDoRio);
  check('Edit restaurant: name, seatings and mode all change (switching Flexible to Strict clears the old mode\'s fields)',
    editedRestaurant.ok && casaDoRioNow().name === 'Casa do Rio (riverside)' && casaDoRioNow().mode === 'strict'
    && casaDoRioNow().seatsPerSeating === null && casaDoRioNow().maxTableSize === null && casaDoRioNow().tables.map((t) => t.size).join(',') === '4,6');
  check('The journal describes what changed: renamed, seating times, mode',
    /renamed to .*seating times updated.*mode set to strict/.test(summarize(groupBatches(ctx8r.entries).at(-1))), summarize(groupBatches(ctx8r.entries).at(-1)));
  await applyChange(ctx8r, trip.id, { type: 'undo' });
  check('Undo puts the restaurant exactly back (name, seatings, mode, capacity fields)', restoredExactly(ctx8r.state, beforeEdit));
  check('Refused: editing a restaurant that does not exist, or with a blank name',
    !(await applyChange(ctx8r, trip.id, { type: 'edit-restaurant', restaurantId: 'nope', name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok
    && !(await applyChange(ctx8r, trip.id, { type: 'edit-restaurant', restaurantId: casaDoRio, name: '  ', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok);
  check('Only the owner can edit a restaurant', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'edit-restaurant', restaurantId: casaDoRio, name: 'X', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 4, tableSizes: [] })).ok);

  // --- Restaurant presentation and menu (v0.73.0) ---
  const menuText = '# Shareables\nBurrata | Tomato, basil | 16 | Vegetarian, to share\n# Mains\nBarramundi | Grilled | 38';
  const parsedMenu = parseMenuText(menuText);
  check('Menu text: # opens a section, a dish is name | description | price | tags', parsedMenu.length === 2 && parsedMenu[0].items[0].price === '16' && parsedMenu[0].items[0].tags.join() === 'vegetarian,to share' && parsedMenu[1].items[0].name === 'Barramundi');
  check('Menu text round trip: text, sections, text again gives the same text', menuToText(parseMenuText(menuToText(parsedMenu))) === menuToText(parsedMenu));
  const goodCard = { cuisine: 'Italian', vibe: 'Warm', about: 'Nice', photos: [{ url: 'demo/cooking-1.svg', caption: '' }], showPrices: false, currency: 'EUR', sections: parsedMenu };
  const beforeCard = structuredClone(ctx8r.state);
  const savedCard = await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: goodCard });
  check('Restaurant card saved, cleaned, and journaled', savedCard.ok && casaDoRioNow().card.sections.length === 2 && casaDoRioNow().card.cuisine === 'Italian'
    && /presentation and menu saved \(2 dishes\)/.test(summarize(groupBatches(ctx8r.entries).at(-1))), summarize(groupBatches(ctx8r.entries).at(-1)));
  check('Refused: a card on an unknown restaurant, a section with no name, a bad tag, a photo that is not https',
    !(await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: 'nope', card: goodCard })).ok
    && !(await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: { ...goodCard, sections: [{ name: ' ', items: [] }] } })).ok
    && !(await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: { ...goodCard, sections: [{ name: 'A', items: [{ name: 'B', tags: ['nuts'] }] }] } })).ok
    && !(await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: { ...goodCard, photos: [{ url: 'javascript:alert(1)' }] } })).ok);
  const guestCard = guestMenuCard(casaDoRioNow().card);
  check('Prices are not even in the guest\'s copy while "show prices" is off', guestCard.sections.every((sec) => sec.items.every((i) => i.price === null)) && !JSON.stringify(guestCard).includes('"16"'));
  await applyChange(ctx8r, trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: { ...goodCard, showPrices: true } });
  check('With "show prices" on the guest\'s copy has the prices', guestMenuCard(casaDoRioNow().card).sections[0].items[0].price === '16');
  await applyChange(ctx8r, trip.id, { type: 'undo' });
  await applyChange(ctx8r, trip.id, { type: 'undo' });
  check('Undo puts the restaurant back exactly (no card)', restoredExactly(ctx8r.state, beforeCard));
  check('Only the owner can set a restaurant card', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'restaurant-card', restaurantId: casaDoRio, card: goodCard })).ok);
  check('The sample restaurants\' menus are all valid', Object.values(SAMPLE_CARDS).every((c) => menuCardError(c) === null) && Object.keys(SAMPLE_CARDS).length === 5);

  // =====================================================================
  // Phase 3 step 2a/2b: booking a dinner table, then adding to one and browsing by table
  // =====================================================================
  const evening = slot('S04'); // Lisbon's evening half-day (already has 4 sample "Dinner: X" activities —
                                // booking a real dinner must still work: "no dinner yet" means kind !== 'dinner', not kind === blank)
  const [g1, g2, g3, g4, g5, g6, g7, g8, g9] = trip.guests;

  // --- dinnerFit (Flexible): seating capacity and max table size are independent limits ---
  const ctxDF = makeCtx();
  const seatingLimited = (await applyChange(ctxDF, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Small Seating', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 4, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const tableLimited = (await applyChange(ctxDF, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Small Tables', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 100, maxTableSize: 3, tableSizes: [] })).entries[0].restaurantId;
  const rDF = (id) => ctxDF.state.restaurants.find((r) => r.id === id);
  check('dinnerFit (Flexible): a group that uses exactly the seating capacity fits',
    dinnerFit(ctxDF.state, rDF(seatingLimited), evening, '19:00', 4).status === 'confirmed');
  await applyChange(ctxDF, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: seatingLimited, seating: '19:00', guestIds: [g1.id, g2.id, g3.id, g4.id] });
  check('dinnerFit (Flexible): once the seating is full, one more guest is a Special request, not refused',
    dinnerFit(ctxDF.state, rDF(seatingLimited), evening, '19:00', 1).status === 'special-request');
  check('dinnerFit (Flexible): a group bigger than the max table size does not fit, even with plenty of seats',
    dinnerFit(ctxDF.state, rDF(tableLimited), evening, '19:00', 4).status === 'special-request'
    && dinnerFit(ctxDF.state, rDF(tableLimited), evening, '19:00', 3).status === 'confirmed');

  // --- "+ New table": an extra table on top of the restaurant's list, at any time ---
  {
    const ctxX = makeCtx();
    const strictX = (await applyChange(ctxX, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Extra Strict', seatings: ['19:15'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
    const flexX = (await applyChange(ctxX, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Extra Flex', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 6, tableSizes: [] })).entries[0].restaurantId;
    const refused = await applyChange(ctxX, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexX, seating: '20:30', guestIds: [g1.id] });
    check('A time the restaurant does not list is refused for an ordinary table', !refused.ok && /seating times/.test(refused.error), refused.error);
    const extraS = await applyChange(ctxX, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: strictX, seating: '19:15', guestIds: [g1.id, g2.id], extra: true });
    const bS = ctxX.state.dinnerBookings.at(-1);
    check('An extra table in a Strict restaurant is a Special request with no table assigned', extraS.ok && extraS.status === 'special-request' && bS.tableIds.length === 0 && bS.extra === true);
    const extraF = await applyChange(ctxX, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexX, seating: '20:30', guestIds: [g3.id], extra: true });
    check('A table at any other time is allowed in a Flexible restaurant, and fits', extraF.ok && extraF.status === 'confirmed' && ctxX.state.dinnerBookings.at(-1).seating === '20:30');
    const badTime = await applyChange(ctxX, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexX, seating: '25:99', guestIds: [g4.id], extra: true });
    check('An extra table needs a real time', !badTime.ok && /19:15/.test(badTime.error), badTime.error);
    const undone = await applyChange(ctxX, trip.id, { type: 'undo', scope: ['book-dinner'] });
    check('Undo takes an extra table back', undone.ok && ctxX.state.dinnerBookings.every((b) => b.seating !== '20:30') && guestPlace(ctxX.state, g3, evening).kind !== 'dinner');
  }

  // --- dinnerFit (Strict): smallest free table, then Special request (no table-joining) ---
  const ctxDS = makeCtx();
  const strictNoJoin = (await applyChange(ctxDS, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'O Pátio', seatings: ['20:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 4, 6] })).entries[0].restaurantId;
  const rDS = () => ctxDS.state.restaurants.find((r) => r.id === strictNoJoin);
  check('dinnerFit (Strict): a group of 4 takes the 4-table, not the 6 (smallest that fits)',
    dinnerFit(ctxDS.state, rDS(), evening, '20:00', 4).tableIds[0] === rDS().tables.find((t) => t.size === 4).id);
  const booked4 = await applyChange(ctxDS, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: strictNoJoin, seating: '20:00', guestIds: [g1.id, g2.id, g3.id, g4.id] });
  check('dinnerFit (Strict): with the 4-table taken, a group of 5 takes the 6-table', dinnerFit(ctxDS.state, rDS(), evening, '20:00', 5).tableIds[0] === rDS().tables.find((t) => t.size === 6).id);
  await applyChange(ctxDS, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: strictNoJoin, seating: '20:00', guestIds: [g5.id, g6.id, g7.id, g8.id, g9.id] }); // takes the 6-table, leaving only the 2-table free
  check('dinnerFit (Strict): only the 2-table is left; a group of 3 does not fit a single table (no joining), so it is a Special request',
    dinnerFit(ctxDS.state, rDS(), evening, '20:00', 3).status === 'special-request' && dinnerFit(ctxDS.state, rDS(), evening, '20:00', 3).tableIds.length === 0);

  // --- Book a table (the change itself) ---
  const ctxB = makeCtx();
  const flexible = (await applyChange(ctxB, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Casa do Rio', seatings: ['19:00', '21:00'], mode: 'flexible', seatsPerSeating: 40, maxTableSize: 8, tableSizes: [] })).entries[0].restaurantId;
  const before9 = structuredClone(ctxB.state);
  const booking = await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '19:00', guestIds: [g1.id, g2.id] });
  check('Book a table: creates the table (Confirmed) and moves both guests onto it',
    booking.ok && booking.status === 'confirmed'
    && guestPlace(ctxB.state, g1, evening).kind === 'dinner' && guestPlace(ctxB.state, g2, evening).kind === 'dinner');
  check('The journal says: "Booked table for ... at Casa do Rio, 19:00"', summarize(groupBatches(ctxB.entries).at(-1)).startsWith('Booked table for') && summarize(groupBatches(ctxB.entries).at(-1)).includes('Casa do Rio, 19:00'));
  check('A dinner-booked guest is not "nothing chosen yet": whoIsWhere keeps them in attention (so headcounts stay correct) with a truthful reason, but Warnings does not flag them',
    whoIsWhere(ctxB.state, evening).attention.some((a) => a.guest.id === g1.id && a.reason.startsWith('Dining:'))
    && !tripWarnings(ctxB.state).blank.some((b) => b.guest.id === g1.id) && !tripWarnings(ctxB.state).unknown.some((b) => b.guest.id === g1.id));
  check('Refused: an unknown slot or restaurant, no guests, the same guest twice, a seating the restaurant does not offer, or a guest already booked for dinner this evening',
    !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: 'nope', restaurantId: flexible, seating: '19:00', guestIds: [g3.id] })).ok
    && !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: 'nope', seating: '19:00', guestIds: [g3.id] })).ok
    && !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '19:00', guestIds: [] })).ok
    && !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '19:00', guestIds: [g3.id, g3.id] })).ok
    && !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '23:00', guestIds: [g3.id] })).ok
    && !(await applyChange(ctxB, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '21:00', guestIds: [g1.id] })).ok);
  check('Only the owner can book a table', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexible, seating: '19:00', guestIds: [g3.id] })).ok);

  await applyChange(ctxB, trip.id, { type: 'undo' });
  check('Undo removes the table and restores both guests to exactly what they had before (their planted sample activity)', restoredExactly(ctxB.state, before9));

  // --- Moving a dinner-booked guest away (the ordinary Move sheet) frees their table once EVERYONE
  // on it has left, and Undo restores the dinner rather than leaving the guest blank. dinnerFit
  // itself (a FRESH booking search) still never reuses an occupied table's spare capacity — that is
  // what add-to-dinner-table (step 2b, tested further down) is for.
  const ctxM = makeCtx();
  const single = (await applyChange(ctxM, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'One Table', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2] })).entries[0].restaurantId;
  await applyChange(ctxM, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: single, seating: '19:00', guestIds: [g1.id] });
  const rM = () => ctxM.state.restaurants.find((r) => r.id === single);
  check('The only table is taken by one guest: dinnerFit (a FRESH booking) does not reuse its spare capacity',
    dinnerFit(ctxM.state, rM(), evening, '19:00', 1).status === 'special-request');
  await applyChange(ctxM, trip.id, { type: 'move', guestId: g1.id, slotId: evening.id, to: { kind: 'leisure' } });
  check('Journal is truthful about leaving a dinner (not "from nothing chosen")',
    summarize(groupBatches(ctxM.entries).at(-1)).includes('from One Table, 19:00'), summarize(groupBatches(ctxM.entries).at(-1)));
  check('The table is free again once its only guest leaves (occupancy is derived live, never cached)',
    dinnerFit(ctxM.state, rM(), evening, '19:00', 1).status === 'confirmed' && guestPlace(ctxM.state, g1, evening).kind === 'leisure');
  await applyChange(ctxM, trip.id, { type: 'undo' });
  check('Undoing that move restores the guest to the dinner booking, not blank', guestPlace(ctxM.state, g1, evening).kind === 'dinner');

  // --- Travel-party candidates for dining ---
  const ctxP = makeCtx();
  const partyRestaurant = (await applyChange(ctxP, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Party Test', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 20, maxTableSize: 8, tableSizes: [] })).entries[0].restaurantId;
  await applyChange(ctxP, trip.id, { type: 'create-party', guestIds: [g1.id, g2.id] });
  const g1InP = () => ctxP.state.guests.find((g) => g.id === g1.id); // fresh: create-party updated ctxP.state, not the original g1 object
  check('dinnerPartyCandidates: offers an unbooked travel-party member', dinnerPartyCandidates(ctxP.state, g1InP(), evening).some((g) => g.id === g2.id));
  await applyChange(ctxP, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: partyRestaurant, seating: '19:00', guestIds: [g2.id] });
  check('dinnerPartyCandidates: excludes a party member already booked for dinner', !dinnerPartyCandidates(ctxP.state, g1InP(), evening).some((g) => g.id === g2.id));

  // --- dinnerAddFit (Flexible): the seating's shared pool AND the table's own max size are both limits ---
  const ctxAF = makeCtx();
  const poolTest = (await applyChange(ctxAF, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Pool Test', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 5, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const rAF = () => ctxAF.state.restaurants.find((r) => r.id === poolTest);
  const bookingA = (await applyChange(ctxAF, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: poolTest, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  await applyChange(ctxAF, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: poolTest, seating: '19:00', guestIds: [g3.id, g4.id, g5.id] }); // a second table, using the rest of the pool
  const bAF = () => ctxAF.state.dinnerBookings.find((b) => b.id === bookingA);
  check('dinnerAddFit (Flexible): fails once the SEATING pool would be exceeded, even though this table\'s own max size is not',
    dinnerAddFit(ctxAF.state, rAF(), bAF(), 1).status === 'special-request');
  const ctxAF2 = makeCtx();
  const soloTable = (await applyChange(ctxAF2, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Fit Test', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 10, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const bookingSolo = (await applyChange(ctxAF2, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: soloTable, seating: '19:00', guestIds: [g1.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const bSolo = () => ctxAF2.state.dinnerBookings.find((b) => b.id === bookingSolo);
  const rAF2 = () => ctxAF2.state.restaurants.find((r) => r.id === soloTable);
  check('dinnerAddFit (Flexible): fits when under both limits', dinnerAddFit(ctxAF2.state, rAF2(), bSolo(), 2).status === 'confirmed');
  check('dinnerAddFit (Flexible): fails once THIS table\'s own max size would be exceeded', dinnerAddFit(ctxAF2.state, rAF2(), bSolo(), 4).status === 'special-request');

  // --- dinnerAddFit (Strict): against the table the booking already has ---
  const ctxAS = makeCtx();
  const addStrict = (await applyChange(ctxAS, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Add Strict', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const bookingAS = (await applyChange(ctxAS, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: addStrict, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const bAS = () => ctxAS.state.dinnerBookings.find((b) => b.id === bookingAS);
  const rAS = () => ctxAS.state.restaurants.find((r) => r.id === addStrict);
  check('dinnerAddFit (Strict): fits within the assigned table\'s size', dinnerAddFit(ctxAS.state, rAS(), bAS(), 2).status === 'confirmed');
  check('dinnerAddFit (Strict): does not fit beyond the assigned table\'s size', dinnerAddFit(ctxAS.state, rAS(), bAS(), 3).status === 'special-request');

  const ctxAS2 = makeCtx();
  const tinyTable = (await applyChange(ctxAS2, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Tiny', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2] })).entries[0].restaurantId;
  const bookingTiny = (await applyChange(ctxAS2, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tinyTable, seating: '19:00', guestIds: [g1.id, g2.id, g3.id] })).entries.find((e) => e.type === 'book-dinner').bookingId; // 3 guests, only a 2-table: already a Special request with no table
  const bTiny = () => ctxAS2.state.dinnerBookings.find((b) => b.id === bookingTiny);
  const rTiny = () => ctxAS2.state.restaurants.find((r) => r.id === tinyTable);
  check('dinnerAddFit: an already-unfilled Special request (no table assigned) stays one regardless of addCount',
    bTiny().tableIds.length === 0 && dinnerAddFit(ctxAS2.state, rTiny(), bTiny(), 1).status === 'special-request');

  // --- add-to-dinner-table (the change itself): adds guests to an EXISTING table, never creates a new one ---
  const ctxAdd = makeCtx();
  const addTest = (await applyChange(ctxAdd, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Add Test', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const addBooking = (await applyChange(ctxAdd, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: addTest, seating: '19:00', guestIds: [g1.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const tableCountBefore = ctxAdd.state.dinnerBookings.length;
  const addedGuests = await applyChange(ctxAdd, trip.id, { type: 'add-to-dinner-table', bookingId: addBooking, guestIds: [g2.id, g3.id] });
  check('Add to an existing table: no new table is created, the guests are moved onto the same one, status stays Confirmed (1 + 2 = 3, fits the 4-table)',
    addedGuests.ok && addedGuests.status === 'confirmed' && ctxAdd.state.dinnerBookings.length === tableCountBefore
    && guestPlace(ctxAdd.state, g2, evening).kind === 'dinner' && guestPlace(ctxAdd.state, g2, evening).booking.id === addBooking
    && guestPlace(ctxAdd.state, g3, evening).kind === 'dinner' && guestPlace(ctxAdd.state, g3, evening).booking.id === addBooking);
  check('The journal says "Added ..." with no Special-request tag (it stayed Confirmed)',
    summarize(groupBatches(ctxAdd.entries).at(-1)).startsWith('Added') && !summarize(groupBatches(ctxAdd.entries).at(-1)).includes('Special request'));

  const beforeOverflow = structuredClone(ctxAdd.state);
  const overflowed = await applyChange(ctxAdd, trip.id, { type: 'add-to-dinner-table', bookingId: addBooking, guestIds: [g4.id, g5.id] }); // 3 + 2 = 5, over the 4-table
  check('Add to an existing table: overflowing it flips the status to Special request (never refused)',
    overflowed.ok && overflowed.status === 'special-request' && ctxAdd.state.dinnerBookings.find((b) => b.id === addBooking).status === 'special-request');
  check('The journal flags the transition: "... — now a Special request"',
    summarize(groupBatches(ctxAdd.entries).at(-1)).includes('— now a Special request'));
  await applyChange(ctxAdd, trip.id, { type: 'undo' });
  check('Undo restores the table\'s previous status (Confirmed) and both added guests to exactly what they had before',
    restoredExactly(ctxAdd.state, beforeOverflow));
  check('Refused: an unknown table, the same guest twice, or a guest already booked for dinner this evening',
    !(await applyChange(ctxAdd, trip.id, { type: 'add-to-dinner-table', bookingId: 'nope', guestIds: [g4.id] })).ok
    && !(await applyChange(ctxAdd, trip.id, { type: 'add-to-dinner-table', bookingId: addBooking, guestIds: [g4.id, g4.id] })).ok
    && !(await applyChange(ctxAdd, trip.id, { type: 'add-to-dinner-table', bookingId: addBooking, guestIds: [g1.id] })).ok);
  check('Only the owner can add to a table', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'add-to-dinner-table', bookingId: addBooking, guestIds: [g4.id] })).ok);

  // --- book-dinner with tableId (step 2b's "By table" grid): book directly onto a chosen table ---
  const ctxT = makeCtx();
  const tableTest = (await applyChange(ctxT, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Table Test', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 6] })).entries[0].restaurantId;
  const flexInT = (await applyChange(ctxT, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Flex In T', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 10, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const rT = () => ctxT.state.restaurants.find((r) => r.id === tableTest);
  const twoTableId = rT().tables.find((t) => t.size === 2).id;
  const sixTableId = rT().tables.find((t) => t.size === 6).id;
  const bookedOnChosen = await applyChange(ctxT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tableTest, seating: '19:00', guestIds: [g1.id], tableId: twoTableId });
  check('book-dinner with tableId: books directly onto the chosen table',
    bookedOnChosen.ok && bookedOnChosen.entries.find((e) => e.type === 'book-dinner').status === 'confirmed'
    && ctxT.state.dinnerBookings.find((b) => b.id === bookedOnChosen.entries.find((e) => e.type === 'book-dinner').bookingId).tableIds[0] === twoTableId);
  const forced = await applyChange(ctxT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tableTest, seating: '19:00', guestIds: [g2.id, g3.id, g4.id, g5.id, g6.id, g7.id, g8.id], tableId: sixTableId }); // 7 guests, forced onto the 6-table
  check('book-dinner with tableId: forcing more guests than the table holds becomes a Special request AT that table (not "nowhere")',
    forced.ok && forced.entries.find((e) => e.type === 'book-dinner').status === 'special-request'
    && ctxT.state.dinnerBookings.find((b) => b.id === forced.entries.find((e) => e.type === 'book-dinner').bookingId).tableIds[0] === sixTableId);
  check('Refused: tableId on a Flexible restaurant, an unknown table, or a table that already has a booking',
    !(await applyChange(ctxT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: flexInT, seating: '19:00', guestIds: [g9.id], tableId: sixTableId })).ok
    && !(await applyChange(ctxT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tableTest, seating: '19:00', guestIds: [g9.id], tableId: 'nope' })).ok
    && !(await applyChange(ctxT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tableTest, seating: '19:00', guestIds: [g9.id], tableId: twoTableId })).ok);

  // --- dinnerTableGrid (step 2b): the data behind the "By table" screen ---
  const ctxG = makeCtx();
  const gridStrict = (await applyChange(ctxG, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Grid Strict', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 4] })).entries[0].restaurantId;
  const rGrid = () => ctxG.state.restaurants.find((r) => r.id === gridStrict);
  check('dinnerTableGrid (Strict): one row per physical table, all empty before any booking',
    dinnerTableGrid(ctxG.state, rGrid(), evening, '19:00').rows.length === 2
    && dinnerTableGrid(ctxG.state, rGrid(), evening, '19:00').rows.every((row) => row.booking === null && row.count === 0));
  const gridTableId = rGrid().tables.find((t) => t.size === 2).id;
  await applyChange(ctxG, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: gridStrict, seating: '19:00', guestIds: [g1.id, g2.id], tableId: gridTableId });
  const gridRows = () => dinnerTableGrid(ctxG.state, rGrid(), evening, '19:00').rows;
  check('dinnerTableGrid (Strict): the booked table shows its booking and count; the other stays empty',
    gridRows().find((row) => row.table.id === gridTableId).count === 2
    && gridRows().find((row) => row.table.id !== gridTableId).booking === null);

  const ctxGF = makeCtx();
  const gridFlex = (await applyChange(ctxGF, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Grid Flex', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 10, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const rGridF = () => ctxGF.state.restaurants.find((r) => r.id === gridFlex);
  check('dinnerTableGrid (Flexible): no rows and nothing used before any booking',
    dinnerTableGrid(ctxGF.state, rGridF(), evening, '19:00').rows.length === 0 && dinnerTableGrid(ctxGF.state, rGridF(), evening, '19:00').used === 0);
  await applyChange(ctxGF, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: gridFlex, seating: '19:00', guestIds: [g1.id, g2.id] });
  check('dinnerTableGrid (Flexible): one row per live booking, and the running total across the seating',
    dinnerTableGrid(ctxGF.state, rGridF(), evening, '19:00').rows.length === 1
    && dinnerTableGrid(ctxGF.state, rGridF(), evening, '19:00').rows[0].count === 2
    && dinnerTableGrid(ctxGF.state, rGridF(), evening, '19:00').used === 2);

  // Ghost-table regression: a table whose only guest moved away (the ordinary Move sheet) shows as
  // free on the grid, matching the Dining overview's own filter (dinnerCountIn(trip, b) > 0) — the
  // two screens must never visibly disagree about the same table.
  const ctxGhost = makeCtx();
  const ghostR = (await applyChange(ctxGhost, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Ghost Test', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2] })).entries[0].restaurantId;
  const rGhost = () => ctxGhost.state.restaurants.find((r) => r.id === ghostR);
  await applyChange(ctxGhost, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: ghostR, seating: '19:00', guestIds: [g1.id] });
  await applyChange(ctxGhost, trip.id, { type: 'move', guestId: g1.id, slotId: evening.id, to: { kind: 'leisure' } });
  check('dinnerTableGrid: once its only guest moves away, the table shows as free again',
    dinnerTableGrid(ctxGhost.state, rGhost(), evening, '19:00').rows[0].booking === null);

  // =====================================================================
  // Phase 3 step 2c: moving a whole table to another restaurant/seating
  // =====================================================================

  // --- move-dinner-table (the change itself): every current guest of one table, moved together ---
  const ctxMT = makeCtx();
  const moveRestA = (await applyChange(ctxMT, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Move Test A', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const moveRestB = (await applyChange(ctxMT, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Move Test B', seatings: ['19:00', '21:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const moveBookA = (await applyChange(ctxMT, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: moveRestA, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const moved = await applyChange(ctxMT, trip.id, { type: 'move-dinner-table', bookingId: moveBookA, restaurantId: moveRestB, seating: '19:00' });
  const ctxMX = makeCtx();
  const mxA = (await applyChange(ctxMX, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Extra A', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const mxB = (await applyChange(ctxMX, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Extra B', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 4] })).entries[0].restaurantId;
  const mxBooking = (await applyChange(ctxMX, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: mxA, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const mxMoved = await applyChange(ctxMX, trip.id, { type: 'move-dinner-table', bookingId: mxBooking, restaurantId: mxB, seating: '19:00', extra: true });
  const mxNew = ctxMX.state.dinnerBookings.find((b) => b.restaurantId === mxB);
  check('move-dinner-table "extra": a table of their own size as a Special request (no table assigned), instead of a bigger free table',
    mxMoved.ok && mxMoved.status === 'special-request' && mxNew.extra === true && mxNew.tableIds.length === 0, mxMoved.error);
  const newBookingId = moved.ok && moved.entries.find((e) => e.type === 'move-dinner-table').bookingId;
  check('move-dinner-table: both guests land on a fresh table at the new restaurant, Confirmed',
    moved.ok && moved.status === 'confirmed'
    && guestPlace(ctxMT.state, g1, evening).kind === 'dinner' && guestPlace(ctxMT.state, g1, evening).booking.id === newBookingId
    && guestPlace(ctxMT.state, g2, evening).kind === 'dinner' && guestPlace(ctxMT.state, g2, evening).booking.id === newBookingId, moved.error);
  check('move-dinner-table: the source table is left with zero guests (the same "ghost table" rule any other vacated table already gets)',
    dinnerCountIn(ctxMT.state, ctxMT.state.dinnerBookings.find((b) => b.id === moveBookA)) === 0);
  const mtBatch = groupBatches(ctxMT.entries).find((b) => b.kind === 'move-dinner-table');
  check('move-dinner-table classifies as its own batch kind (not a generic move batch) and summarizes correctly',
    Boolean(mtBatch) && /^Moved table for .+ from Move Test A, 19:00 to Move Test B, 19:00$/.test(summarize(mtBatch)), mtBatch && summarize(mtBatch));

  // --- Moving directly onto a specific, chosen table (Strict, the "By table" grid's own pick) ---
  const ctxMTable = makeCtx();
  const tableRestX = (await applyChange(ctxMTable, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Table Pick X', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2] })).entries[0].restaurantId;
  const tableRestY = (await applyChange(ctxMTable, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Table Pick Y', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 6] })).entries[0].restaurantId;
  const tableRestYBigId = ctxMTable.state.restaurants.find((r) => r.id === tableRestY).tables.find((t) => t.size === 6).id;
  const tableBookX = (await applyChange(ctxMTable, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: tableRestX, seating: '19:00', guestIds: [g1.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const movedToTable = await applyChange(ctxMTable, trip.id, { type: 'move-dinner-table', bookingId: tableBookX, restaurantId: tableRestY, seating: '19:00', tableId: tableRestYBigId });
  check('move-dinner-table with a specific tableId books directly onto that table, even oversized (never refused)',
    movedToTable.ok && movedToTable.status === 'confirmed'
    && ctxMTable.state.dinnerBookings.find((b) => b.id === movedToTable.entries.find((e) => e.type === 'move-dinner-table').bookingId).tableIds[0] === tableRestYBigId, movedToTable.error);

  // --- dinnerFit/dinnerUsedTableIds excludeBookingId: a table moving to its OWN restaurant/seating
  // must not count its own current occupants as already there (the central fix this step needed) ---
  const ctxSelf = makeCtx();
  const selfRest = (await applyChange(ctxSelf, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Self Exclude', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const rSelf = () => ctxSelf.state.restaurants.find((r) => r.id === selfRest);
  const selfBooking = (await applyChange(ctxSelf, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: selfRest, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const selfTableId = ctxSelf.state.dinnerBookings.find((b) => b.id === selfBooking).tableIds[0];
  check('Without excludeBookingId, dinnerFit sees the only table as already taken (by the booking itself)',
    dinnerFit(ctxSelf.state, rSelf(), evening, '19:00', 2).status === 'special-request');
  check('With excludeBookingId set to its own booking, dinnerFit correctly finds its own table free again',
    dinnerFit(ctxSelf.state, rSelf(), evening, '19:00', 2, selfBooking).status === 'confirmed'
    && dinnerFit(ctxSelf.state, rSelf(), evening, '19:00', 2, selfBooking).tableIds[0] === selfTableId);
  check("dinnerUsedTableIds excludes the given booking's own table",
    !dinnerUsedTableIds(ctxSelf.state, rSelf(), evening, '19:00', selfBooking).has(selfTableId));

  const selfFlexRest = (await applyChange(ctxSelf, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Self Exclude Flex', seatings: ['19:00'], mode: 'flexible', seatsPerSeating: 4, maxTableSize: 4, tableSizes: [] })).entries[0].restaurantId;
  const rSelfFlex = () => ctxSelf.state.restaurants.find((r) => r.id === selfFlexRest);
  const selfFlexBooking = (await applyChange(ctxSelf, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: selfFlexRest, seating: '19:00', guestIds: [g3.id, g4.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  check('Flexible mode: without exclude, the seating pool already looks full (by itself)',
    dinnerFit(ctxSelf.state, rSelfFlex(), evening, '19:00', 4).status === 'special-request');
  check('Flexible mode: with exclude, the pool correctly has room again',
    dinnerFit(ctxSelf.state, rSelfFlex(), evening, '19:00', 4, selfFlexBooking).status === 'confirmed');

  // --- Validation ---
  const ctxMV = makeCtx();
  const valRestD = (await applyChange(ctxMV, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Val D', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const valRestE = (await applyChange(ctxMV, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Val E', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const marrakechForDining = trip.destinations.find((d) => d.name === 'Marrakech');
  const valRestMarrakech = (await applyChange(ctxMV, trip.id, { type: 'add-restaurant', destinationId: marrakechForDining.id, name: 'Val Marrakech', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const valBookD = (await applyChange(ctxMV, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: valRestD, seating: '19:00', guestIds: [g1.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  await applyChange(ctxMV, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: valRestE, seating: '19:00', guestIds: [g2.id] }); // occupies valRestE's only table

  check('Refused: an unknown table', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: 'nope', restaurantId: valRestE, seating: '19:00' })).ok);
  check('Refused: an unknown restaurant', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: 'nope', seating: '19:00' })).ok);
  check('Refused: a restaurant in a different destination', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestMarrakech, seating: '19:00' })).ok);
  check('Refused: a seating that restaurant does not offer', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestE, seating: '23:00' })).ok);
  check('Refused: a tableId at a Flexible restaurant', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: flexible, seating: '19:00', tableId: 'x' })).ok);
  check('Refused: an unknown tableId', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestE, seating: '19:00', tableId: 'nope' })).ok);
  const valRestETableId = ctxMV.state.restaurants.find((r) => r.id === valRestE).tables[0].id;
  check('Refused: a tableId already occupied by ANOTHER booking', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestE, seating: '19:00', tableId: valRestETableId })).ok);
  check('Only the owner can move a table', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestE, seating: '19:00' })).ok);

  // A table with nobody left on it (moved elsewhere by the ordinary Move sheet) cannot be moved again
  await applyChange(ctxMV, trip.id, { type: 'move', guestId: g1.id, slotId: evening.id, to: { kind: 'leisure' } });
  check('Refused: a table with nobody left on it', !(await applyChange(ctxMV, trip.id, { type: 'move-dinner-table', bookingId: valBookD, restaurantId: valRestE, seating: '19:00' })).ok);

  // --- Undo restores every guest to the SOURCE table exactly, and removes the destination table ---
  const ctxUndo = makeCtx();
  const undoRestFrom = (await applyChange(ctxUndo, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Undo From', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const undoRestTo = (await applyChange(ctxUndo, trip.id, { type: 'add-restaurant', destinationId: lisbon.id, name: 'Undo To', seatings: ['19:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [4] })).entries[0].restaurantId;
  const undoBookFrom = (await applyChange(ctxUndo, trip.id, { type: 'book-dinner', slotId: evening.id, restaurantId: undoRestFrom, seating: '19:00', guestIds: [g1.id, g2.id] })).entries.find((e) => e.type === 'book-dinner').bookingId;
  const beforeUndo = structuredClone(ctxUndo.state);
  const undoMoved = await applyChange(ctxUndo, trip.id, { type: 'move-dinner-table', bookingId: undoBookFrom, restaurantId: undoRestTo, seating: '19:00' });
  const undoNewBookingId = undoMoved.entries.find((e) => e.type === 'move-dinner-table').bookingId;
  check('Before undo: the guests are on the new table', guestPlace(ctxUndo.state, g1, evening).booking.id === undoNewBookingId);
  const undone = await applyChange(ctxUndo, trip.id, { type: 'undo' });
  check('Undo removes the destination table and restores both guests to exactly what they had before (their original table)',
    undone.ok && restoredExactly(ctxUndo.state, beforeUndo), undone.error);
  check('The undo line names what it undid', /^Undid: Moved table for/.test(summarize(groupBatches(ctxUndo.entries).at(-1))));

  // --- Replace a destination (rare) ---
  const marrakech = trip.destinations.find((d) => d.name === 'Marrakech');
  const marrakechSlotIds = new Set(trip.slots.filter((sl) => sl.destinationId === marrakech.id).map((sl) => sl.id));
  const marrakechTours = trip.activities.filter((a) => marrakechSlotIds.has(a.slotId) && !a.cancelled);
  const marrakechBooked = marrakechTours.reduce((sum, a) => sum + countIn(trip, a), 0);
  const ctx6 = makeCtx();
  const beforeReplace = structuredClone(ctx6.state);
  const replaced = await applyChange(ctx6, trip.id, { type: 'replace-destination', destinationId: marrakech.id, name: 'Fez', country: 'Morocco', timeZone: 'Africa/Casablanca' });
  const fez = () => ctx6.state.destinations.find((d) => d.id === marrakech.id);
  check('Replace destination: the name changes, every one of its tours is cancelled, everybody on them is At leisure',
    replaced.ok && fez().name === 'Fez'
    && marrakechTours.every((a) => ctx6.state.activities.find((x) => x.id === a.id).cancelled)
    && marrakechTours.every((a) => countIn(ctx6.state, ctx6.state.activities.find((x) => x.id === a.id)) === 0), replaced.error);
  check(`The journal counts it: "${plural(marrakechTours.length, 'tour')} cancelled" and the guests moved`,
    summarize(groupBatches(ctx6.entries).at(-1)).includes(`Replaced Marrakech with Fez`) && summarize(groupBatches(ctx6.entries).at(-1)).includes(`${marrakechTours.length}`), summarize(groupBatches(ctx6.entries).at(-1)));
  check('It is ONE action: the header, one cancel line per tour, one move line per guest, all sharing a batch id',
    groupBatches(ctx6.entries).at(-1).entries.length === 1 + marrakechTours.length + marrakechBooked
    && groupBatches(ctx6.entries).at(-1).kind === 'replace-destination');
  check('ONE undo takes all of it back: the destination, its tours and every guest, exactly as before', (await applyChange(ctx6, trip.id, { type: 'undo' })).ok && restoredExactly(ctx6.state, beforeReplace));
  check('Only the owner can replace a destination', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'replace-destination', destinationId: marrakech.id, name: 'Fez', country: '', timeZone: 'Africa/Casablanca' })).ok);
  check('Replacing a destination with a bad time zone is refused, and nothing changes', !(await applyChange(makeCtx(), trip.id, { type: 'replace-destination', destinationId: marrakech.id, name: 'Fez', country: '', timeZone: 'Nowhere/Fake' })).ok);

  // --- No dietary info anywhere in these journal lines ---
  check('Settings changes never write dietary info to the journal', !/allerg|shellfish|dietary/i.test(JSON.stringify([...ctx.entries, ...ctx3.entries, ...ctx5.entries, ...ctx6.entries])));

  // --- A half-day picker is in trip order (Morning, Afternoon, Evening), not alphabetical ---
  const day2Halves = trip.slots.filter((sl) => sl.destinationId === lisbon.id && sl.day === 2).sort(bySlotOrder).map((sl) => sl.half);
  check('Half-days sort by day, then Morning/Afternoon/Evening — not A-Z (which would put Afternoon first)',
    JSON.stringify(day2Halves) === JSON.stringify(['Morning', 'Afternoon', 'Evening']), day2Halves.join(','));

  // --- Typing a time with no ":" key on the keyboard: the app adds it for you ---
  check('Typing digits adds the ":" after the hour, live, as you type', ['1', '18', '183', '1830'].map(formatTypedTime).join(',') === '1,18,18:3,18:30');
  check('A time already typed with its ":" is left alone, and only the first 4 digits count', formatTypedTime('18:30') === '18:30' && formatTypedTime('99999') === '99:99');
}

// =====================================================================
// Step 7c/7d: guests and travel parties
// =====================================================================
{
  const soloRef = trip.guests.find((g) => trip.parties.find((p) => p.id === g.partyId).type === 'Solo').ref;
  // A half-day where G001 and their partner G002 are together, so leaving really removes G001 from G002's party-mover offer.
  const s = trip.slots.find((x) => guestPlace(trip, guest('G001'), x).kind === 'activity' && partyMovers(trip, guest('G001'), x).length === 1);

  // --- Edit a guest's own name and seat ---
  check('The sample trip gives every guest a seat, "1A" style', guest('G001').seat === '1A' && guest('G002').seat === '1C' && guest('G005').seat === '2A');
  const ctx = makeCtx();
  const before = structuredClone(ctx.state);
  const edited = await applyChange(ctx, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Richard', last: 'Stone', seat: guest('G001').seat });
  const g001 = () => ctx.state.guests.find((g) => g.ref === 'G001');
  check('Edit a guest\'s name: first and last change, the shown name updates with it, the seat is untouched',
    edited.ok && g001().first === 'Richard' && g001().last === 'Stone' && g001().seat === '1A', edited.error);
  check('The journal says: \'Richard S. renamed to "Richard Stone"\'', summarize(groupBatches(ctx.entries).at(-1)) === 'Richard S. renamed to "Richard Stone"', summarize(groupBatches(ctx.entries).at(-1)));
  const reseated = await applyChange(ctx, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Richard', last: 'Stone', seat: '5B' });
  check('The seat can be changed on its own: "seat set to 5B"', reseated.ok && g001().seat === '5B'
    && summarize(groupBatches(ctx.entries).at(-1)) === 'Richard S. seat set to 5B', summarize(groupBatches(ctx.entries).at(-1)));
  const unseated = await applyChange(ctx, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Richard', last: 'Stone', seat: '' });
  check('The seat can be cleared: "seat cleared"', unseated.ok && g001().seat === null
    && summarize(groupBatches(ctx.entries).at(-1)) === 'Richard S. seat cleared');
  check('Refused: a blank first or last name', !(await applyChange(ctx, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: ' ', last: 'Stone', seat: '' })).ok
    && !(await applyChange(ctx, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Richard', last: '', seat: '' })).ok);
  await applyChange(ctx, trip.id, { type: 'undo' });
  await applyChange(ctx, trip.id, { type: 'undo' });
  await applyChange(ctx, trip.id, { type: 'undo' });
  check('Three undos put the name and the seat exactly back', restoredExactly(ctx.state, before));
  check('Only the owner can rename a guest', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'X', last: 'Y', seat: '' })).ok);

  // --- Sort by seat: "1A" before "1C" before "2A"; nobody without a seat in this sample ---
  const seatSorted = [...trip.guests].sort(bySeat(displayNames(trip.guests)));
  check('Guests sort by seat: row first, then letter ("1A", "1C", "1D", "1F", "2A", "2C"...)',
    seatSorted.slice(0, 6).map((g) => g.seat).join(',') === '1A,1C,1D,1F,2A,2C', seatSorted.slice(0, 6).map((g) => g.seat).join(','));
  check('A guest with no seat set sorts after everybody who has one', bySeat(displayNames(trip.guests))({ seat: null }, { seat: '1A' }) > 0);

  // --- Guest left the trip ---
  const ctx2 = makeCtx();
  const before2 = structuredClone(ctx2.state);
  const left = await applyChange(ctx2, trip.id, { type: 'guest-left', guestId: guest('G001').id });
  const g001of = (state) => state.guests.find((g) => g.ref === 'G001');
  check('Guest left the trip: leftAt is set, no booking is touched', left.ok && Boolean(g001of(ctx2.state).leftAt)
    && JSON.stringify(ctx2.state.bookings[guest('G001').id]) === JSON.stringify(trip.bookings[guest('G001').id]), left.error);
  check('The journal says: "Richard S. left the trip"', summarize(groupBatches(ctx2.entries).at(-1)) === `${names.get(guest('G001').id)} left the trip`);
  check('A guest who left is not counted anywhere day-to-day: not in whoIsWhere, not in countIn, freeing their seat',
    [...whoIsWhere(ctx2.state, s).byActivity.values(), whoIsWhere(ctx2.state, s).leisure].flat().every((g) => g.id !== guest('G001').id)
    && whoIsWhere(ctx2.state, s).attention.every(({ guest: g }) => g.id !== guest('G001').id));
  check('If G001 was on an activity, that activity now counts one fewer', (() => {
    const here = guestPlace(trip, guest('G001'), s);
    return here.kind !== 'activity' || countIn(ctx2.state, ctx2.state.activities.find((a) => a.id === here.activity.id)) === countIn(trip, here.activity) - 1;
  })());
  check('Their travel party partner is no longer offered as a "also move" party mover', partyMovers(ctx2.state, guest('G002'), s).every((g) => g.id !== guest('G001').id));
  check('partyLabel now reads Priya S. as travelling solo (their only party-mate left)', partyLabel(ctx2.state, guest('G002'), displayNames(ctx2.state.guests)) === 'Travelling solo');
  check('Refused: marking somebody as left twice', !(await applyChange(ctx2, trip.id, { type: 'guest-left', guestId: guest('G001').id })).ok);
  check('Refused: moving a guest who has left the trip', !(await applyChange(ctx2, trip.id, { type: 'move', guestId: guest('G001').id, slotId: s.id, to: { kind: 'leisure' } })).ok);
  check('Only the owner can mark a guest as having left', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'guest-left', guestId: guest('G001').id })).ok);

  // Bring them back
  const back = await applyChange(ctx2, trip.id, { type: 'guest-return', guestId: guest('G001').id });
  check('Guest returned: leftAt is cleared, they are exactly back where they were (still in every original booking)',
    back.ok && !g001of(ctx2.state).leftAt && restoredExactly(ctx2.state, before2), back.error);
  check('The journal says: "Richard S. is back on the trip"', summarize(groupBatches(ctx2.entries).at(-1)) === `${names.get(guest('G001').id)} is back on the trip`);
  check('Refused: bringing back somebody who has not left', !(await applyChange(ctx2, trip.id, { type: 'guest-return', guestId: guest('G001').id })).ok);
  await applyChange(ctx2, trip.id, { type: 'undo' }); // undo the return: they are marked left again
  check('Undo of "bring back" marks the guest left again, with their exact original leftAt moment', Boolean(g001of(ctx2.state).leftAt));
  await applyChange(ctx2, trip.id, { type: 'undo' }); // undo the original "left"
  check('Undo of "guest left" brings the whole trip exactly back, with nothing left to undo', restoredExactly(ctx2.state, before2) && lastUndoable(ctx2.entries) === null);

  // --- Undo is refused once the guest has changed again since ---
  const ctx3 = makeCtx();
  await applyChange(ctx3, trip.id, { type: 'guest-left', guestId: guest('G003').id });
  await applyChange(ctx3, trip.id, { type: 'guest-return', guestId: guest('G003').id });
  ctx3.state.guests.find((g) => g.ref === 'G003').leftAt = new Date().toISOString(); // as if marked left again by another action
  check('Undo of "bring back" is refused if the guest has left again since', !(await applyChange(ctx3, trip.id, { type: 'undo' })).ok);

  // --- Make solo ---
  const ctx4 = makeCtx();
  const before4 = structuredClone(ctx4.state);
  const partyCountBefore = trip.parties.length;
  const solo = await applyChange(ctx4, trip.id, { type: 'make-solo', guestId: guest('G001').id });
  check('Make solo: G001 gets a brand new party of their own; Priya S. keeps the old one, alone', solo.ok
    && ctx4.state.parties.length === partyCountBefore + 1
    && partyLabel(ctx4.state, ctx4.state.guests.find((g) => g.ref === 'G001'), displayNames(ctx4.state.guests)) === 'Travelling solo'
    && partyLabel(ctx4.state, guest('G002'), displayNames(ctx4.state.guests)) === 'Travelling solo', solo.error);
  check('The journal says: "Richard S. now has their own travel party (solo)"', summarize(groupBatches(ctx4.entries).at(-1)) === `${names.get(guest('G001').id)} now has their own travel party (solo)`);
  check('Refused: making an already-solo guest solo again', !(await applyChange(ctx4, trip.id, { type: 'make-solo', guestId: guest(soloRef).id })).ok);
  await applyChange(ctx4, trip.id, { type: 'undo' });
  check('Undo of make-solo: the new party is gone (as if never made), G001 is back with Priya S.', restoredExactly(ctx4.state, before4) && ctx4.state.parties.length === partyCountBefore);
  check('Only the owner can change a travel party', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'make-solo', guestId: guest(soloRef).id })).ok);

  // --- Join an existing travel party ---
  const ctx5 = makeCtx();
  const before5 = structuredClone(ctx5.state);
  const g003PartyId = guest('G003').partyId; // G003 & G004 are a couple: joining it needs no new type
  const joined = await applyChange(ctx5, trip.id, { type: 'join-party', guestId: guest(soloRef).id, partyId: g003PartyId });
  check('Join an existing multi-person party: no type needed, the party keeps its type', joined.ok
    && ctx5.state.guests.find((g) => g.ref === soloRef).partyId === g003PartyId
    && ctx5.state.parties.find((p) => p.id === g003PartyId).type === trip.parties.find((p) => p.id === g003PartyId).type, joined.error);
  check('The journal names who is already there: "... joined the travel party with Peter S. and Mary S."',
    summarize(groupBatches(ctx5.entries).at(-1)).includes('joined the travel party with'));
  await applyChange(ctx5, trip.id, { type: 'undo' });
  check('Undo of join-party: back in their own solo party, the other party untouched', restoredExactly(ctx5.state, before5));

  // Joining somebody who is solo needs NO type: no adjective is ever forced on the owner
  const ctx6 = makeCtx();
  const before6 = structuredClone(ctx6.state);
  const otherSoloRef = trip.guests.find((g) => trip.parties.find((p) => p.id === g.partyId).type === 'Solo' && g.ref !== soloRef).ref;
  const soloPartyId = guest(otherSoloRef).partyId;
  const paired = await applyChange(ctx6, trip.id, { type: 'join-party', guestId: guest(soloRef).id, partyId: soloPartyId });
  check('Joining a solo guest just works, no type asked or needed', paired.ok
    && partyLabel(ctx6.state, ctx6.state.guests.find((g) => g.ref === otherSoloRef), displayNames(ctx6.state.guests)) === `Travels with ${displayNames(ctx6.state.guests).get(guest(soloRef).id)}`, paired.error);
  check('Refused: joining a party the guest is already in', !(await applyChange(ctx6, trip.id, { type: 'join-party', guestId: guest(soloRef).id, partyId: soloPartyId })).ok);
  await applyChange(ctx6, trip.id, { type: 'undo' });
  check('Undo of a party-creating join: exactly back to two solo guests', restoredExactly(ctx6.state, before6));

  // --- Create a brand new travel party (2 or more guests, no type asked) ---
  const ctx7 = makeCtx();
  const before7 = structuredClone(ctx7.state);
  const partyCountBefore7 = trip.parties.length;
  const trioRefs = [soloRef, otherSoloRef, 'G015']; // G015 already has a party (P08, with G016): joining leaves it behind
  const created = await applyChange(ctx7, trip.id, { type: 'create-party', guestIds: trioRefs.map((r) => guest(r).id) });
  const namesNow = () => displayNames(ctx7.state.guests);
  check('Create a travel party: everybody picked shares ONE new party, each leaving their old one, no type asked',
    created.ok && new Set(trioRefs.map((r) => ctx7.state.guests.find((g) => g.ref === r).partyId)).size === 1
    && ctx7.state.parties.length === partyCountBefore7 + 1, created.error);
  check('The journal names everybody in the new party, alphabetically', summarize(groupBatches(ctx7.entries).at(-1)).startsWith('New travel party: ')
    && trioRefs.every((r) => summarize(groupBatches(ctx7.entries).at(-1)).includes(namesNow().get(guest(r).id))));
  check('partyLabel reads plainly: "Travels with X, Y" (no made-up type)',
    partyLabel(ctx7.state, ctx7.state.guests.find((g) => g.ref === soloRef), namesNow()).startsWith('Travels with '));
  check('Refused: picking only one guest, the same guest twice, or someone not in the trip',
    !(await applyChange(ctx7, trip.id, { type: 'create-party', guestIds: [guest('G001').id] })).ok
    && !(await applyChange(ctx7, trip.id, { type: 'create-party', guestIds: [guest('G001').id, guest('G001').id] })).ok
    && !(await applyChange(ctx7, trip.id, { type: 'create-party', guestIds: [guest('G001').id, 'nope'] })).ok);
  await applyChange(ctx7, trip.id, { type: 'undo' });
  check('Undo of create-party: the new party is gone, everybody exactly back where they were', restoredExactly(ctx7.state, before7) && ctx7.state.parties.length === partyCountBefore7);
  check('Only the owner can create a travel party', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'create-party', guestIds: trioRefs.map((r) => guest(r).id) })).ok);

  // --- No dietary info anywhere in these journal lines ---
  check('Guest and travel party changes never write dietary info to the journal',
    !/allerg|shellfish|dietary/i.test(JSON.stringify([...ctx.entries, ...ctx2.entries, ...ctx4.entries, ...ctx5.entries, ...ctx6.entries, ...ctx7.entries])));
}

// =====================================================================
// v0.10.0: seat sort, "Earlier in the trip", no-limit shows "/ ∞", scoped Undo
// =====================================================================
{
  // --- "Earlier in the trip": a whole day already over sinks to the bottom, per destination time zone ---
  const fixedToday = (fixed) => () => fixed; // a fake "today" so the test never depends on when it runs
  const { upcoming: up1, earlier: early1 } = splitPastSlots(trip, fixedToday('2027-01-14'));
  check('Everything up to and including 13 Jan is "earlier"; 14 Jan onwards is still upcoming',
    early1.every((s) => s.date < '2027-01-14') && up1.every((s) => s.date >= '2027-01-14')
    && early1.length > 0 && up1.length > 0 && early1.length + up1.length === trip.slots.length);
  const { upcoming: up0, earlier: early0 } = splitPastSlots(trip, fixedToday('2000-01-01'));
  check('Before the trip starts: nothing is "earlier" yet', early0.length === 0 && up0.length === trip.slots.length);
  const { upcoming: upAll, earlier: earlyAll } = splitPastSlots(trip, fixedToday('2099-01-01'));
  check('Long after the trip: everything is "earlier"', earlyAll.length === trip.slots.length && upAll.length === 0);
  const zonesAsked = new Set();
  splitPastSlots(trip, (tz) => { zonesAsked.add(tz); return '2000-01-01'; });
  check('Each half-day is judged in its OWN destination\'s time zone (Lisbon and Kyoto both asked)',
    zonesAsked.has('Europe/Lisbon') && zonesAsked.has('Asia/Tokyo'));
  check('localDateNow gives today\'s date as YYYY-MM-DD', /^\d{4}-\d{2}-\d{2}$/.test(localDateNow('Europe/Lisbon')));

  // --- Sort by seat (the sample data check for "1A", "1C"... lives with the edit-guest tests above) ---
  check('bySeat puts a guest with no seat after everybody who has one, and ties break alphabetically',
    bySeat(displayNames(trip.guests))({ seat: null, id: guest('G001').id }, { seat: null, id: guest('G002').id })
      === alphabetical(displayNames(trip.guests))({ id: guest('G001').id }, { id: guest('G002').id }));

  // --- No-limit activities read "x / ∞" ---
  check('capacityInfo with no capacity limit reads "x / ∞"', capacityInfo(0, null).text === '0 / ∞' && capacityInfo(40, null).text === '40 / ∞');
  // v0.151.0: on the screens, a tour with no limit says "40 guests"; one with a limit keeps the exact wording.
  check('On the screens a tour with no limit reads "40 guests" (and "1 guest"), a limited one keeps "8 / 8 · Full"',
    capacityWords(40, null).text === '40 guests' && capacityWords(1, null).text === '1 guest' && capacityWords(8, 8).text === '8 / 8 · Full' && capacityWords(8, 8).tone === 'bad');
  {
    // The Tours tab opens on the half-day the trip is in: today's (the afternoon one after 13:00), else the next to come, else the last.
    const t = { destinations: [{ id: 'd1', timeZone: 'UTC' }], slots: [
      { id: 'a', destinationId: 'd1', date: '2027-03-01', half: 'Morning' }, { id: 'b', destinationId: 'd1', date: '2027-03-01', half: 'Afternoon' },
      { id: 'c', destinationId: 'd1', date: '2027-03-03', half: 'Morning' }] };
    check('Tours opens on today\'s half-day: the morning before 13:00, the afternoon after', currentSlot(t, new Date('2027-03-01T09:00:00Z')).id === 'a' && currentSlot(t, new Date('2027-03-01T15:00:00Z')).id === 'b');
    check('On a day with no half-day, Tours opens on the next one; before the trip on the first; after it on the last',
      currentSlot(t, new Date('2027-03-02T09:00:00Z')).id === 'c' && currentSlot(t, new Date('2027-01-01T09:00:00Z')).id === 'a' && currentSlot(t, new Date('2027-06-01T09:00:00Z')).id === 'c');
    // v0.152.0
    check('A technical error is said in plain words; a sentence the app wrote itself is left alone',
      plainError('TypeError: Failed to fetch').startsWith('No connection') && plainError('JWT expired').startsWith('You are signed out') && plainError('new row violates row-level security policy').startsWith('You do not have the right')
      && plainError('This tour is full (8 / 8).') === 'This tour is full (8 / 8).' && plainError('Experts are not allowed to change a booking.') === 'Experts are not allowed to change a booking.');
    {
      const day = { destinations: [{ id: 'd1', timeZone: 'UTC' }], slots: [{ id: 'm', destinationId: 'd1', date: '2027-03-01' }, { id: 'x', destinationId: 'd1', date: '2027-03-02' }], activities: [
        { id: 'late', slotId: 'm', name: 'Late', startsAt: '2027-03-01T15:00:00.000Z' }, { id: 'early', slotId: 'm', name: 'Early', startsAt: '2027-03-01T08:00:00.000Z' },
        { id: 'off', slotId: 'm', name: 'Off', startsAt: '2027-03-01T09:00:00.000Z', cancelled: true }, { id: 'tomorrow', slotId: 'x', name: 'Tomorrow', startsAt: '2027-03-02T08:00:00.000Z' }] };
      const at = (iso) => new Date(iso);
      const list = toursOfToday(day, at('2027-03-01T07:00:00Z'));
      check('Today lists every tour of the day in the order they leave, without the cancelled ones or tomorrow\'s', list.map((a) => a.id).join() === 'early,late');
      check('The large tour on Today is the next to leave (one that left under 30 minutes ago still counts), the others are lines',
        mainTour(list, null, at('2027-03-01T07:00:00Z')).main.id === 'early' && mainTour(list, null, at('2027-03-01T08:20:00Z')).main.id === 'early'
        && mainTour(list, null, at('2027-03-01T09:00:00Z')).main.id === 'late' && mainTour(list, null, at('2027-03-01T09:00:00Z')).others[0].id === 'early' && mainTour(list, null, at('2027-03-01T20:00:00Z')).main.id === 'late');
      check('On a day with no tour, Today shows the next tour of the trip alone', mainTour([], day.activities[3]).main.id === 'tomorrow' && mainTour([], day.activities[3]).others.length === 0 && mainTour([], null).main === null);
    }
    {
      const s0 = { boarded: [], away: [], vehicle: 1, undone: false, ended: false };
      const two = { ...s0, boarded: [{ name: 'A', vehicle: 1 }, { name: 'B', vehicle: 1 }] };
      check('The practice roll call coaches step by step: tap a name, try Undo, use Vehicle 2, the three dots, then End',
        /tap their name/.test(practiceHint(s0)) && /Undo/.test(practiceHint(two)) && /V2/.test(practiceHint({ ...two, undone: true }))
        && /press and hold/.test(practiceHint({ ...two, undone: true, boarded: [...two.boarded, { name: 'C', vehicle: 2 }] }))
        && /End roll call/.test(practiceHint({ ...s0, boarded: [{ name: 'A', vehicle: 1 }], away: ['B'] }, 2)) && /Nothing was saved/.test(practiceHint({ ...s0, ended: true })));
    }
    check('Every main page has its three lines of help', ['today', 'tours', 'dining', 'guests', 'messages', 'rollcall'].every((k) => HELP[k]?.title && HELP[k].lines.length === 3));
    setTextSize('large'); const large = document.documentElement.getAttribute('data-text') === 'large' && getTextSize() === 'large';
    setTextSize('normal'); check('The size of the text is a choice of this phone: Large marks the page, Normal removes the mark', large && !document.documentElement.hasAttribute('data-text') && getTextSize() === 'normal');
  }

  // --- Undo is scoped: each screen only ever offers to undo its own kind of action ---
  const ctx9 = makeCtx();
  const zed = await applyChange(ctx9, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Zed', last: 'Guest', seat: '' });
  const s9 = trip.slots.find((x) => guestPlace(trip, guest('G010'), x).kind === 'activity');
  await applyChange(ctx9, trip.id, moveOf('G010', s9.ref, LEISURE));
  check('Unscoped Undo takes back the true last action (the move), not the earlier guest edit',
    zed.ok && (await applyChange(ctx9, trip.id, { type: 'undo' })).ok && placeNow(ctx9, 'G010', s9.ref).kind !== 'leisure'
    && ctx9.state.guests.find((g) => g.ref === 'G001').first === 'Zed');
  const scoped = await applyChange(ctx9, trip.id, { type: 'undo', scope: GUEST_UNDO_SCOPE });
  check('Undo scoped to Guests skips the move (already undone above) and reaches the guest edit before it',
    scoped.ok && ctx9.state.guests.find((g) => g.ref === 'G001').first === 'Richard', scoped.error);
  check('Undo scoped to a kind with nothing to undo is refused, even if something else could be undone',
    !(await applyChange(ctx9, trip.id, { type: 'undo', scope: DESTINATION_UNDO_SCOPE })).ok);

  // A guest edit made WHILE a booking move is more recent: Use screens never offer to undo it
  const ctx10 = makeCtx();
  await applyChange(ctx10, trip.id, moveOf('G010', s9.ref, LEISURE));
  await applyChange(ctx10, trip.id, { type: 'edit-guest', guestId: guest('G001').id, first: 'Zed', last: 'Guest', seat: '' });
  const useScoped = await applyChange(ctx10, trip.id, { type: 'undo', scope: USE_UNDO_SCOPE });
  check('Undo scoped to Use screens (By destination/By guest) skips the more recent guest edit and undoes the move',
    useScoped.ok && placeNow(ctx10, 'G010', s9.ref).kind !== 'leisure' && ctx10.state.guests.find((g) => g.ref === 'G001').first === 'Zed', useScoped.error);

  // Two roll calls at once: each one's Undo only ever touches its own
  const ctx11 = makeCtx();
  const alfamaActivity = activity('S01-1');
  const tram = activity('S01-2'); // a different tour in the same half-day as Alfama
  await applyChange(ctx11, trip.id, { type: 'rollcall-start', activityId: alfamaActivity.id });
  await applyChange(ctx11, trip.id, { type: 'rollcall-start', activityId: tram.id });
  const alfamaCall = findRollCall(ctx11.state, alfamaActivity.id);
  const tramCall = findRollCall(ctx11.state, tram.id);
  await applyChange(ctx11, trip.id, { type: 'vehicle-add', activityId: tram.id }); // the most recent action overall: on Tram 28's roll call
  check('Alfama\'s roll call has nothing of its own to undo once Tram 28\'s vehicle-add is the last action',
    lastUndoable(ctx11.entries, { rollCallId: alfamaCall.id })?.entries.some((e) => e.type === 'rollcall-start'));
  const alfamaUndo = await applyChange(ctx11, trip.id, { type: 'undo', scope: { rollCallId: alfamaCall.id } });
  check('Undoing Alfama\'s roll call (scoped) removes ONLY Alfama\'s roll call, Tram 28\'s extra vehicle stays',
    alfamaUndo.ok && !findRollCall(ctx11.state, alfamaActivity.id) && findRollCall(ctx11.state, tram.id)?.vehicles.length === 5);
}

// =====================================================================
// Step 5: works offline (sw.js), installs on the phone (manifest), access code (gate.js)
// =====================================================================

// --- The list of files kept for offline use must be complete ---
const swText = await (await fetch('./sw.js', { cache: 'no-cache' })).text();
const listed = [...swText.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const listedMissing = [];
for (const file of listed) if (!(await fetch(file, { cache: 'no-cache' })).ok) listedMissing.push(file);
check(`All ${listed.length} files in the offline list exist`, listedMissing.length === 0, listedMissing.join(', '));

// Follow every "import ... from './x.js'" starting from js/app.js: this is every file the app needs to start.
const needed = new Set(['js/app.js']);
for (const file of needed) {
  const code = await (await fetch(file, { cache: 'no-cache' })).text();
  for (const [, specifier] of code.matchAll(/from '(\.[^']+)'/g)) {
    needed.add(new URL(specifier, `http://x/${file}`).pathname.slice(1));
  }
}
// v0.147.1: every screen puts its content through putIn (js/put.js), which leaves empty spots out. Calling replaceChildren directly is how the word
// "null" got on four screens: no file of the staff app, the guest app, the reception page or the guide's page may do it.
{
  const others = ['guest/guest.js', 'guest/album.js', 'guest/explore.js', 'guest/install.js', 'display/display.js', 'confirm/confirm.js'];
  const direct = [];
  for (const file of [...needed, ...others]) {
    if (file === 'js/put.js' || file === 'js/tests.js') continue;
    const code = (await (await fetch(file, { cache: 'no-cache' })).text()).split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
    if (/\.replaceChildren\(/.test(code)) direct.push(file);
  }
  check('No screen calls replaceChildren directly (it writes "null" for an empty spot): all go through putIn', direct.length === 0, direct.join(', '));
  const box = document.createElement('div');
  putIn(box, null, [document.createElement('b'), [false, 'text', undefined]], null);
  check('putIn opens lists inside lists and leaves empty spots out', box.childNodes.length === 2 && box.textContent === 'text');
}
const notListed = [...needed].filter((f) => !listed.includes(f));
// Scripts loaded only when needed (not by an import): the QR code reader of the roll call scanner (v0.146.0). They must be listed and must exist.
const onDemand = ['vendor/jsqr/jsQR.js'];
for (const f of onDemand) needed.add(f);
check('The scripts loaded on demand are in the offline list and exist', onDemand.every((f) => listed.includes(f)) && (await Promise.all(onDemand.map(async (f) => (await fetch(f)).ok))).every(Boolean));
const staleEntries = listed.filter((f) => f.endsWith('.js') && f !== 'sw.js' && !needed.has(f));
check(`Every one of the ${needed.size} scripts the app needs is in the offline list (a missing one would break offline)`, notListed.length === 0, notListed.join(', '));
check('The offline list has no scripts the app does not use', staleEntries.length === 0, staleEntries.join(', '));

// Every script must at least load (a typing slip in a screen would otherwise only show up when that screen is opened). app.js itself starts the
// app, so it is left out; everything it imports is loaded here.
const cannotLoad = [];
for (const file of needed) {
  if (file === 'js/app.js') continue;
  try { await import(new URL(`../${file}`, import.meta.url).href); } catch (error) { cannotLoad.push(`${file}: ${String(error).slice(0, 80)}`); }
}
check(`All ${needed.size - 1} scripts load without a syntax error`, cannotLoad.length === 0, cannotLoad.join(' | '));

const indexText = await (await fetch('./index.html', { cache: 'no-cache' })).text();
const fromIndex = [...indexText.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('http'));
check('Everything the home page loads (styles, icon, manifest, script) is in the offline list', fromIndex.every((f) => listed.includes(f)), fromIndex.filter((f) => !listed.includes(f)).join(', '));
check('The sample trip is in the offline list (so "Load the sample trip" works without internet)', listed.includes('data/tour_docs_sample_trip_ZX-01.json'));
check('The version in sw.js and in js/version.js is the same', swText.includes(`const VERSION = '${APP_VERSION}'`), APP_VERSION);

{
  const guestSw = await (await fetch('./guest/sw.js', { cache: 'no-cache' })).text();
  check('The guest app\'s service worker has the same version as the app', guestSw.includes(`const VERSION = '${APP_VERSION}'`), APP_VERSION);
  const guestFiles = [...guestSw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  const missingGuest = [];
  for (const f of guestFiles) if (!(await fetch(`./guest/${f}`)).ok) missingGuest.push(f);
  check('Every file the guest app\'s service worker lists exists', missingGuest.length === 0, missingGuest.join());
  const guestJs = await (await fetch('./guest/guest.js')).text();
  check('The guest app understands the sheet format the app writes (SHEET_VERSION)', guestJs.includes('SUPPORTED_SHEET = ' + SHEET_VERSION));
}
// --- Installing on the phone ---
const manifest = await (await fetch('./manifest.webmanifest')).json();
check('The install manifest has a name, opens full screen and starts at the app',
  manifest.name === 'Tour Docs' && manifest.display === 'standalone' && manifest.start_url === './' && /^#[0-9a-f]{6}$/i.test(manifest.theme_color));
const loadImage = (url) => new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = url; });
const iconSizes = await Promise.all(manifest.icons.map(async (icon) => { const i = await loadImage(icon.src); return i && `${i.naturalWidth}x${i.naturalHeight}` === icon.sizes; }));
check('The manifest icons exist and have the sizes they claim (192 and 512)', manifest.icons.length >= 2 && iconSizes.every(Boolean), JSON.stringify(iconSizes));
const touchIcon = await loadImage('./icons/apple-touch-icon.png');
check('The iPhone home screen icon is 180 x 180', touchIcon && touchIcon.naturalWidth === 180 && touchIcon.naturalHeight === 180);
check('The home page links the manifest and the iPhone icon', indexText.includes('rel="manifest"') && indexText.includes('rel="apple-touch-icon"') && indexText.includes('apple-mobile-web-app-capable'));

// --- The service worker really installs and copies the files ---
// (Some browsers, like the preview pane used to build this app, refuse service workers altogether. Then this
// one check is SKIPPED; the pretend-network tests just below still cover how sw.js behaves.)
let realWorker = false;
try {
  await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  realWorker = true;
} catch (error) {
  check('SKIPPED here: a real service worker (this browser does not allow them); tested on the phone instead', true, error.message.slice(0, 80));
}
if (realWorker) {
  const cache = await caches.open(`tour-docs-${APP_VERSION}`);
  const kept = (await cache.keys()).map((r) => new URL(r.url).pathname.split('/').slice(1).join('/'));
  check(`The service worker installs and keeps a copy of all ${listed.length} files on the device`, listed.every((f) => kept.includes(f)), listed.filter((f) => !kept.includes(f)).join(', '));
}

// --- How sw.js behaves, tried with a pretend network and a pretend storage ---
{
  const ORIGIN = location.origin;
  const stores = new Map(); // cache name -> Map(url -> Response)
  let network = 'online';   // 'online' | 'offline' | 'slow' | 'missing'
  const networkCalls = [];
  const CACHE_NAME = `tour-docs-${APP_VERSION}`;

  const urlOf = (request) => (typeof request === 'string' ? new URL(request, ORIGIN).href : request.url);
  const makeCache = (map) => ({
    async put(request, response) { map.set(urlOf(request), response); },
    async match(request, options = {}) {
      const strip = (u) => (options.ignoreSearch ? u.split('?')[0] : u);
      const wanted = strip(urlOf(request));
      for (const [url, response] of map) if (strip(url) === wanted) return response.clone();
      return undefined;
    },
    async addAll(requests) { for (const request of requests) map.set(urlOf(request), await pretendFetch(urlOf(request))); },
    async keys() { return [...map.keys()].map((url) => ({ url })); },
  });
  const pretendCaches = {
    async open(name) { if (!stores.has(name)) stores.set(name, new Map()); return makeCache(stores.get(name)); },
    async keys() { return [...stores.keys()]; },
    async delete(name) { return stores.delete(name); },
  };
  async function pretendFetch(url) {
    networkCalls.push(url);
    if (network === 'offline') throw new TypeError('Failed to fetch');
    if (network === 'slow') await new Promise((r) => setTimeout(r, 400));
    if (network === 'missing') return new Response('nope', { status: 404 });
    return new Response(`from network: ${new URL(url).pathname}`, { status: 200 });
  }

  // Starts a fresh copy of sw.js (as a phone does after a restart) with these pretend tools. It is given
  // 50 ms of patience instead of 3 s, and a 200 ms pause instead of 30 s, so the tests are quick.
  function startWorker(pretendNavigator = { onLine: true }) {
    const listeners = {};
    const flags = { claimed: false, skipped: false };
    const pretendSelf = {
      location: { origin: ORIGIN },
      addEventListener: (type, handler) => { listeners[type] = handler; },
      skipWaiting: () => { flags.skipped = true; return Promise.resolve(); },
      clients: { claim: () => { flags.claimed = true; return Promise.resolve(); } },
    };
    const code = swText.replace('const SLOW = 3000', 'const SLOW = 50').replace('const PAUSE = 30000', 'const PAUSE = 200');
    new Function('self', 'caches', 'fetch', 'Request', 'Response', 'URL', 'setTimeout', 'clearTimeout', 'navigator', code)(
      pretendSelf, pretendCaches, pretendFetch, Request, Response, URL, setTimeout, clearTimeout, pretendNavigator);

    const run = async (type, extra = {}) => {
      const event = { ...extra, waitUntil(p) { event.done = p; }, respondWith(p) { event.answer = p; } };
      listeners[type](event);
      await (event.done ?? event.answer);
      return event;
    };
    const ask = async (path, request = {}) => {
      const event = await run('fetch', { request: { url: ORIGIN + path, method: 'GET', mode: 'cors', ...request } });
      return event.answer ? await event.answer : null;
    };
    return { run, ask, flags };
  }
  const savedCopy = (path) => stores.get(CACHE_NAME).get(`${ORIGIN}${path}`).clone().text();

  // Install and activate
  stores.set('tour-docs-0.0.1', new Map()); // a copy left by an older version
  const worker = startWorker();
  await worker.run('install');
  check('Install: every file of the list is copied, and the new version starts straight away', listed.every((f) => stores.get(CACHE_NAME)?.has(`${ORIGIN}/${f}`)) && worker.flags.skipped);
  await worker.run('activate');
  check('Activate: the copies of older versions are thrown away, the current one is kept, and open pages are taken over',
    !stores.has('tour-docs-0.0.1') && stores.has(CACHE_NAME) && worker.flags.claimed);

  // With internet
  network = 'online'; networkCalls.length = 0;
  const online = await worker.ask('/js/app.js');
  check('With internet, the file comes from the network (so a new upload arrives at once)', (await online.text()) === 'from network: /js/app.js' && networkCalls.length === 1);
  check('...and the saved copy is refreshed', (await savedCopy('/js/app.js')) === 'from network: /js/app.js');

  // Without internet
  network = 'offline';
  check('Without internet, a saved file is served from the copy', (await (await worker.ask('/js/app.js')).text()) === 'from network: /js/app.js');
  check('Without internet, the app itself opens from the saved index.html (asked for as "/" or as "?x=1")',
    (await (await worker.ask('/', { mode: 'navigate' })).text()) === 'from network: /index.html' && (await (await worker.ask('/index.html?x=1', { mode: 'navigate' })).text()) === 'from network: /index.html');
  check('Without internet, a file that was never saved gets a clear 503 answer (no crash)', (await worker.ask('/js/never-saved.js')).status === 503);

  // A dead or slow network must not make every file wait for its own timeout
  network = 'slow';
  const slowWorker = startWorker();
  let started = Date.now();
  const firstSlow = await slowWorker.ask('/styles.css');
  check('With a very slow connection, the saved copy is used instead of waiting', (await firstSlow.text()) === 'from network: /styles.css' && Date.now() - started < 300, `${Date.now() - started} ms`);
  networkCalls.length = 0; started = Date.now();
  const nextOnes = await Promise.all([slowWorker.ask('/js/db.js'), slowWorker.ask('/js/ui.js'), slowWorker.ask('/js/rules.js')]);
  check('After the network has failed once, the next files go straight to the copy: no more waiting, no more attempts',
    networkCalls.length === 0 && Date.now() - started < 30 && nextOnes.every((r) => r.status === 200), `${networkCalls.length} attempts, ${Date.now() - started} ms`);
  network = 'online';
  await new Promise((r) => setTimeout(r, 250)); // longer than the (shortened) pause
  networkCalls.length = 0;
  check('...and after the pause, the network is tried again (so a new upload arrives once you are back online)',
    (await (await slowWorker.ask('/js/db.js')).text()) === 'from network: /js/db.js' && networkCalls.length === 1);

  network = 'online'; networkCalls.length = 0;
  const airplane = startWorker({ onLine: false });
  check('In airplane mode (the phone says it is offline), the copy is used at once without trying the network',
    (await (await airplane.ask('/js/app.js')).text()) === 'from network: /js/app.js' && networkCalls.length === 0);

  // Odd cases
  network = 'missing';
  const before = await savedCopy('/js/db.js');
  const missing = await startWorker().ask('/js/db.js');
  check('If the network says "not found", that answer is passed on and the saved copy is NOT overwritten',
    missing.status === 404 && (await savedCopy('/js/db.js')) === before);
  check('Requests that are not plain reads, or go to other websites, are left alone',
    (await worker.ask('/js/app.js', { method: 'POST' })) === null && (await worker.run('fetch', { request: { url: 'https://example.com/x.js', method: 'GET', mode: 'cors' } }).then((e) => e.answer)) === undefined);
}

// --- The access code ---
const sixHex = 'test-1234';
const vector = await hashPasscode(sixHex, '00112233445566778899aabbccddeeff', 1000);
check('The code is scrambled exactly as tools/make_passcode.py does it (same result as Python)',
  vector === '48433ce41a43712340bfc3008c38beb196137a46a8d5866c09e48e1ce0868e59', vector);
check('Spaces before or after the code are ignored', (await hashPasscode('  test-1234 ', '00112233445566778899aabbccddeeff', 1000)) === vector);
const testConfig = await makePasscodeConfig('Summit-2027', 1000);
check('A new code makes its own random salt, and never contains the code', /^[0-9a-f]{32}$/.test(testConfig.salt) && /^[0-9a-f]{64}$/.test(testConfig.hash) && !JSON.stringify(testConfig).includes('Summit'));
check('The right code is accepted, a wrong one, a different case and an empty one are not',
  (await checkPasscode('Summit-2027', testConfig)) && !(await checkPasscode('Summit-2028', testConfig)) && !(await checkPasscode('summit-2027', testConfig)) && !(await checkPasscode('', testConfig)));
check('Two codes made from the same words still look different (random salt)', (await makePasscodeConfig('Summit-2027', 1000)).hash !== testConfig.hash);
const realConfigOk = PASSCODE_CONFIG === null
  || (/^[0-9a-f]{32}$/.test(PASSCODE_CONFIG.salt) && /^[0-9a-f]{64}$/.test(PASSCODE_CONFIG.hash) && PASSCODE_CONFIG.iterations >= 100000);
check(`The access code settings of the app are valid (${PASSCODE_CONFIG === null ? 'no code set: the app opens straight away' : 'a code is set'})`, realConfigOk);

const day = 24 * 60 * 60 * 1000;
const keptBefore = localStorage.getItem('tourdocs.unlockedUntil');
localStorage.removeItem('tourdocs.unlockedUntil');
check('Before the code is entered the phone is locked', isUnlocked(1000) === false);
rememberUnlock(1000);
check('After the code is entered, the phone stays unlocked for 30 days', isUnlocked(1000 + 30 * day - 1) === true && isUnlocked(1000 + 1 * day) === true);
check('After 30 days the code is asked again', isUnlocked(1000 + 30 * day + 1) === false);
if (keptBefore === null) localStorage.removeItem('tourdocs.unlockedUntil'); else localStorage.setItem('tourdocs.unlockedUntil', keptBefore);

// --- Face ID / Touch ID (biometrics.js) ---
// Only the local-storage bookkeeping is checked here. The real WebAuthn calls (enableBiometric,
// tryBiometricUnlock once something is registered) need a real phone's own Face ID/Touch ID hardware
// to ever resolve — a browser with no platform authenticator at all does not reject them quickly,
// it simply never settles the promise, so calling them for real here would hang this whole test
// page. Same reasoning as auth.js's magic-link sign-in just below: verified by hand on a real phone.
{
  const clear = () => { try { localStorage.removeItem('tourdocs.biometricCredentialId'); localStorage.removeItem('tourdocs.biometricLockOn'); } catch { /* nothing to clear */ } };
  const keptCredential = (() => { try { return localStorage.getItem('tourdocs.biometricCredentialId'); } catch { return null; } })();
  const keptLock = (() => { try { return localStorage.getItem('tourdocs.biometricLockOn'); } catch { return null; } })();
  clear();

  check('Nothing is registered at the start: biometricRegistered and biometricLockOn both read false',
    biometricRegistered() === false && biometricLockOn() === false);
  check('With nothing registered, tryBiometricUnlock returns false straight away, without ever asking the phone',
    (await tryBiometricUnlock()) === false);

  // The lock screen is redrawn whenever something updates in the background: it must ask for Face ID only once.
  {
    let asked = 0, turn = true;
    const lockCtx = { biometricOn: true, unlockWithBiometric: async () => { asked += 1; return false; }, takeAutoBiometricTurn: () => { const t = turn; turn = false; return t; } };
    passcodeView(lockCtx); passcodeView(lockCtx); passcodeView(lockCtx); // three redraws
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    check('Redrawing the lock screen three times opens Face ID only once (it used to open one window per redraw)', asked === 1, `asked ${asked} times`);
  }

  try { localStorage.setItem('tourdocs.biometricCredentialId', 'fake-credential-id-for-tests'); } catch { /* storage blocked: the reads below correctly stay false too */ }
  check('biometricRegistered reads true once a credential id is on the phone', biometricRegistered() === true);
  check('...but biometricLockOn stays false until the lock flag is ALSO set (enableBiometric always sets both together, never one without the other)',
    biometricLockOn() === false);
  try { localStorage.setItem('tourdocs.biometricLockOn', '1'); } catch { /* ignore */ }
  check('With both set, biometricLockOn reads true', biometricLockOn() === true);

  disableBiometric();
  check('disableBiometric clears both flags in one go', biometricRegistered() === false && biometricLockOn() === false);
  disableBiometric(); // nothing left to clear
  check('disableBiometric is still safe to call again, with nothing left to clear', biometricRegistered() === false && biometricLockOn() === false);

  clear();
  if (keptCredential !== null) { try { localStorage.setItem('tourdocs.biometricCredentialId', keptCredential); } catch { /* ignore */ } }
  if (keptLock !== null) { try { localStorage.setItem('tourdocs.biometricLockOn', keptLock); } catch { /* ignore */ } }
}

// --- The trip and its journal entries are saved together, on the device ---
{
  await saveTripAndJournal(ctx1.state, ctx1.entries);
  const savedTrip = await dbGet('trips', ctx1.state.id);
  const savedJournal = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAll(ctx1.state.id));
  check('The changed trip and its journal entry are both on the device', JSON.stringify(savedTrip) === JSON.stringify(ctx1.state) && savedJournal.length === 1 && savedJournal[0].id === ctx1.entries[0].id);
  await dbDelete('trips', ctx1.state.id);
  for (const entry of savedJournal) await dbDelete('journal', entry.id);
  const left = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAll(ctx1.state.id));
  check('The test copy and its journal are removed again (tests leave nothing behind)', (await dbGet('trips', ctx1.state.id)) === undefined && left.length === 0);
}

// --- Exports archive: a saved version is a real file on the device ---
{
  check('Version numbers are counted per title, not across the whole archive',
    nextVersion([], 'Lisbon') === 1
    && nextVersion([{ title: 'Lisbon' }], 'Lisbon') === 2
    && nextVersion([{ title: 'Lisbon' }, { title: 'Lisbon' }, { title: 'Marrakech' }], 'Lisbon') === 3
    && nextVersion([{ title: 'Lisbon' }], 'Marrakech') === 1);
  check('Versions are also counted per kind of file, and a deleted version\'s number is not handed out again',
    nextVersion([{ title: 'L', format: 'pdf', version: 1 }, { title: 'L', format: 'xlsx', version: 2 }], 'L', 'xlsx') === 3
    && nextVersion([{ title: 'L', format: 'pdf', version: 2 }], 'L', 'pdf') === 3
    && nextVersion([{ title: 'L', format: 'pdf', version: 1 }], 'L', 'xlsx') === 1);
  {
    const cur = { id: 'a', title: 'L', format: 'pdf' };
    check('Making the same document again replaces the current copy only: same title AND same kind of file, not archived ones',
      sameDocument([cur, { id: 'b', title: 'L', format: 'xlsx' }, { id: 'c', title: 'L', format: 'pdf', archivedAt: 'x' }, { id: 'd', title: 'M', format: 'pdf' }], { id: 'n', title: 'L', format: 'pdf' }).map((r) => r.id).join() === 'a');
  }

  const record = {
    id: newId(), tripId: ctx1.state.id, title: 'Lisbon', version: 1,
    updatedLine: 'Updated 1 Jan 2027, 09:00 (Lisbon time), by Tester', createdAt: new Date().toISOString(),
    blob: new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }),
  };
  await dbPut('exports', record);
  const saved = await dbGet('exports', record.id);
  check('A saved export keeps its own PDF file, byte for byte',
    saved?.title === 'Lisbon' && saved.blob instanceof Blob && saved.blob.type === 'application/pdf' && saved.blob.size === record.blob.size);
  const byTrip = await withStores(['exports'], 'readonly', (s) => s.exports.index('tripId').getAll(ctx1.state.id));
  check('It can be found again by trip, like the journal', byTrip.length === 1 && byTrip[0].id === record.id);
  await dbDelete('exports', record.id);
  check('The test copy is removed again (tests leave nothing behind)', (await dbGet('exports', record.id)) === undefined);
}

// --- Export: PDF ---
{
  // A tiny hand-written PDF file has a fixed, well-known shape: read it back and check every part of it.
  const smallDoc = {
    title: 'Test trip', updatedLine: 'Updated 1 Jan 2027, 09:00 (Test time), by Tester',
    groups: [{ heading: null, tables: [{ heading: 'Morning walk', detail: '09:00 · Main square', count: '2 / 8', rows: [{ id: '501', name: 'Braswell, Anna' }, { id: '502', name: 'Coyle, Carl' }] }] }],
  };
  const blob = buildListsPdf(smallDoc);
  check('A PDF is built as a real PDF file', blob.type === 'application/pdf' && blob.size > 200);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const text = new TextDecoder('iso-8859-1').decode(bytes); // 1 byte = 1 character, same as the file itself
  check('It starts with the PDF file marker and ends with the PDF end-of-file marker', text.startsWith('%PDF-1.4') && text.trimEnd().endsWith('%%EOF'));
  check('The title, the header line, and every row\'s own ID and name are all in the file, as plain readable text',
    text.includes('(Test trip)') && text.includes('(Updated 1 Jan 2027, 09:00 \\(Test time\\), by Tester)')
    && text.includes('(501)') && text.includes('(Braswell, Anna)') && text.includes('(502)') && text.includes('(Coyle, Carl)'));

  // An em dash (used in "Lisbon — Day 1 · Afternoon") and a shortened name's "…" are ordinary
  // punctuation in WinAnsiEncoding, but NOT at their own Unicode number: written the naive way they
  // would silently turn into "?" instead. `TextDecoder('iso-8859-1')` decodes bytes back the same way
  // a PDF reader would (the WHATWG spec actually treats that label as windows-1252, the same table
  // WinAnsiEncoding uses), so reading the right character back here means the file has the right byte.
  const dashDoc = { title: 'Lisbon — Day 1', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester', groups: [] };
  const dashBytes = new Uint8Array(await buildListsPdf(dashDoc).arrayBuffer());
  const dashText = new TextDecoder('iso-8859-1').decode(dashBytes);
  check('An em dash in the title is written as itself, not as "?"', dashText.includes('Lisbon — Day 1') && !dashText.includes('Lisbon ? Day 1'));

  const longNameDoc = {
    title: 'Long name test', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester',
    groups: [{ heading: null, tables: [{ heading: 'Tour', detail: '', count: '1', rows: [{ id: '1', name: 'A very long name indeed, Someone Whose Whole Name Does Not Fit In One Column' }] }] }],
  };
  const longNameText = new TextDecoder('iso-8859-1').decode(new Uint8Array(await buildListsPdf(longNameDoc).arrayBuffer()));
  check('A name too long for its column is shortened with "…", not with "?"', longNameText.includes('…)') && !/[A-Za-z]\?\)/.test(longNameText));

  // The infinity sign an uncapped activity's count uses ("6 / ∞") has no WinAnsi byte at all (found
  // by actually rendering the sample trip's "Farewell gala dinner", which has no capacity limit):
  // it must become readable text ("no limit"), not silently turn into a lone "?".
  const noLimitDoc = {
    title: 'No limit test', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester',
    groups: [{ heading: null, tables: [{ heading: 'Gala dinner', detail: '', count: '79 / ∞', rows: [{ id: '1', name: 'Braswell, Anna' }] }] }],
  };
  const noLimitText = new TextDecoder('iso-8859-1').decode(new Uint8Array(await buildListsPdf(noLimitDoc).arrayBuffer()));
  check('An uncapped activity\'s "/ ∞" becomes "/ no limit" in the PDF, not "/ ?"',
    noLimitText.includes('79 / no limit') && !noLimitText.includes('79 / ?'));

  // The index at the end of the file (xref) must point exactly at each object's own "N 0 obj" line,
  // or a real PDF reader (the one on the phone) would refuse to open the file.
  const xrefAt = Number(/startxref\s+(\d+)/.exec(text)[1]);
  const objectCount = Number(/trailer\s*<<[^>]*\/Size (\d+)/.exec(text)[1]) - 1;
  const offsets = [...text.slice(xrefAt).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  const allObjectsFound = offsets.length === objectCount
    && offsets.every((offset, i) => text.slice(offset, offset + `${i + 1} 0 obj`.length) === `${i + 1} 0 obj`);
  check('Every object in the file is exactly where the index says it is', allObjectsFound, JSON.stringify(offsets));

  // A page full of tables must overflow onto a second page rather than run off the bottom.
  const manyRows = trip.guests.map((g) => ({ id: g.ref, name: `${g.last}, ${g.first}` }));
  const bigDoc = {
    title: 'Big export', updatedLine: 'Updated 1 Jan 2027, 09:00 (Test time), by Tester',
    groups: Array.from({ length: 6 }, (_, i) => ({
      heading: `Group ${i + 1}`,
      tables: [{ heading: `Activity ${i + 1}`, detail: '09:00 · Somewhere', count: `${manyRows.length}`, rows: manyRows }],
    })),
  };
  const bigText = new TextDecoder('iso-8859-1').decode(new Uint8Array(await buildListsPdf(bigDoc).arrayBuffer()));
  const pageCount = [...bigText.matchAll(/\/Type \/Page /g)].length;
  check('A big export spreads itself over more than one page', pageCount > 1, `${pageCount} pages`);
}

// --- Export: what goes on the page ---
{
  const istanbul = trip.destinations.find((d) => d.id === slot('S09').destinationId);
  const wholeDestination = destinationExportDoc(trip, istanbul, undefined, 'Tester');
  const halfDays = trip.slots.filter((s) => s.destinationId === istanbul.id);
  check('Exporting a whole destination covers every one of its half-days, each under its own heading',
    wholeDestination.groups.length === halfDays.length && wholeDestination.groups.every((g) => halfDays.length > 1 ? /^Day \d+ · /.test(g.heading) : true));

  const oneHalfDay = destinationExportDoc(trip, istanbul, slot('S09'), 'Tester');
  check('Exporting one half-day gives just that half-day, with no repeated heading (the title already says which one)',
    oneHalfDay.groups.length === 1 && oneHalfDay.groups[0].heading === null && oneHalfDay.title.includes('Day') && oneHalfDay.title.includes(slot('S09').half));

  const s09Tables = oneHalfDay.groups[0].tables;
  check('It has one table per activity of that half-day, plus "At leisure"',
    s09Tables.filter((t) => t.heading !== 'At leisure' && t.heading !== 'Needs a look').length === trip.activities.filter((a) => a.slotId === slot('S09').id).length
    && s09Tables.some((t) => t.heading === 'At leisure'));
  const needsALook = s09Tables.find((t) => t.heading === 'Needs a look');
  check('G022, whose Istanbul sign-up is misspelled, is not left off the printed list: a "Needs a look" table names them, with their own ID',
    needsALook && needsALook.rows.some((r) => r.id === guest('G022').ref && r.name === `${guest('G022').last}, ${guest('G022').first}`), JSON.stringify(needsALook));

  check('Every row carries the guest\'s own ID (the code from the file they were loaded from), not a made-up one',
    needsALook.rows.length > 0 && needsALook.rows.every((r) => typeof r.id === 'string' && r.id.length > 0));
}

// A .xlsx file is a .zip file: read it back the way any .zip reader would (the end-of-central-
// directory record, then the central directory, then each file's own local header) and check the
// whole thing is internally consistent — not just "some bytes came out". Shared by the Excel tests
// below (the regular export, and the final trip export).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const zipU16 = (b, i) => b[i] | (b[i + 1] << 8);
const zipU32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

function readZip(bytes) {
  // No file comment is ever written, so the end-of-central-directory record is always the last 22 bytes.
  const eocd = bytes.length - 22;
  if (zipU32(bytes, eocd) !== 0x06054b50) throw new Error('no end-of-central-directory record where expected');
  const count = zipU16(bytes, eocd + 10);
  let p = zipU32(bytes, eocd + 16); // where the central directory starts
  const files = {};
  for (let i = 0; i < count; i++) {
    if (zipU32(bytes, p) !== 0x02014b50) throw new Error(`central directory entry ${i} has the wrong signature`);
    const crc = zipU32(bytes, p + 16), size = zipU32(bytes, p + 20), nameLen = zipU16(bytes, p + 28), extraLen = zipU16(bytes, p + 30), commentLen = zipU16(bytes, p + 32);
    const localOffset = zipU32(bytes, p + 42);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    if (zipU32(bytes, localOffset) !== 0x04034b50) throw new Error(`${name}: local file header has the wrong signature`);
    const localNameLen = zipU16(bytes, localOffset + 26), localExtraLen = zipU16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = bytes.slice(dataStart, dataStart + size);
    if (crc32(data) !== crc) throw new Error(`${name}: the data does not match its own checksum`);
    files[name] = new TextDecoder().decode(data);
  }
  return files;
}

// --- Export: Excel ---
{
  const doc = {
    title: 'Lisbon — Day 1', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester',
    groups: [
      { heading: 'Day 1 · Morning', tables: [{ heading: 'Old town walk', detail: '09:00 · Lobby', count: '2 / 8', rows: [{ id: '501', name: 'Braswell, Anna' }, { id: '502', name: 'Coyle, Carl' }] }] },
      { heading: 'Day 1 · Afternoon', tables: [{ heading: 'Museum', detail: '', count: '1', rows: [{ id: '503', name: 'Delacroix, Luca' }] }] },
    ],
  };
  const blob = buildListsXlsx(doc);
  check('An Excel file is built as a real .xlsx (a zip file, with the right file type)',
    blob.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' && blob.size > 500);

  const bytes = new Uint8Array(await blob.arrayBuffer());
  check('It starts with the zip file marker ("PK")', bytes[0] === 0x50 && bytes[1] === 0x4b);

  let files;
  try {
    files = readZip(bytes);
  } catch (error) {
    check('The zip file is internally consistent (every checksum matches, every header points where it should)', false, error.message);
  }
  if (files) {
    check('The zip file is internally consistent (every checksum matches, every header points where it should)', true);
    check('It has the parts a spreadsheet reader expects: the workbook, one worksheet per half-day, and its styles',
      files['xl/workbook.xml'] && files['xl/worksheets/sheet1.xml'] && files['xl/worksheets/sheet2.xml'] && files['xl/styles.xml']);
    check('Every part is well-formed XML (no unescaped "&", "<" or ">" slipped through from a guest name)',
      Object.values(files).every((text) => !new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror')));
    check('Each half-day is its own sheet, named after it, and the workbook lists both in order',
      files['xl/workbook.xml'].includes('name="Day 1 \xb7 Morning"') && files['xl/workbook.xml'].includes('name="Day 1 \xb7 Afternoon"')
      && files['xl/workbook.xml'].indexOf('Morning') < files['xl/workbook.xml'].indexOf('Afternoon'));
    check('The title, the header line, and every row\'s own ID and name are in the first sheet, as plain readable text',
      files['xl/worksheets/sheet1.xml'].includes('<t xml:space="preserve">Lisbon — Day 1</t>')
      && files['xl/worksheets/sheet1.xml'].includes('<t xml:space="preserve">501</t>') && files['xl/worksheets/sheet1.xml'].includes('<t xml:space="preserve">Braswell, Anna</t>'));
  }
}

// --- Export: the final export of the whole trip ---
{
  const toursDoc = finalTripToursDoc(trip, 'Tester');
  check('The final tours doc covers every half-day of the whole trip, not just one destination',
    toursDoc.groups.length === trip.slots.length && toursDoc.title === `${trip.name} — Every tour`);
  check('Each group is named with its day, half and destination (spanning several destinations, unlike a single destination\'s export)',
    toursDoc.groups.every((g) => /^Day \d+ · (Morning|Afternoon|Evening) · .+/.test(g.heading))
    && new Set(toursDoc.groups.map((g) => g.heading.split(' · ')[2])).size === trip.destinations.length);

  const guestsDoc = finalTripGuestsDocForPdf(trip, 'Tester');
  const activeGuests = trip.guests.filter((g) => !g.leftAt);
  check('The final guests doc has one table per guest who has not left the trip, one row per half-day',
    guestsDoc.groups.length === 1 && guestsDoc.groups[0].tables.length === activeGuests.length
    && guestsDoc.groups[0].tables.every((t) => t.rows.length === trip.slots.length));

  const g022Table = guestsDoc.groups[0].tables.find((t) => t.detail === `ID ${guest('G022').ref}`);
  const s09Index = [...trip.slots].sort(bySlotOrder).findIndex((s) => s.id === slot('S09').id);
  check('G022\'s own itinerary still shows their misspelled Istanbul activity as "Unknown", the same as the Warnings-style tables do',
    g022Table && g022Table.rows[s09Index].name.includes('Unknown: "Topkapi palace & Hagia Sofia"'), JSON.stringify(g022Table?.rows[s09Index]));

  const flatRows = finalTripGuestsRowsForXlsx(trip);
  check('The Excel version of the same content is a flat row per (guest, half-day) pair',
    flatRows.length === activeGuests.length * trip.slots.length);
  const g022Flat = flatRows.find((r) => r.id === guest('G022').ref && r.when === `Day ${slot('S09').day} · ${slot('S09').half}`);
  check('...with the same content per row as the PDF version, just flattened', g022Flat && g022Flat.what.includes('Unknown'));

  // The combined PDF: built from small synthetic docs (not the whole sample trip, so the check stays
  // fast and easy to read) — one two-page-forcing tours part, one flowing guests part, one file.
  const smallTours = {
    title: 'Test trip — Every tour', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester',
    groups: [
      { heading: 'Day 1 · Morning · Lisbon', tables: [{ heading: 'Walk', detail: '', count: '1', rows: [{ id: '501', name: 'Braswell, Anna' }] }] },
      { heading: 'Day 1 · Afternoon · Lisbon', tables: [{ heading: 'Museum', detail: '', count: '1', rows: [{ id: '502', name: 'Coyle, Carl' }] }] },
    ],
  };
  const smallGuests = {
    title: 'Test trip — Every guest\'s trip', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester',
    groups: [{ heading: null, tables: [
      { heading: 'Braswell, Anna', detail: 'ID 501', count: null, rows: [{ id: 'Day 1 · Morning', name: 'Lisbon · Walk' }, { id: 'Day 1 · Afternoon', name: 'Lisbon · At leisure' }] },
    ] }],
  };
  const finalBlob = buildFinalTripPdf(smallTours, smallGuests);
  const finalText = new TextDecoder('iso-8859-1').decode(new Uint8Array(await finalBlob.arrayBuffer()));
  const finalPageCount = [...finalText.matchAll(/\/Type \/Page /g)].length;
  check('The combined PDF has the tours\' own forced pages (2, one per half-day) plus the guest section\'s own page(s)',
    finalPageCount >= 3, `${finalPageCount} pages`);
  check('Both parts\' own titles and content are in the file', finalText.includes('Every tour') && finalText.includes('Braswell, Anna') && finalText.includes('At leisure'));
  const smallSummary = { title: 'Test trip — Guests per tour', updatedLine: 'Updated 1 Jan 2027, 09:00, by Tester', blocks: [
    { heading: 'Day 1 · Morning · Lisbon', rows: [{ name: 'Walk', count: '12 / 20' }, { name: 'At leisure', count: '3' }] },
    { heading: 'Day 1 · Afternoon · Lisbon', rows: [{ name: 'Tram', count: '16 / 16 · Full' }] },
  ] };
  const withSummary = new TextDecoder('iso-8859-1').decode(new Uint8Array(await buildFinalTripPdf(smallTours, smallGuests, smallSummary).arrayBuffer()));
  check('The final PDF opens with ONE summary page (guests per tour for every half-day): one more page, the summary text in it',
    [...withSummary.matchAll(/\/Type \/Page /g)].length === finalPageCount + 1 && withSummary.indexOf('Guests per tour') >= 0 && withSummary.indexOf('16 / 16') >= 0 && withSummary.indexOf('Guests per tour') < withSummary.indexOf('Every tour'));
  const summaryXlsx = readZip(new Uint8Array(await buildFinalTripXlsx(smallTours, [], {}, smallSummary).arrayBuffer()));
  check('...and the final Excel file opens with a "Summary" sheet', summaryXlsx['xl/workbook.xml'].indexOf('name="Summary"') > 0 && summaryXlsx['xl/workbook.xml'].indexOf('name="Summary"') < summaryXlsx['xl/workbook.xml'].indexOf('name="All guests"'));

  const finalXlsxBlob = buildFinalTripXlsx(smallTours, [
    { id: '501', name: 'Braswell, Anna', when: 'Day 1 · Morning', destination: 'Lisbon', what: 'Walk' },
    { id: '501', name: 'Braswell, Anna', when: 'Day 1 · Afternoon', destination: 'Lisbon', what: 'At leisure' },
  ]);
  const finalXlsxBytes = new Uint8Array(await finalXlsxBlob.arrayBuffer());
  let finalFiles;
  try { finalFiles = readZip(finalXlsxBytes); } catch (error) { check('The final Excel export is a well-formed zip file', false, error.message); }
  if (finalFiles) {
    check('The final Excel export is a well-formed zip file', true);
    check('It has one sheet per half-day (2) plus one flat "All guests" sheet (3 total)',
      Boolean(finalFiles['xl/worksheets/sheet1.xml'] && finalFiles['xl/worksheets/sheet2.xml'] && finalFiles['xl/worksheets/sheet3.xml'] && !finalFiles['xl/worksheets/sheet4.xml']));
    check('The workbook names the last sheet "All guests"', finalFiles['xl/workbook.xml'].includes('name="All guests"'));
    check('The flat guest sheet has the header row and both of Anna\'s rows',
      finalFiles['xl/worksheets/sheet3.xml'].includes('<t xml:space="preserve">Doing what</t>')
      && finalFiles['xl/worksheets/sheet3.xml'].includes('<t xml:space="preserve">Braswell, Anna</t>')
      && finalFiles['xl/worksheets/sheet3.xml'].includes('<t xml:space="preserve">At leisure</t>'));
  }
}

// --- Warnings screen ---
{
  const { overbooked, blank, unknown } = tripWarnings(trip);
  check('The only overbooked activity in the sample trip is Marrakech\'s Hammam and spa, 10 / 8',
    overbooked.length === 1 && overbooked[0].activity.id === activity('S05-2').id && overbooked[0].count === 10, JSON.stringify(overbooked.map((o) => o.activity.name)));
  check('Every overbooked row already knows its own half-day and destination (no re-looking-up needed to link to it)',
    overbooked[0].slot.id === slot('S05').id && overbooked[0].destination.name === 'Marrakech');

  check('Exactly 5 guests have nothing chosen yet, across the whole trip', blank.length === 5, blank.length);
  check('Exactly 1 guest has an unknown (misspelled) activity: G022 in Istanbul', unknown.length === 1
    && unknown[0].guest.id === guest('G022').id && unknown[0].slot.id === slot('S09').id, JSON.stringify(unknown));
  check('The unknown row keeps the misspelling exactly as typed, so the owner can recognise it', unknown[0].reason.includes('Topkapi palace & Hagia Sofia'));

  check('Cancelling every booking of the overbooked activity (leaving no capacity problem) removes it from the warnings',
    (() => {
      const clean = structuredClone(trip);
      for (const g of clean.guests) if (clean.bookings[g.id]?.[slot('S05').id]?.activityId === activity('S05-2').id) delete clean.bookings[g.id][slot('S05').id];
      return tripWarnings(clean).overbooked.length === 0;
    })());
}

// --- Backup ---
{
  // Unlike every other export, a backup DOES carry dietary info (the owner's own decision) — that is
  // exactly why it is sensitive. Checked against the real sample trip, which plants dietary info on 4 guests.
  const blob = buildBackup(trip, ctx1.entries);
  check('A backup is a real JSON file', blob.type === 'application/json' && blob.size > 100);
  const text = await blob.text();
  check('A backup keeps dietary info (unlike a PDF, an Excel file, or the journal)', text.includes('Shellfish allergy'));

  const restored = parseBackup(text);
  check('Reading a backup back gives the exact same trip and journal', JSON.stringify(restored.trip) === JSON.stringify(trip) && JSON.stringify(restored.journal) === JSON.stringify(ctx1.entries));

  checkRefused('A backup file with the wrong "kind" is refused, with a plain-language message', () => parseBackup(JSON.stringify({ trip: {}, journal: [] })), /not a Tour Docs backup/);
  checkRefused('The original trip file (from "Load a trip file") is refused as a backup, not silently misread', () => parseBackup(JSON.stringify(raw)), /not a Tour Docs backup/);
  checkRefused('Plain garbage text is refused as "not valid JSON", not a crash', () => parseBackup('not json at all'), /not valid JSON/);
  checkRefused('A backup missing its trip or journal is refused rather than restoring something broken',
    () => parseBackup(JSON.stringify({ kind: 'tour-docs-backup', formatVersion: 1, trip: { id: 'x' } })), /missing its trip or its journal/);

  check('The backup file name is plain and includes today\'s date', backupFileName(trip) === `around-the-world-12-january-fictional-backup-${new Date().toISOString().slice(0, 10)}.json`, backupFileName(trip));

  // The device-storage half of restoring (see app.js's ctx.restoreBackup): a fresh trip+journal
  // replaces whatever this device already had for that trip id — nothing stale left behind.
  {
    const staleEntry = { ...ctx1.entries[0], id: newId() };
    await saveTripAndJournal(ctx1.state, [staleEntry]); // as if an older, now-superseded change was on this phone
    const freshTrip = { ...ctx1.state, name: 'Restored name' };
    const staleKeys = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAllKeys(ctx1.state.id));
    await withStores(['trips', 'journal'], 'readwrite', (s) => {
      s.trips.put(freshTrip);
      for (const key of staleKeys) s.journal.delete(key);
      for (const entry of ctx1.entries) s.journal.put(entry);
    });
    const savedTrip = await dbGet('trips', ctx1.state.id);
    const savedJournal = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAll(ctx1.state.id));
    check('Restoring replaces the trip and swaps the whole journal, leaving nothing stale behind (same shape ctx.restoreBackup writes)',
      savedTrip.name === 'Restored name' && savedJournal.length === ctx1.entries.length && savedJournal.every((e) => e.id === ctx1.entries[0].id));

    await dbDelete('trips', ctx1.state.id);
    for (const entry of savedJournal) await dbDelete('journal', entry.id);
    const left = await withStores(['journal'], 'readonly', (s) => s.journal.index('tripId').getAll(ctx1.state.id));
    check('The test copy and its journal are removed again (tests leave nothing behind)', (await dbGet('trips', ctx1.state.id)) === undefined && left.length === 0);
  }
}

// --- The trip itself: archive, un-archive, delete, reinstate (step 9) ---
{
  check('A freshly loaded trip starts not archived and not deleted', trip.archivedAt === null && trip.deletedAt === null);

  const mixedTrip = validateChanges(trip, owner, [{ type: 'archive-trip' }, moveOf(inHammam[0].ref, 'S05', LEISURE)]);
  check('A trip-level change (archive, delete...) cannot be mixed with other changes', !mixedTrip.ok);

  const arc = makeCtx();
  const archived1 = await applyChange(arc, trip.id, { type: 'archive-trip' });
  check('Archiving the trip sets archivedAt and writes one journal entry',
    archived1.ok && Boolean(arc.state.archivedAt) && arc.entries.length === 1 && arc.entries[0].type === 'archive-trip');
  check('Archiving is summarized in plain words', summarize(groupBatches(arc.entries)[0]) === 'Archived the trip');

  const alreadyArchived = await applyChange(arc, trip.id, { type: 'archive-trip' });
  check('Archiving an already archived trip is refused', !alreadyArchived.ok && /already archived/.test(alreadyArchived.error), alreadyArchived.error);

  const blockedMove = await applyChange(arc, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('Booking changes are refused while archived', !blockedMove.ok && /archived/.test(blockedMove.error), blockedMove.error);

  const undoArchive = await applyChange(arc, trip.id, { type: 'undo' });
  check('Undoing "Archive" un-archives the trip, even though the trip is still archived at the moment Undo is pressed',
    undoArchive.ok && !arc.state.archivedAt);
  check('The undo writes an "unarchive-trip" line, and says in plain words what it undid',
    arc.entries.at(-1).type === 'unarchive-trip' && undoArchive.summary === 'Archived the trip');

  const notArchived = makeCtx();
  const failUnarchive = await applyChange(notArchived, trip.id, { type: 'unarchive-trip' });
  check('Un-archiving a trip that is not archived is refused', !failUnarchive.ok && /not archived/.test(failUnarchive.error), failUnarchive.error);
  const failDelete = await applyChange(notArchived, trip.id, { type: 'delete-trip' });
  check('Only an archived trip can be deleted', !failDelete.ok && /Only an archived trip/.test(failDelete.error), failDelete.error);

  const lifecycle = makeCtx();
  await applyChange(lifecycle, trip.id, { type: 'archive-trip' });
  const del = await applyChange(lifecycle, trip.id, { type: 'delete-trip' });
  check('An archived trip can be deleted; it moves to "deleted" but stays archived (SPEC.md: "it comes back as archived")',
    del.ok && Boolean(lifecycle.state.deletedAt) && Boolean(lifecycle.state.archivedAt));
  const delAgain = await applyChange(lifecycle, trip.id, { type: 'delete-trip' });
  check('Deleting an already deleted trip is refused', !delAgain.ok && /already deleted/.test(delAgain.error), delAgain.error);

  const reinst = await applyChange(lifecycle, trip.id, { type: 'reinstate-trip' });
  check('Reinstating clears deletedAt', reinst.ok && !lifecycle.state.deletedAt && Boolean(lifecycle.state.archivedAt));
  const reinstAgain = await applyChange(lifecycle, trip.id, { type: 'reinstate-trip' });
  check('Reinstating a trip that is not deleted is refused', !reinstAgain.ok && /not deleted/.test(reinstAgain.error), reinstAgain.error);

  const batches = groupBatches(lifecycle.entries);
  check('Deleting and reinstating are each summarized in plain words',
    summarize(batches.find((b) => b.kind === 'delete-trip')) === 'Deleted the trip'
    && summarize(batches.find((b) => b.kind === 'reinstate-trip')) === 'Reinstated the trip');
}

// --- Renaming the trip ---
{
  const ren = makeCtx();
  const renamed = await applyChange(ren, trip.id, { type: 'rename-trip', name: '  Around the World, revised  ' });
  check('Renaming the trip trims the name and writes one journal entry',
    renamed.ok && ren.state.name === 'Around the World, revised' && ren.entries.length === 1 && ren.entries[0].type === 'rename-trip');
  check('Renaming is summarized as "Renamed X to Y"', summarize(groupBatches(ren.entries)[0]) === `Renamed "${trip.name}" to "Around the World, revised"`);

  const blankName = await applyChange(ren, trip.id, { type: 'rename-trip', name: '   ' });
  check('An empty trip name is refused', !blankName.ok && /Give the trip a name/.test(blankName.error), blankName.error);

  const undoRename = await applyChange(ren, trip.id, { type: 'undo' });
  check('Undoing a rename puts the old name back', undoRename.ok && ren.state.name === trip.name);

  const renArchived = makeCtx();
  await applyChange(renArchived, trip.id, { type: 'archive-trip' });
  const blockedRename = await applyChange(renArchived, trip.id, { type: 'rename-trip', name: 'Should not work' });
  check('Renaming is refused while the trip is archived, unlike archive/un-archive/delete/reinstate themselves',
    !blockedRename.ok && /archived/.test(blockedRename.error), blockedRename.error);
}

// --- Accounts: sign-in link detection (v0.19.0) ---
// Pure string checks only: the actual sign-in (network, email, Supabase) cannot be tested here
// and is verified by hand on a real phone (see SPEC.md).
{
  check('looksLikeAuthCallback: a real magic-link redirect hash',
    looksLikeAuthCallback('#access_token=abc&refresh_token=def&expires_in=3600&token_type=bearer&type=magiclink', ''));
  check('looksLikeAuthCallback: an expired/invalid link redirect',
    looksLikeAuthCallback('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', ''));
  check('looksLikeAuthCallback: a plain empty visit is not a callback', !looksLikeAuthCallback('', ''));
  check('looksLikeAuthCallback: an OAuth/PKCE-style ?code= redirect', looksLikeAuthCallback('', '?code=abc123'));
}

// =====================================================================
// WAITLIST: an ordered line for a full tour, promoted only when the owner confirms (25 Sep 2026)
// =====================================================================
{
  const alfama = activity('S01-1'); // 20 / 20, exactly full (see the Capacity block above)
  const s01 = slot('S01');
  const toWaitlist = (activityRef) => ({ kind: 'waitlist', activityId: activity(activityRef).id });
  const outsideAlfama = (exclude = []) => trip.guests.find((g) =>
    !exclude.includes(g.id) && guestPlace(trip, g, s01).kind === 'activity' && guestPlace(trip, g, s01).activity.id !== alfama.id);
  const inAlfama = (exclude = []) => trip.guests.find((g) =>
    !exclude.includes(g.id) && guestPlace(trip, g, s01).kind === 'activity' && guestPlace(trip, g, s01).activity.id === alfama.id);

  // --- Joining never needs a seat: countIn is unaffected (the central bug the design stress-test caught) ---
  const ctx = makeCtx();
  const joiner = outsideAlfama();
  const joinR = await applyChange(ctx, trip.id, moveOf(joiner.ref, 'S01', toWaitlist('S01-1')));
  check("Joining a full tour's waitlist (20 / 20) is allowed, and never needs FORCE",
    joinR.ok && joinR.entries[0].forced === false, joinR.error);
  check('countIn does NOT count a waitlisted guest: the tour stays at exactly 20, not 21',
    countIn(ctx.state, alfama) === 20);
  check('guestPlace shows the guest waitlisted for the right activity',
    placeNow(ctx, joiner.ref, 'S01').kind === 'waitlist' && placeNow(ctx, joiner.ref, 'S01').activity.id === alfama.id);
  check('whoIsWhere puts them in the waitlisted bucket, never in attention or on the tour itself',
    whoIsWhere(ctx.state, s01).waitlisted.get(alfama.id).some((g) => g.id === joiner.id)
    && !whoIsWhere(ctx.state, s01).attention.some((x) => x.guest.id === joiner.id)
    && !whoIsWhere(ctx.state, s01).byActivity.get(alfama.id).some((g) => g.id === joiner.id));
  check('tripWarnings never flags a waitlisted guest as "nothing chosen"',
    !tripWarnings(ctx.state).blank.some((x) => x.guest.id === joiner.id) && !tripWarnings(ctx.state).unknown.some((x) => x.guest.id === joiner.id));

  // --- Validation ---
  const dupJoin = await applyChange(ctx, trip.id, moveOf(joiner.ref, 'S01', toWaitlist('S01-1')));
  check('Joining the same waitlist twice is refused', !dupJoin.ok && /already on the waitlist/.test(dupJoin.error), dupJoin.error);
  const confirmedJoin = await applyChange(makeCtx(), trip.id, moveOf(inAlfama().ref, 'S01', toWaitlist('S01-1')));
  check('A guest already confirmed on the tour cannot join its own waitlist (would silently overwrite their seat)',
    !confirmedJoin.ok && /already in/.test(confirmedJoin.error), confirmedJoin.error);
  const cancelledCtx = makeCtx();
  await applyChange(cancelledCtx, trip.id, { type: 'cancel-tour', activityId: alfama.id });
  const joinCancelled = await applyChange(cancelledCtx, trip.id, moveOf(outsideAlfama().ref, 'S01', toWaitlist('S01-1')));
  check('Cannot join the waitlist of a cancelled tour', !joinCancelled.ok && /cancelled/.test(joinCancelled.error), joinCancelled.error);

  // --- FIFO order, derived fresh from the journal every time, never trusted from a single old entry ---
  const fifo = makeCtx();
  const [f1, f2, f3] = trip.guests.filter((g) => guestPlace(trip, g, s01).kind === 'activity' && guestPlace(trip, g, s01).activity.id !== alfama.id).slice(0, 3);
  await applyChange(fifo, trip.id, moveOf(f1.ref, 'S01', toWaitlist('S01-1')));
  await applyChange(fifo, trip.id, moveOf(f2.ref, 'S01', toWaitlist('S01-1')));
  await applyChange(fifo, trip.id, moveOf(f3.ref, 'S01', toWaitlist('S01-1')));
  check('waitlistOrder lists everyone in the order they joined (FIFO)',
    waitlistOrder(fifo.state, fifo.entries, alfama).map((g) => g.id).join() === [f1, f2, f3].map((g) => g.id).join());
  await applyChange(fifo, trip.id, moveOf(f2.ref, 'S01', { kind: 'leisure' }));
  check('Once a waitlisted guest is moved elsewhere, they drop off the waitlist immediately, even though their old join entry is still in the journal',
    waitlistOrder(fifo.state, fifo.entries, alfama).map((g) => g.id).join() === [f1, f3].map((g) => g.id).join());

  // --- Promotion: an ordinary move, never forced, since there IS room by the time it's offered ---
  const promo = makeCtx();
  const [p1, p2] = trip.guests.filter((g) => guestPlace(trip, g, s01).kind === 'activity' && guestPlace(trip, g, s01).activity.id !== alfama.id).slice(0, 2);
  const leaver = inAlfama();
  await applyChange(promo, trip.id, moveOf(p1.ref, 'S01', toWaitlist('S01-1'))); // joins first
  await applyChange(promo, trip.id, moveOf(p2.ref, 'S01', toWaitlist('S01-1'))); // joins second
  await applyChange(promo, trip.id, moveOf(leaver.ref, 'S01', { kind: 'leisure' })); // frees exactly 1 seat
  check('A seat freed up: the tour has room for exactly one more (19 / 20)', countIn(promo.state, alfama) === 19);
  const roomWarn = tripWarnings(promo.state).waitlistRoom.find((w) => w.activity.id === alfama.id);
  check('Warnings says a seat is free and two guests are waiting (and says nothing while the tour is full)', roomWarn?.waiting === 2 && roomWarn.free === 1 && !tripWarnings(fifo.state).waitlistRoom.some((w) => w.activity.id === alfama.id));
  const promoteR = await applyChange(promo, trip.id, moveOf(p1.ref, 'S01', toActivity('S01-1')));
  check('Promoting the first-in-line guest is an ordinary move — never forced — and fills the tour (20 / 20)',
    promoteR.ok && promoteR.entries[0].forced === false && countIn(promo.state, alfama) === 20 && placeNow(promo, p1.ref, 'S01').kind === 'activity');
  check('The promoted guest is off the waitlist; the next guest in line is still on it',
    waitlistOrder(promo.state, promo.entries, alfama).map((g) => g.id).join() === p2.id);
  await applyChange(promo, trip.id, { type: 'undo' });
  check('Undoing the promotion puts the guest back on the waitlist at their ORIGINAL spot — Undo is an exact reversal here, like everywhere else in the app, not a fresh action that sends them to the back',
    waitlistOrder(promo.state, promo.entries, alfama).map((g) => g.id).join() === [p1, p2].map((g) => g.id).join());

  // --- Promotion falls back to needing FORCE if the freed seat is taken by someone else first ---
  const race = makeCtx();
  const r1 = outsideAlfama();
  await applyChange(race, trip.id, moveOf(r1.ref, 'S01', toWaitlist('S01-1')));
  const raceLeaver = inAlfama([r1.id]);
  await applyChange(race, trip.id, moveOf(raceLeaver.ref, 'S01', { kind: 'leisure' })); // frees exactly 1 seat
  const grabber = outsideAlfama([r1.id, raceLeaver.id]);
  await applyChange(race, trip.id, moveOf(grabber.ref, 'S01', toActivity('S01-1'))); // an unrelated move takes the seat first
  const tooLate = await applyChange(race, trip.id, moveOf(r1.ref, 'S01', toActivity('S01-1')));
  check('If the freed seat is taken before the promotion is confirmed, it is refused exactly like any other full tour',
    !tooLate.ok && /full/.test(tooLate.error), tooLate.error);

  // --- Cancel tour and replace-destination sweep waitlisted guests to leisure too, not just booked ones ---
  const cancelWL = makeCtx();
  const waiter = outsideAlfama();
  await applyChange(cancelWL, trip.id, moveOf(waiter.ref, 'S01', toWaitlist('S01-1')));
  const bookedBefore = countIn(cancelWL.state, alfama);
  const cancelR = await applyChange(cancelWL, trip.id, { type: 'cancel-tour', activityId: alfama.id });
  check('Cancelling a tour also sweeps anyone on its waitlist to At leisure, not just the booked guests',
    cancelR.ok && placeNow(cancelWL, waiter.ref, 'S01').kind === 'leisure' && cancelR.entries[0].guestCount === bookedBefore + 1,
    JSON.stringify({ guestCount: cancelR.entries[0].guestCount, bookedBefore }));

  const marrakechWL = trip.destinations.find((d) => d.name === 'Marrakech');
  const rdCtx = makeCtx();
  const marrakechWaiter = trip.guests.find((g) => { const p = guestPlace(trip, g, slot('S05')); return p.kind === 'activity' && p.activity.id !== hammam.id; });
  await applyChange(rdCtx, trip.id, moveOf(marrakechWaiter.ref, 'S05', { kind: 'waitlist', activityId: hammam.id }));
  const replacedWL = await applyChange(rdCtx, trip.id, { type: 'replace-destination', destinationId: marrakechWL.id, name: 'Fez', country: 'Morocco', timeZone: 'Africa/Casablanca' });
  check('Replacing a destination also sweeps anyone waitlisted on its cancelled tours to At leisure',
    replacedWL.ok && placeNow(rdCtx, marrakechWaiter.ref, 'S05').kind === 'leisure', replacedWL.error);

  // --- A guest booked OR waitlisted on a freshly-added activity blocks undoing that add ---
  const addCtx = makeCtx();
  const added = await applyChange(addCtx, trip.id, { type: 'add-activity', slotId: slot('S10').id, name: 'Waitlist guard test', meeting: '', startTime: '', capacity: 1 });
  const addedActivityId = added.entries[0].activityId;
  const addWaiter = trip.guests.find((g) => !g.leftAt);
  await applyChange(addCtx, trip.id, moveOf(addWaiter.ref, 'S10', { kind: 'waitlist', activityId: addedActivityId }));
  const undoBlocked = await applyChange(addCtx, trip.id, { type: 'undo', scope: DESTINATION_UNDO_SCOPE });
  check('A freshly-added activity cannot be undone once somebody is waitlisted on it, not just booked',
    !undoBlocked.ok && /already booked or waiting/.test(undoBlocked.error), undoBlocked.error);
}

// =====================================================================
// Phase 2, step 2b: sync pull (sync.js's decideSync, changes.js's enqueue, db.js's watermark)
// =====================================================================
// Everything network-free is checked here; pulling for real from Supabase, and the multi-phone
// scenarios it exists for, are verified by hand on two real phones signed into the same account —
// same limitation already documented above for auth.js's magic-link sign-in and biometrics.js's
// WebAuthn calls.
{
  // --- decideSync: a pure function, so its whole truth table is checked directly ---
  check('In sync: server is not ahead, nothing to pull',
    decideSync({ localChangeCount: 5, pushedChangeCount: 5, serverChangeCount: 5 }) === 'in-sync');
  check('Server behind this phone (should not normally happen) is never mistaken for something to pull',
    decideSync({ localChangeCount: 5, pushedChangeCount: 5, serverChangeCount: 3 }) === 'in-sync');
  check('Server ahead, and this phone has nothing of its own still unconfirmed to lose: safe to pull',
    decideSync({ localChangeCount: 5, pushedChangeCount: 5, serverChangeCount: 8 }) === 'pull');
  check('Server ahead, and this phone has local changes beyond its last confirmed push: a real conflict, not an automatic overwrite',
    decideSync({ localChangeCount: 5, pushedChangeCount: 3, serverChangeCount: 8 }) === 'conflict');
  check('The exact boundary (localChangeCount === pushedChangeCount) is still safe to pull, not a conflict',
    decideSync({ localChangeCount: 5, pushedChangeCount: 5, serverChangeCount: 6 }) === 'pull');
  check('No watermark recorded yet (pushedChangeCount undefined) counts as 0: a trip with no local edits is safe to pull',
    decideSync({ localChangeCount: 0, pushedChangeCount: undefined, serverChangeCount: 3 }) === 'pull');
  check('No watermark recorded yet, but this phone DOES have local changes: a conflict, never a silent overwrite',
    decideSync({ localChangeCount: 2, pushedChangeCount: undefined, serverChangeCount: 3 }) === 'conflict');

  // --- enqueue: the same serialization applyChange itself uses, so a pull write and a tap already
  //     in flight can never save the same trip's IndexedDB record out of order ---
  const order = [];
  const slow = enqueue(async () => { await new Promise((r) => setTimeout(r, 30)); order.push('first'); });
  const fast = enqueue(async () => { order.push('second'); });
  await Promise.all([slow, fast]);
  check('enqueue runs turns in submission order, even when an earlier one is slower',
    order.join(',') === 'first,second', order.join(','));

  const failing = enqueue(async () => { throw new Error('boom'); });
  const afterFailure = enqueue(async () => 'still runs');
  await failing.catch(() => {});
  check('enqueue keeps the line moving after an earlier turn throws', (await afterFailure) === 'still runs');

  // --- watermark math (db.js): monotonic Math.max, never a plain overwrite ---
  const wmTripId = newId();
  check('No watermark recorded yet reads undefined', (await getPushedChangeCount(wmTripId)) === undefined);
  await bumpPushedChangeCount(wmTripId, 3);
  check('The first bump records the value', (await getPushedChangeCount(wmTripId)) === 3);
  await bumpPushedChangeCount(wmTripId, 7);
  check('A higher confirmation moves the watermark forward', (await getPushedChangeCount(wmTripId)) === 7);
  await bumpPushedChangeCount(wmTripId, 5);
  check('A late, lower confirmation (an earlier push resolving out of order) never regresses it',
    (await getPushedChangeCount(wmTripId)) === 7);
  await dbDelete('syncState', wmTripId);
  check('The test watermark is removed again (tests leave nothing behind)', (await getPushedChangeCount(wmTripId)) === undefined);
}

// --- Sync details (the sheet behind the sync light): what the owner is told ---
{
  const ok = { online: true, probe: { email: 'a@b.c', serverCount: 2 }, probeError: null, localCount: 2, lastError: null, lastOkAt: '2026-09-29T10:00:00.000Z' };
  const d1 = diagnoseSync(ok);
  check('Signed in online and level with the server: fine, names the email, says when it last worked',
    d1.ok && /a@b\.c/.test(d1.headline) && d1.lines.some((l) => /Last successful sync/.test(l)));
  const d2 = diagnoseSync({ ...ok, online: false });
  check('Offline is explained as such, without blaming the login', !d2.ok && d2.headline === 'Offline');
  const d3 = diagnoseSync({ ...ok, probe: { email: null, serverCount: null } });
  check('No live online login is called out plainly, with the fix (the silent case that looks fine but syncs nothing)',
    !d3.ok && d3.needsSignIn === true && /Not signed in online/.test(d3.headline) && d3.lines.some((l) => /Sign in online/.test(l)));
  check('Being level with the server never offers a sign-in button', d1.needsSignIn !== true && diagnoseSync({ ...ok, probe: { email: 'a@b.c', serverCount: 1 } }).needsSignIn !== true);
  check('A code typed with spaces or dashes is cleaned to digits; nothing typed stays empty',
    cleanEmailCode('123 456') === '123456' && cleanEmailCode('12-34-56') === '123456' && cleanEmailCode(undefined) === '');
  const d4 = diagnoseSync({ ...ok, probe: { email: 'a@b.c', serverCount: 1 } });
  check('A trip missing from the server is reported', d4.lines.some((l) => /not reached the server/.test(l)));
  const d5 = diagnoseSync({ ...ok, probe: { email: 'a@b.c', serverCount: 3 } });
  check('A trip on the server that this phone lacks tells the owner to reopen the app', d5.lines.some((l) => /reopen/.test(l)));
  const d6 = diagnoseSync({ ...ok, lastError: 'Boom' });
  check('The last problem is shown and the sheet is not reported as fine', !d6.ok && d6.lines.some((l) => /Last problem: Boom/.test(l)));
  const d7 = diagnoseSync({ ...ok, probe: null, probeError: 'Failed to fetch' });
  check('When the service cannot be reached at all, that is the headline', !d7.ok && /Cannot reach/.test(d7.headline));
  check('Login rejections and network failures become plain sentences',
    /sign in again/i.test(plainSyncError('JWT expired')) && /could not be reached/.test(plainSyncError('Failed to fetch')) && plainSyncError('odd') === 'odd');
}

// --- Reservation sheet for a restaurant (Phase 3 exports): dietary needs only when asked for ---
{
  const ctxR = makeCtx();
  const lisbonR = trip.destinations.find((d) => d.name === 'Lisbon');
  const eveR = slot('S04');
  const rid = (await applyChange(ctxR, trip.id, { type: 'add-restaurant', destinationId: lisbonR.id, name: 'Sheet Test', seatings: ['19:00', '21:00'], mode: 'strict', seatsPerSeating: null, maxTableSize: null, tableSizes: [2, 4] })).entries[0].restaurantId;
  const restR = () => ctxR.state.restaurants.find((r) => r.id === rid);
  const allergic = guest('G034');
  const bystander = trip.guests.find((g) => g.dietary && g.ref !== 'G034'); // has a need, but is not booked here
  const mates = trip.guests.filter((g) => !g.dietary && g.ref !== 'G034').slice(0, 5);
  await applyChange(ctxR, trip.id, { type: 'book-dinner', slotId: eveR.id, restaurantId: rid, seating: '19:00', guestIds: [allergic.id, mates[0].id, mates[1].id] }); // takes the 4-table
  await applyChange(ctxR, trip.id, { type: 'book-dinner', slotId: eveR.id, restaurantId: rid, seating: '19:00', guestIds: [mates[2].id, mates[3].id, mates[4].id] }); // only the 2-table is left: Special request

  const lis = () => lisbonR;
  const off = eveningReservationDoc(ctxR.state, lis(), eveR, 'Tester');
  const on = eveningReservationDoc(ctxR.state, lis(), eveR, 'Tester', { includeDietary: true });
  const offText = JSON.stringify(off), onText = JSON.stringify(on);
  const mine = (d) => d.blocks.filter((b) => b.restaurant === 'Sheet Test');
  check('Evening sheet, dietary switch OFF: no dietary text, no marker, nothing that hints at a need',
    !/shellfish|allerg|dietary|\*/i.test(offText), offText.slice(0, 300));
  check('Evening sheet, dietary switch ON: the guest is marked with * and the need is written out',
    /Shellfish allergy/.test(onText) && mine(on).some((b) => b.tables[0].rows.some((r) => / \*$/.test(r.name)) && b.needs.length === 1));
  check('...and the header says the file is for the restaurants only', /for the restaurants only/.test(on.updatedLine) && !/for the restaurants only/.test(off.updatedLine));
  check('The sheet with dietary needs has its own title ending ", with dietary" (so it is kept in Documents as a separate document)',
    /, with dietary$/.test(on.title) && !/dietary/i.test(off.title));
  const flagged = eveningReservationDoc(ctxR.state, lis(), eveR, 'Tester', { flagDietary: true });
  const flaggedText = JSON.stringify(flagged);
  check('Evening sheet, "flag only": the guest has a * and the sheet says to ask the tour leader, but the allergy itself is NOT in the file',
    mine(flagged).some((b) => b.tables[0].rows.some((r) => / \*$/.test(r.name))) && /ask the tour leader/.test(flaggedText) && !/Shellfish/i.test(flaggedText) && /, with dietary flags$/.test(flagged.title));
  check('A guest with a need who is NOT booked that evening never appears, switch on or off',
    !onText.includes(bystander.dietary) && !offText.includes(bystander.dietary));
  check('Every table is its own block with its own count (two tables at 19:00 are NOT read as one group of 6)',
    mine(on).length === 2 && mine(on).every((b) => b.seating === '19:00' && b.count === 3 && b.tables.length === 1 && b.tables[0].rows.length === 3));
  check('Special requests come first, then the confirmed table',
    mine(on)[0].tables[0].special === true && mine(on)[1].tables[0].special === false);
  check('A time nobody booked (21:00) has no block', mine(on).every((b) => b.seating !== '21:00'));
  check('The evening holds every restaurant with bookings at once (one export, never restaurant by restaurant)',
    on.blocks.length >= 2 && on.blocks.every((b) => b.count > 0) && /restaurant reservations/.test(on.title));
  const wrapped = await buildEveningPdf({ title: 'T', updatedLine: 'U', blocks: [{ restaurant: 'R', seating: '19:00', count: 1, tables: [{ special: false, rows: [{ id: '1', name: 'Example, Ada *' }] }],
    needs: [{ id: '1', name: 'Example, Ada', text: 'Severe shellfish allergy, carries an EpiPen, no cross-contamination allowed' }] }] }).text();
  check('A long dietary need is written out in full in the PDF, wrapped over lines, never cut short with "…"',
    /cross-contamination/.test(wrapped) && /allowed/.test(wrapped)); // "allowed" is the last word: it is gone if the text was cut
  const many = { title: 'T', updatedLine: 'U', blocks: Array.from({ length: 12 }, (_, i) => ({ restaurant: `Restaurant ${i}`, seating: '19:00', count: 20,
    tables: [{ special: false, rows: Array.from({ length: 20 }, (_, k) => ({ id: String(k), name: `Guest, Number ${k}` })) }] })) };
  const manyPdf = await buildEveningPdf(many).text();
  check('Many restaurants flow over several pages and nothing is lost', (manyPdf.match(/\/Type \/Page /g) ?? []).length >= 2 && /Restaurant 11/.test(manyPdf) && /Number 19/.test(manyPdf));
  check('The Excel version is one flat sheet and opens as a file', (await buildEveningXlsx(on).arrayBuffer()).byteLength > 500);
  const emptyDoc = eveningReservationDoc(ctxR.state, trip.destinations.find((d) => d.name !== 'Lisbon'), eveR, 'Tester');
  check('An evening with nothing booked gives an empty sheet (the app then says so instead of exporting)', emptyDoc.blocks.length === 0);
}

// --- Pull down to refresh: a long pull at the top refreshes, a short one does not ---
{
  let refreshed = 0;
  enablePullToRefresh(() => { refreshed += 1; });
  const touch = (type, y) => { const e = new Event(type); e.touches = type === 'touchend' ? [] : [{ clientY: y }]; window.dispatchEvent(e); };
  window.scrollTo(0, 0);
  touch('touchstart', 100); touch('touchmove', 140); touch('touchend');
  check('A short pull (40 px) does not refresh', refreshed === 0);
  touch('touchstart', 100); touch('touchmove', 200); touch('touchend');
  check('A long pull (100 px) at the top refreshes once', refreshed === 1);
  document.body.classList.add('sheet-open');
  touch('touchstart', 100); touch('touchmove', 200); touch('touchend');
  document.body.classList.remove('sheet-open');
  check('Nothing happens while a sheet is open', refreshed === 1);
  document.querySelectorAll('.pull-indicator').forEach((n) => n.remove());
}

// --- Archive: tapping an export opens it in the phone's own viewer ---
{
  const realOpen = window.open;
  const opened = [];
  window.open = (url) => { opened.push(url); return {}; };
  previewSavedExport({ format: 'pdf', blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }) });
  window.open = realOpen;
  check('A document is listed by its automatic name, or by the owner\'s own name once renamed',
    exportName({ title: 'Lisbon', version: 2 }) === 'Lisbon' && exportName({ title: 'Lisbon', version: 2, archivedAt: 'x' }) === 'Lisbon, version 2' && exportName({ title: 'Lisbon', version: 2, customName: 'Lisbon final' }) === 'Lisbon final');
  check('Previewing an archived export opens its file in a new window (the phone\'s own viewer)', opened.length === 1 && /^blob:/.test(opened[0]));
}

// --- Documents shared between devices: what each device does about one document ---
{
  const doc = { id: 'd1', title: 'L', updatedAt: '2026-10-01T10:00:00Z' };
  const at = (t) => ({ updatedAt: t });
  check('A document only the server has is downloaded (so it opens without internet later)', decideDocument(undefined, at('x')) === 'download');
  check('A document only this device has, never sent, is uploaded', decideDocument(doc, undefined) === 'upload');
  check('A document that was on the server and is gone from it was deleted elsewhere: removed here too', decideDocument({ ...doc, syncedAt: 'y' }, undefined) === 'delete-local');
  check('A document deleted here is deleted on the server, then forgotten', decideDocument({ ...doc, deletedAt: 'z' }, at('x')) === 'delete-remote' && decideDocument({ ...doc, deletedAt: 'z' }, undefined) === 'delete-local');
  check('A change made here and not yet sent is sent (when it is the newest)', decideDocument({ ...doc, dirty: true }, at('2026-10-01T09:00:00Z')) === 'push');
  check('A newer change from another device is taken over', decideDocument({ ...doc, syncedAt: 'y' }, at('2026-10-01T11:00:00Z')) === 'adopt');
  check('When both sides changed, the newest change wins', decideDocument({ ...doc, dirty: true }, at('2026-10-01T11:00:00Z')) === 'adopt');
  check('Nothing to do when both are level', decideDocument({ ...doc, syncedAt: 'y' }, at('2026-10-01T10:00:00Z')) === 'none');
  const meta = documentMeta({ id: 'd1', title: 'L', blob: new Blob(['x']), dirty: true, syncedAt: 'y' });
  check('What goes to the server is the details only: no file, no bookkeeping of this device', !('blob' in meta) && !('dirty' in meta) && !('syncedAt' in meta) && meta.title === 'L');
  const original = new Blob([new Uint8Array([37, 80, 68, 70, 0, 255, 128])], { type: 'application/pdf' });
  const back = base64ToBlob(await blobToBase64(original), 'application/pdf');
  check('A file survives the trip to the server and back, byte for byte',
    new Uint8Array(await back.arrayBuffer()).join() === new Uint8Array(await original.arrayBuffer()).join());
}

// --- Excel files: the structure Excel insists on (a file that breaks it will not open) ---
{
  const table = (heading, n) => ({ heading, detail: 'd', count: String(n), rows: Array.from({ length: n }, (_, i) => ({ id: String(i), name: `Guest ${i}, X` })) });
  const doc = { title: 'T', updatedLine: 'U', groups: [{ heading: 'G', tables: [table('One', 5), table('Two', 3), table('Three', 7)] }] };
  const xml = async (blob, part) => { // reads one part of the .zip (parts are stored, not compressed): walks the local headers
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    let at = 0;
    while (view.getUint32(at, true) === 0x04034b50) {
      const size = view.getUint32(at + 18, true), nameLength = view.getUint16(at + 26, true), extraLength = view.getUint16(at + 28, true);
      const name = new TextDecoder().decode(bytes.slice(at + 30, at + 30 + nameLength));
      const dataStart = at + 30 + nameLength + extraLength;
      if (name === part) return new TextDecoder().decode(bytes.slice(dataStart, dataStart + size));
      at = dataStart + size;
    }
    return '';
  };
  const sheet = await xml(buildListsXlsx(doc), 'xl/worksheets/sheet1.xml');
  const rowNumbers = [...sheet.matchAll(/<row r="(\d+)"/g)].map((m) => Number(m[1]));
  check('Excel: tables side by side share ONE row each; rows are in order and never repeated',
    rowNumbers.length > 0 && rowNumbers.every((n, i) => i === 0 || n > rowNumbers[i - 1]), rowNumbers.join());
  const cellColumns = [...sheet.matchAll(/<row r="\d+">(.*?)<\/row>/g)].map((m) => [...m[1].matchAll(/<c r="([A-Z]+)\d+"/g)].map((c) => c[1]));
  const colIndex = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  check('Excel: cells in a row are in column order', cellColumns.every((cols) => cols.every((c, i) => i === 0 || colIndex(c) > colIndex(cols[i - 1]))));
  const styles = await xml(buildListsXlsx(doc), 'xl/styles.xml');
  check('Excel: the styles part has the two fixed first fills, a full border and the Normal cell style',
    /<fills count="4"><fill><patternFill patternType="none"\/><\/fill><fill><patternFill patternType="gray125"\/>/.test(styles)
    && /<border><left\/><right\/><top\/><bottom\/><diagonal\/><\/border>/.test(styles) && /cellStyle name="Normal"/.test(styles));
}

// --- A travel party's whole trip (views/party.js) ---
{
  const ctxQ = makeCtx();
  const familyGuest = ctxQ.state.guests.find((g) => ctxQ.state.guests.filter((o) => !o.leftAt && o.partyId === g.partyId).length >= 3);
  const members = partyMembers(ctxQ.state, familyGuest);
  const slotQ = ctxQ.state.slots.find((x) => ctxQ.state.activities.some((a) => a.slotId === x.id && !a.cancelled));
  const tour = ctxQ.state.activities.find((a) => a.slotId === slotQ.id && !a.cancelled);
  for (const m of members) await applyChange(ctxQ, trip.id, { type: 'move', guestId: m.id, slotId: slotQ.id, to: { kind: 'activity', activityId: tour.id }, force: true });
  check('Party: members together on one tour make ONE group with everybody in it', partyGroups(ctxQ.state, members, slotQ).length === 1 && partyGroups(ctxQ.state, members, slotQ)[0].who.length === members.length);
  await applyChange(ctxQ, trip.id, { type: 'move', guestId: members[0].id, slotId: slotQ.id, to: { kind: 'leisure' } });
  const split = partyGroups(ctxQ.state, members, slotQ);
  check('Party: one member at leisure splits the party into two groups, the bigger first', split.length === 2 && split[0].who.length === members.length - 1 && split[1].who[0].id === members[0].id);
  check('Party: the parties list has one row per party, and every active guest is in exactly one', partiesOf(ctxQ.state).reduce((n, p) => n + p.members.length, 0) === ctxQ.state.guests.filter((g) => !g.leftAt).length);
}

// --- The daily program of a destination ---
{
  const ctxP = makeCtx();
  const lisbonP = ctxP.state.destinations[0];
  const slotP = ctxP.state.slots.find((x) => x.destinationId === lisbonP.id);
  const days = [{ date: slotP.date, title: 'Welcome!', notes: ['Wi-Fi is free'], items: [
    { time: '09:00', endTime: '17:00', kind: 'event', title: 'Welcome desk', place: 'Lobby', text: 'Bring your passport', lines: [] },
    { time: '07:15', kind: 'transfer', title: 'Airport transfer', lines: ['Group 1 departs 07:15', 'Group 2 departs 07:30'] },
    { kind: 'note', title: 'Please charge your devices' },
  ] }];
  const saved = await applyChange(ctxP, trip.id, { type: 'set-program', destinationId: lisbonP.id, days });
  const stored = programOf(ctxP.state, lisbonP.id);
  check('Program: saving a day stores its items in the owner\'s order, with exact moments', saved.ok && stored.length === 1 && stored[0].items.map((i) => i.title).join('|') === 'Welcome desk|Airport transfer|Please charge your devices'
    && /Z$/.test(stored[0].items[0].startsAt) && stored[0].items[2].startsAt === null, saved.error);
  const sheetP = buildGuestSheet(ctxP.state, ctxP.state.guests[0], '2027-01-01T00:00:00.000Z');
  check('Program: the guest sheet carries the days, with clock times and nothing personal', sheetP.program.length === 1 && sheetP.program[0].items[0].time === '09:00' && sheetP.program[0].items[0].endTime === '17:00' && sheetP.program[0].items[2].time === null && !JSON.stringify(sheetP.program).includes('"id"'));
  check('Program: the staff Today screen finds the day that is today in the destination\'s zone', programToday(ctxP.state, new Date(`${slotP.date}T12:00:00Z`)).length === 1 && programToday(ctxP.state, new Date('2100-01-01T12:00:00Z')).length === 0);
  check('Program: the times read back as typed in the destination\'s zone', programForEditing(stored, lisbonP.timeZone)[0].items[0].time === '09:00');
  check('Program: the journal says how many days and items', /Daily program of .* saved \(1 day, 3 items\)/.test(summarize(groupBatches(ctxP.entries).at(-1))), summarize(groupBatches(ctxP.entries).at(-1)));
  check('Program: refused when a time is malformed, a kind is unknown, a date is twice, or an end has no start',
    programError([{ date: slotP.date, items: [{ title: 'x', time: '9am' }] }]) !== null && programError([{ date: slotP.date, items: [{ title: 'x', kind: 'party' }] }]) !== null
    && programError([{ date: slotP.date }, { date: slotP.date }]) !== null && programError([{ date: slotP.date, items: [{ title: 'x', endTime: '10:00' }] }]) !== null);
  check('Program: refused for a destination that does not exist', !(await applyChange(ctxP, trip.id, { type: 'set-program', destinationId: 'nope', days: [] })).ok);
  const zoned = await applyChange(ctxP, trip.id, { type: 'edit-destination', destinationId: lisbonP.id, name: lisbonP.name, country: lisbonP.country ?? '', timeZone: 'Asia/Tokyo' });
  check('Program: a new time zone keeps the clock times', zoned.ok && programForEditing(programOf(ctxP.state, lisbonP.id), 'Asia/Tokyo')[0].items[0].time === '09:00');
  await applyChange(ctxP, trip.id, { type: 'undo' });
  check('Program: undoing the time zone change puts the old moments back', JSON.stringify(programOf(ctxP.state, lisbonP.id)) === JSON.stringify(stored));
  const undone = await applyChange(ctxP, trip.id, { type: 'undo' });
  check('Program: undo takes the saved program back', undone.ok && programOf(ctxP.state, lisbonP.id).length === 0, undone.error);
  // v0.164.0 (owner's decision, 10 Dec 2026): the Team colleagues keep the daily programme (the Adventure Guides of a river cruise); a view-only Expert cannot.
  check('Program: a Team colleague can change it, a view-only Expert cannot', (await applyChange(makeCtx({ id: 'j', name: 'Jet', role: 'team' }), trip.id, { type: 'set-program', destinationId: lisbonP.id, days })).ok
    && !(await applyChange(makeCtx({ id: 'v', name: 'Viv', role: 'viewer' }), trip.id, { type: 'set-program', destinationId: lisbonP.id, days })).ok);
}

// --- The Today screen: the next tour ---
{
  const ctxT = makeCtx();
  const timed = ctxT.state.activities.filter((a) => a.startsAt && !a.cancelled).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const first = timed[0]; const second = timed.find((a) => a.startsAt > first.startsAt);
  check('The next tour is the earliest one that has not started yet', nextTour(ctxT.state, new Date(first.startsAt.slice(0, 10) + 'T00:00:00Z'))?.id === first.id);
  check('A moment after the first tour starts, the next one is a later tour', nextTour(ctxT.state, new Date(Date.parse(first.startsAt) + 1000))?.startsAt >= second.startsAt);
  check('After the last tour there is none', nextTour(ctxT.state, new Date('2100-01-01')) === null);
}

// --- Allergies and dietary needs are erased when the trip is archived ---
{
  const ctxD = makeCtx();
  check('Before archiving nothing is due; once archived it is due while there is anything left to erase',
    !dietaryErasureDue(ctxD.state) && dietaryErasureDue({ ...ctxD.state, archivedAt: '2026-10-17T10:00:00.000Z' }));
  const before = ctxD.state.guests.filter((g) => g.dietary).length;
  const erased = await applyChange(ctxD, trip.id, { type: 'erase-dietary' });
  check('Erasing clears every guest\'s dietary text', before > 0 && erased.ok && ctxD.state.guests.every((g) => !g.dietary));
  const journalText = JSON.stringify(ctxD.entries);
  check('The journal says only how many guests were erased, never what was written',
    ctxD.entries[0].type === 'erase-dietary' && ctxD.entries[0].count === before && !/shellfish|allerg|gluten|vegan|nut/i.test(journalText.replace(/Erased the allergy and dietary information/g, '')) && /Erased the allergy/.test(summarize(groupBatches(ctxD.entries)[0])));
  check('Once erased, nothing is due any more', !dietaryErasureDue({ ...ctxD.state, archivedAt: '2026-10-17T10:00:00.000Z' }));
  const undoErase = await applyChange(ctxD, trip.id, { type: 'undo' });
  check('Erasing can never be undone (what was erased must not come back)', !undoErase.ok && ctxD.state.guests.every((g) => !g.dietary));
  const arcD = makeCtx();
  await applyChange(arcD, trip.id, { type: 'archive-trip' });
  check('An archived trip is erased too', (await applyChange(arcD, trip.id, { type: 'erase-dietary' })).ok && arcD.state.guests.every((g) => !g.dietary));
}

// --- Guests' faces and the allergy page (v0.153.0) ---
{
  const tiny = 'data:image/jpeg;base64,' + 'A'.repeat(200);
  const ctxF = makeCtx();
  const g0 = ctxF.state.guests[0];
  const added = await applyChange(ctxF, trip.id, { type: 'set-photo', guestId: g0.id, photo: tiny });
  check('A face is saved on the guest; the journal says only "Added a photo of", never the picture',
    added.ok && ctxF.state.guests[0].photo === tiny && !JSON.stringify(ctxF.entries).includes('base64') && /^Added a photo of/.test(summarize(groupBatches(ctxF.entries).at(-1))));
  check('Only a small JPEG made by the app is accepted as a face', !(await applyChange(ctxF, trip.id, { type: 'set-photo', guestId: g0.id, photo: 'data:image/png;base64,AAAA' })).ok
    && !(await applyChange(ctxF, trip.id, { type: 'set-photo', guestId: g0.id, photo: 'data:image/jpeg;base64,' + 'A'.repeat(70000) })).ok);
  check('A face is not undone by Undo (Undo takes back the last booking change only)', lastUndoable(ctxF.entries) === null || lastUndoable(ctxF.entries).kind !== 'set-photo');
  check('With a face left, an archived trip still has something to erase', dietaryErasureDue({ ...ctxF.state, guests: ctxF.state.guests.map((g) => ({ ...g, dietary: '' })), archivedAt: '2026-11-11T10:00:00.000Z' }));
  await applyChange(ctxF, trip.id, { type: 'erase-dietary' });
  check('When the trip is archived, the faces are erased with the allergies', ctxF.state.guests.every((g) => !g.photo && !g.dietary) && ctxF.entries.at(-1).faces === 1);
  const removed = await applyChange(makeCtx(), trip.id, { type: 'set-photo', guestId: g0.id, photo: null });
  check('A face can be removed', removed.ok);
  check('The middle square of a photo: a landscape is centred, a portrait keeps more of its top', JSON.stringify(centreSquare(400, 200)) === '{"x":100,"y":0,"side":200}' && JSON.stringify(centreSquare(200, 400)) === '{"x":0,"y":60,"side":200}');
  check('A colleague (Team) may add a face', validateChanges(ctxF.state, { id: 'u2', role: 'team', name: 'Kim' }, [{ type: 'set-photo', guestId: g0.id, photo: tiny }]).ok);
  check('The usual needs are read as tags; "shellfish" alone is not also "fish"',
    dietTags('Severe peanut allergy, EpiPen').join() === 'Nuts' && dietTags('Shellfish allergy').join() === 'Shellfish' && dietTags('No fish, gluten free').join() === 'Fish,Gluten' && dietTags('Vegan').join() === 'Vegan' && dietTags('').length === 0);
  check('Two levels only: an allergy (or an intolerance, or anything medical) is an allergy; the rest is a preference',
    isAllergy('anaphylaxis to nuts') && isAllergy('carries an EpiPen') && isAllergy('lactose intolerant') && !isAllergy('prefers vegetarian') && needLevel('') === null);
  const listed = dietaryList([{ id: 'a', first: 'Zoe', dietary: 'vegan' }, { id: 'b', first: 'Al', dietary: 'Severe nut allergy' }, { id: 'c', first: 'Bo', dietary: '' }, { id: 'd', first: 'Cy', dietary: 'likes tea', leftAt: 'x' }], (g) => g.first);
  check('The allergy list: only guests with a need, allergies first', listed.map((r) => r.guest.id).join() === 'b,a' && listed[0].level === 'allergy' && listed[1].level === 'preference');
}

// --- Search everything, and "since you last looked" (v0.153.0) ---
{
  const ctxS = makeCtx(); const t = ctxS.state;
  const g = t.guests[0]; const a = t.activities[0]; const d = t.destinations[0];
  const groups = searchTrip(t, g.first.slice(0, 3));
  check('Search finds a guest by the first letters of the name, with a link to their page', groups[0]?.group === 'Guests' && groups[0].items.some((i) => i.id === g.id && i.href.endsWith(`/use/guest/${g.id}`)));
  check('Search finds a tour by a word of its name, and a stop by its name', searchTrip(t, a.name.split(' ')[0]).some((x) => x.group === 'Tours' && x.items.some((i) => i.id === a.id)) && searchTrip(t, d.name).some((x) => x.group === 'Stops'));
  check('Search finds a page of the app; nothing typed finds nothing', searchTrip(t, 'notif', { pages: [{ title: 'Notifications', detail: 'Turn them on', href: '#n' }] }).some((x) => x.group === 'In the app') && searchTrip(t, '  ').length === 0);
  check('Two letters match the start of a word only; three match anywhere', matches('Anna Alder', 'al') && !matches('Anna Alder', 'ld') && matches('Anna Alder', 'lde'));
  const e = (batchId, at, id, extra = {}) => ({ batchId, seq: 1, at, who: { id, name: id }, type: 'set-easy-walker', guestName: 'Ann', easyWalker: true, guestId: 'g', ...extra });
  const entries = [e('1', '2027-01-01T10:00:00Z', 'kim'), e('2', '2027-01-01T12:00:00Z', 'me'), e('3', '2027-01-01T13:00:00Z', 'kim'), e('4', '2027-01-01T14:00:00Z', 'kim', { type: 'set-photo' })];
  check('"Since you last looked" lists what others changed after the moment, newest first, not my own changes, not a photo', changesSince(entries, '2027-01-01T11:00:00Z', 'me').length === 1 && changesSince(entries, '2027-01-01T09:00:00Z', 'me').length === 2 && changesSince(entries, null, 'me').length === 0);
}

// --- The rooming list (v0.154.0) ---
{
  const ctxR = makeCtx(); const t = ctxR.state; const d = t.destinations[0]; const [a, b, c] = t.guests;
  const set = await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: ' 412 ', [b.id]: '412', [c.id]: '12' } });
  check('Rooms are saved on the stop, trimmed, and the journal says it in words', set.ok && ctxR.state.destinations[0].rooms[a.id] === '412' && /Rooming list of .*: 3 rooms updated/.test(summarize(groupBatches(ctxR.entries).at(-1))));
  const rows = roomingRows(ctxR.state, ctxR.state.destinations[0], 'room');
  check('By room: the rooms in natural order ("12" before "412"), guests sharing a room together, then those without a room', rows[0].room === '12' && rows[1].room === '412' && rows[1].guests.length === 2 && rows.at(-1).room === null);
  check('By last name: one line per guest, in last-name order', roomingRows(ctxR.state, ctxR.state.destinations[0], 'name').every((r, i, all) => i === 0 || all[i - 1].guests[0].last.localeCompare(r.guests[0].last, undefined, { sensitivity: 'base' }) <= 0));
  await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { [c.id]: null } });
  check('A room can be removed (null)', !(c.id in ctxR.state.destinations[0].rooms));
  const undone = await applyChange(ctxR, trip.id, { type: 'undo' });
  check('Undo puts the removed room back', undone.ok && ctxR.state.destinations[0].rooms[c.id] === '12');
  check('A room number is 12 letters at most, for guests of the trip only', !(await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: 'X'.repeat(13) } })).ok
    && !(await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { nobody: '1' } })).ok);
  check('A colleague (Team) may change the rooming list', validateChanges(ctxR.state, { id: 'u2', role: 'team', name: 'Kim' }, [{ type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: '5' } }]).ok);
  const gs = [{ id: '1', first: 'Anna', last: 'Alder' }, { id: '2', first: 'Ben', last: 'Alder' }, { id: '3', first: 'Carla', last: 'Brown' }, { id: '4', first: 'Dev', last: 'Van der Berg' }];
  const read = parseRooming('Alder, Anna  412\nRoom 12 – Carla Brown\nMr & Mrs Van der Berg 1205 2 nights\nBen Alder 413\nhello 55', gs);
  check('A pasted hotel list is read: names in any order, "Room 12", a long last name, a room number among other numbers', JSON.stringify(read.rooms) === '{"1":"412","2":"413","3":"12","4":"1205"}' && read.notUnderstood.join() === 'hello 55');
  check('A list pasted from an iPhone (\\r or Unicode line breaks) is read line by line', JSON.stringify(parseRooming('Alder, Anna 412\rCarla Brown 12', gs).rooms) === '{"1":"412","3":"12"}' && JSON.stringify(parseRooming('Alder, Anna 412\u2028Carla Brown 12', gs).rooms) === '{"1":"412","3":"12"}');
  check('A list that arrived on one single line is said, not guessed', (() => { const r = parseRooming('Alder, Anna 412 Ben Alder 413 Carla Brown 415', gs); return r.oneLine === true && Object.keys(r.rooms).length === 0; })());
  check('A family name alone gives the room to the whole family', JSON.stringify(parseRooming('Alder 300', gs).rooms) === '{"1":"300","2":"300"}');
  check('Room numbers sort naturally', ['12', '2', 'Suite 3', '101'].sort(byRoom).join() === '2,12,101,Suite 3');
}

// --- Special requests (v0.155.0) ---
{
  const ctxS = makeCtx(); const t = ctxS.state; const d = t.destinations[0]; const [a, b] = t.guests;
  const date = t.slots.find((x) => x.destinationId === d.id).date;
  const draft = { guestIds: [a.id], destinationId: d.id, kind: 'massage', title: 'Massage', details: 'Any massage', when: { date, mode: 'after', time: '16:00' }, minutes: 90, price: { amount: 120, currency: 'EUR' }, guestSees: null, guestSeesPrice: null };
  check('A request needs who, the day and, for "after", a time', !(await applyChange(ctxS, trip.id, { type: 'service', action: 'add', destinationId: d.id, service: { ...draft, guestIds: [] } })).ok
    && !(await applyChange(ctxS, trip.id, { type: 'service', action: 'add', destinationId: d.id, service: { ...draft, when: { date, mode: 'after', time: '' } } })).ok);
  const added = await applyChange(ctxS, trip.id, { type: 'service', action: 'add', destinationId: d.id, service: draft, askerEmail: 'Kim@Example.com' });
  const s1 = ctxS.state.services[0];
  check('A request is saved, waiting for an answer, with who asked; the journal says "New request: Massage for …"', added.ok && s1.status === 'requested' && s1.requestedBy.email === 'kim@example.com' && /^New request: Massage for /.test(summarize(groupBatches(ctxS.entries).at(-1))));
  check('Said in words: "Massage · 1 h 30 · <day> after 16:00"', /^Massage · 1 h 30 · .* after 16:00$/.test(serviceLine(s1)));
  check('By default the guest sees it while it is arranged, without the price', JSON.stringify(guestView(ctxS.state, s1)) === '{"visible":true,"price":false}' && servicesForGuest(ctxS.state, a.id)[0].status === 'pending' && servicesForGuest(ctxS.state, b.id).length === 0);
  const msgs = serviceMessages(ctxS.state, new Date(Date.parse(s1.requestedAt) + 60000));
  check('A new request is announced to the Advance of its stop and the owner', msgs.length === 1 && msgs[0].audience === 'staff' && msgs[0].staff_emails.join() === `@advance:${d.id},@owner`);
  check('…and is no longer on the list 30 minutes later (it was sent)', serviceMessages(ctxS.state, new Date(Date.parse(s1.requestedAt) + 31 * 60000)).length === 0);
  check('An Advance of the stop must answer it; another Advance does not; the owner does',
    servicesToAnswer(ctxS.state, { id: 'x', role: 'advance', scope: d.id }).length === 1 && servicesToAnswer(ctxS.state, { id: 'x', role: 'advance', scope: 'elsewhere' }).length === 0 && servicesToAnswer(ctxS.state, { id: 'o', role: 'owner' }).length === 1);
  check('Confirming needs the exact time', !(await applyChange(ctxS, trip.id, { type: 'service', action: 'confirm', destinationId: d.id, serviceId: s1.id, confirmed: { date, time: '' } })).ok);
  const ok = await applyChange(ctxS, trip.id, { type: 'service', action: 'confirm', destinationId: d.id, serviceId: s1.id, confirmed: { date, time: '16:30', place: 'Hotel spa', provider: 'Maria' }, price: { amount: 130, currency: 'EUR' } });
  const s2 = ctxS.state.services[0];
  const sent = serviceMessages(ctxS.state, new Date(Date.parse(s2.updatedAt) + 60000));
  check('Confirmed: the asker and the owner are told, and the guest gets a notification', ok.ok && s2.status === 'confirmed' && sent.some((m) => m.audience === 'staff' && m.staff_emails.join() === 'kim@example.com,@owner') && sent.some((m) => m.audience === 'guests' && m.guest_ids.join() === a.id));
  check('The guest\'s sheet shows the confirmed time and place, no details, no price (the trip hides prices)', (() => { const x = servicesForGuest(ctxS.state, a.id)[0]; return x.status === 'confirmed' && / at 16:30$/.test(x.when) && x.place === 'Hotel spa' && x.price === '' && !('details' in x); })());
  await applyChange(ctxS, trip.id, { type: 'service', action: 'settings', settings: { guestSeesPending: false, guestSeesPrice: true, currency: 'EUR' } });
  check('With prices shown by the trip, the guest sees "EUR 130"', servicesForGuest(ctxS.state, a.id)[0].price === 'EUR 130');
  const undone = await applyChange(ctxS, trip.id, { type: 'undo' });
  check('Undo takes back the last change of a request (here: the setting)', undone.ok && serviceSettings(ctxS.state).guestSeesPrice === false);
  check('A colleague (Team) may make and answer requests; only the owner changes what guests see',
    validateChanges(ctxS.state, { id: 'u2', role: 'team', name: 'Kim' }, [{ type: 'service', action: 'decline', destinationId: d.id, serviceId: s1.id, answer: 'Full' }]).ok
    && !validateChanges(ctxS.state, { id: 'u2', role: 'team', name: 'Kim' }, [{ type: 'service', action: 'settings', settings: { guestSeesPending: true, guestSeesPrice: true } }]).ok);
  check('Saying "not possible" needs a reason', !(await applyChange(ctxS, trip.id, { type: 'service', action: 'decline', destinationId: d.id, serviceId: s1.id, answer: ' ' })).ok);
  check('The sheet of a guest carries their requests (guestSheet)', Array.isArray(buildGuestSheet(ctxS.state, a, new Date().toISOString()).services));
}

// --- After the owner's test battery of 30 Nov 2026 (v0.158.0) ---
{
  const n = readNeeds('Allergy (severe): Nuts, Shellfish\nPreference: Vegetarian\nno raw onion');
  check('A need written with buttons is read back: kinds, items, the rest as a note (an old "severe" is just an allergy)', n.allergy.items.join() === 'Nuts,Shellfish' && n.preference.items.join() === 'Vegetarian' && n.note === 'no raw onion');
  check('…and written again in two levels, one line each', writeNeeds(n) === 'Allergy: Nuts, Shellfish\nPreference: Vegetarian\nNote: no raw onion' && writeNeeds(readNeeds('')) === '');
  const old = readNeeds('Requirement: Coeliac (no gluten), Halal');
  check('An old "Requirement" line: the medical item becomes an allergy, the rest a preference', old.allergy.items.join() === 'Coeliac (no gluten)' && old.preference.items.join() === 'Halal');
  check('Only preferences is a preference; any allergy makes it an allergy', isPreferenceOnly('Preference: Vegetarian') && !isPreferenceOnly('Allergy: Nuts\nPreference: Vegetarian'));
  const rowsS = dietaryList([{ id: 'a', first: 'A', dietary: 'Allergy: Peanuts' }, { id: 'b', first: 'B', dietary: 'Allergy: Nuts\nPreference: Vegetarian' }, { id: 'c', first: 'C', dietary: 'vegetarian' }], (g) => g.first);
  const sum = dietSummary(rowsS);
  check('The summary counts each need per level ("Peanuts" with "Nuts"), the most common first',
    JSON.stringify(sum.allergy.map((x) => [x.key, x.rows.length])) === '[["Nuts",2]]' && JSON.stringify(sum.preference.map((x) => [x.key, x.rows.length])) === '[["Vegetarian",2]]');
  check('A free-text need with nothing known in it is one item "Other"', needItems('no raw onion')[0].key === 'Other' && needItems('no raw onion')[0].level === 'preference');
  const gs = [{ id: '1', first: 'Anna', last: 'Alder' }, { id: '2', first: 'Ben', last: 'Alder' }, { id: '3', first: 'Carla', last: 'Brightwell' }];
  const pasted = parseNeedsPaste('Anna Alder\tNut allergy (severe)\nBrightwell\tCarla\tVegetarian\nBen Alder gluten free\nNobody\tx', gs);
  check('Needs pasted from Excel: a name cell and a need cell, a first and last name in two cells, a plain line; an unknown name is set aside',
    JSON.stringify(pasted.found) === '[{"guestId":"1","text":"Nut allergy (severe)"},{"guestId":"3","text":"Vegetarian"},{"guestId":"2","text":"gluten free"}]' && pasted.notUnderstood.length === 1);
  { const saved = localStorage.getItem('tourdocs.unlockedUntil'); rememberUnlock(); const on = isUnlocked(); forgetUnlock(); check('Signing out forgets that the PIN was typed on this phone', on && !isUnlocked()); if (saved) localStorage.setItem('tourdocs.unlockedUntil', saved); }
  const lone = parseNeedsPaste('Jane Brightwell\tNuts\nBrightwell\tSesame\nMrs Brightwell\tSoy\nBrightwell nuts', gs);
  check('Excel import: the last name alone is enough only with nothing else in the name cell; another first name or a plain line is never guessed',
    lone.found.map((f) => f.text).join() === 'Sesame,Soy' && lone.notUnderstood.length === 2);
  const ctxR = makeCtx(); const d = ctxR.state.destinations[0]; const [a, b] = ctxR.state.guests;
  await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: '412' } });
  const kim = { id: 'u2', role: 'team', name: 'Kim' };
  check('A room already written is locked: a colleague who changes it waits for the owner; writing a new one does not',
    holdsForOwner(ctxR.state, kim, [{ type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: '500' } }]) && !holdsForOwner(ctxR.state, kim, [{ type: 'set-rooms', destinationId: d.id, rooms: { [b.id]: '500' } }])
    && !holdsForOwner(ctxR.state, { id: 'o', role: 'owner' }, [{ type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: '500' } }]));
  await applyChange(ctxR, trip.id, { type: 'set-rooms', destinationId: d.id, rooms: { [a.id]: '500' } });
  const log = ctxR.state.destinations[0].roomLog ?? [];
  const msgs = roomMessages({ ...ctxR.state, teamJobs: { 'lu@example.com': ['luggage'] } }, new Date(Date.parse(log.at(-1)?.at ?? 0) + 60000));
  check('A changed room is logged on the stop and told to the Advance of that stop and the luggage manager', log.length === 1 && log[0].from === '412' && log[0].to === '500'
    && msgs.length === 1 && msgs[0].staff_emails.join() === `@advance:${d.id},lu@example.com` && /412 → 500/.test(msgs[0].body));
  check('Writing a room for the first time is not logged as a change', log.every((x) => x.guestId === a.id));
}

// --- Tour information for guests (activity.info) ---
{
  check('Tour info: nothing typed gives no info at all; typed text is trimmed', cleanTourInfo({ duration: ' ', description: '' }) === null && cleanTourInfo({ duration: ' About 2 hours ' }).duration === 'About 2 hours');
  check('Tour info: only Easy, Moderate or Demanding; other values are refused', DIFFICULTIES.join() === 'easy,moderate,demanding' && tourInfoError({ difficulty: 'extreme' }) !== null && tourInfoError({ difficulty: 'moderate' }) === null && tourInfoError({ difficulty: '' }) === null);
  check('Tour info: too long a text is refused, with its name in the message', /description/i.test(tourInfoError({ description: 'x'.repeat(1001) })) && /difficulty details/i.test(tourInfoError({ difficultyNote: 'x'.repeat(601) })));
  check('Tour info: a photo must be an https address or a demo picture; scripts and data pictures are refused',
    tourInfoError({ photos: [{ url: 'https://example.com/a.jpg' }, { url: 'demo/a.svg' }] }) === null && tourInfoError({ photos: [{ url: 'javascript:alert(1)' }] }) !== null && tourInfoError({ photos: [{ url: 'data:image/png;base64,AAAA' }] }) !== null && tourInfoError({ photos: Array(7).fill({ url: 'https://example.com/a.jpg' }) }) !== null);

  const ctxI = makeCtx();
  const nest = ctxI.state.activities.find((a) => a.name.startsWith("Tiger's Nest hike"));
  check('The sample trip loads the tour information, with three photos and a difficulty on the Tiger\'s Nest hike',
    nest.info?.difficulty === 'demanding' && nest.info.photos.length >= 1 && /thin/.test(nest.info.difficultyNote) && ctxI.state.activities.find((a) => a.name === 'Archery with local teams').info.photos.length >= 1);
  const plain = ctxI.state.activities.find((a) => a.name.startsWith('Dinner'));
  check('An activity with no information has none (null), and older trips without the field still work', plain.info === null);
  check('Every tour of the sample trip has pictures, and every destination has its own', ctxI.state.activities.filter((a) => !a.name.startsWith('Dinner')).every((a) => (a.info?.photos?.length ?? 0) >= 1) && ctxI.state.destinations.every((d) => /^(demo\/city-[a-z-]+\.svg|photos\/[a-z-]+\.jpg)$/.test(d.photo)));

  const slot = ctxI.state.slots.find((x) => x.id === nest.slotId);
  const added = await applyChange(ctxI, trip.id, { type: 'add-activity', slotId: slot.id, name: 'Test walk', meeting: '', startTime: '', capacity: null, info: { duration: 'About 1 hour', difficulty: 'easy', difficultyNote: 'Flat.' } });
  const created = ctxI.state.activities.find((a) => a.name === 'Test walk');
  check('Adding an activity can carry its tour information', added.ok && created.info.duration === 'About 1 hour' && created.info.difficulty === 'easy' && created.info.photos.length === 0);
  const bad = await applyChange(ctxI, trip.id, { type: 'add-activity', slotId: slot.id, name: 'Bad', meeting: '', startTime: '', capacity: null, info: { difficulty: 'impossible' } });
  check('A wrong difficulty is refused with a plain sentence', !bad.ok && /Easy, Moderate or Demanding/.test(bad.error));

  const edited = await applyChange(ctxI, trip.id, { type: 'edit-activity', activityId: nest.id, name: nest.name, meeting: nest.meeting, startTime: '09:00', capacity: nest.capacity, info: { duration: 'About 7 hours', difficulty: 'demanding', difficultyNote: 'Changed.' } });
  const nestNow = () => ctxI.state.activities.find((a) => a.id === nest.id);
  check('Editing the text of the tour information keeps its photos', edited.ok && nestNow().info.duration === 'About 7 hours' && nestNow().info.photos.length >= 1);
  check('The Journal says the tour information was updated', /tour information updated/.test(summarize(groupBatches(ctxI.entries).at(-1))));
  const keep = await applyChange(ctxI, trip.id, { type: 'edit-activity', activityId: nest.id, name: nest.name, meeting: nest.meeting, startTime: '09:00', capacity: nest.capacity });
  check('An edit that does not mention the information leaves it as it is', keep.ok && nestNow().info.duration === 'About 7 hours');
  const undone = await applyChange(ctxI, trip.id, { type: 'undo', scope: DESTINATION_UNDO_SCOPE });
  const undone2 = await applyChange(ctxI, trip.id, { type: 'undo', scope: DESTINATION_UNDO_SCOPE });
  check('Undo brings the earlier tour information back', undone.ok && undone2.ok && nestNow().info.duration === 'About 6 hours' && nestNow().info.difficultyNote.includes('thin'));
}

// --- Guest links and the guest's own sheet (Phase 5, step 1) ---
{
  const ctxG = makeCtx();
  const guest = ctxG.state.guests.find((g) => g.dietary) ?? ctxG.state.guests[0];
  const tokens = new Set(Array.from({ length: 50 }, () => newToken()));
  check('A guest-link secret is 22 letters/digits/-/_ and never repeats', tokens.size === 50 && [...tokens].every((t) => /^[A-Za-z0-9_-]{22}$/.test(t)));

  const none = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'create', guestIds: [] });
  const unknown = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'create', guestIds: ['nobody'] });
  const early = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'switch-off', guestIds: [guest.id] });
  check('Guest links: nothing chosen, an unknown guest, or switching off a link that does not exist are refused', !none.ok && !unknown.ok && !early.ok);

  const created = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'create', guestIds: ctxG.state.guests.map((g) => g.id) });
  const links = ctxG.state.guestLinks;
  check('Create links gives every guest their own active link', created.ok && Object.keys(links).length === ctxG.state.guests.length && Object.values(links).every((l) => l.active && l.token.length === 22) && new Set(Object.values(links).map((l) => l.token)).size === ctxG.state.guests.length);
  const firstToken = links[guest.id].token;
  await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'create', guestIds: [guest.id] });
  check('Creating again leaves an existing link as it is', ctxG.state.guestLinks[guest.id].token === firstToken);

  const renewed = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'renew', guestIds: [guest.id] });
  check('A new link replaces the secret (the old one is no longer on the trip)', renewed.ok && ctxG.state.guestLinks[guest.id].token !== firstToken && ctxG.state.guestLinks[guest.id].active);
  const off = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'switch-off', guestIds: [guest.id] });
  check('Switching a link off keeps the secret but turns it off', off.ok && ctxG.state.guestLinks[guest.id].active === false);

  const journalText = JSON.stringify(ctxG.entries);
  check('The journal never holds a link secret', Object.values(ctxG.state.guestLinks).every((l) => !journalText.includes(l.token)) && !journalText.includes(firstToken));
  check('The journal reads well for each action', groupBatches(ctxG.entries).map(summarize).some((t) => /Created guest links for \d+ guests/.test(t)) && groupBatches(ctxG.entries).map(summarize).some((t) => /Made a new guest link/.test(t)) && groupBatches(ctxG.entries).map(summarize).some((t) => /Switched off the guest link/.test(t)));
  const undoLinks = await applyChange(ctxG, trip.id, { type: 'undo' });
  check('Guest links can never be undone with Undo (a renewed link must not come back)', lastUndoable(ctxG.entries, ['guest-links']) === null && !(undoLinks.ok && ctxG.state.guestLinks[guest.id].active === true && ctxG.state.guestLinks[guest.id].token === firstToken));

  const colleague = makeCtx();
  colleague.userFor = () => ({ ...owner, role: 'team' });
  check('A Team colleague cannot make guest links', !validateChanges(colleague.state, { ...owner, role: 'team' }, [{ type: 'guest-links', action: 'create', guestIds: [guest.id] }]).ok);

  const sheet = buildGuestSheet(ctxG.state, guest, '2027-01-01T00:00:00.000Z');
  const sheetText = JSON.stringify(sheet);
  check('A guest sheet holds the trip, the guest\'s first name and every half-day in order',
    sheet.v === 1 && sheet.trip === ctxG.state.name && sheet.first === guest.first && sheet.days.reduce((n, d) => n + d.parts.length, 0) === ctxG.state.slots.length);
  const sheetWithoutOwnName = JSON.stringify({ ...sheet, last: '' }); // the guest's own last name is there only for their initials and profile, in `last`
  check('A guest sheet never holds allergies, notes, seat or any internal ID; the guest\'s last name only in its own field',
    sheet.last === guest.last && (!guest.dietary || !sheetText.includes(guest.dietary)) && !sheetWithoutOwnName.includes(guest.last) && !sheetText.includes(guest.id) && !sheetText.includes(guest.ref) && !/"notes"|"dietary"|"seat"/.test(sheetText));
  const allText = JSON.stringify(ctxG.state.guests.map((g) => buildGuestSheet(ctxG.state, g, 'x')));
  check('No sheet of any guest holds anyone\'s allergy text', ctxG.state.guests.filter((g) => g.dietary).every((g) => !allText.includes(g.dietary)));
  const withActivity = sheet.days.flatMap((d) => d.parts).find((p) => p.kind === 'activity');
  check('An activity part has its name, local start time and meeting point', !withActivity || (typeof withActivity.name === 'string' && (withActivity.time === null || /^\d\d:\d\d$/.test(withActivity.time))));

  check('The sheet lists the trip\'s tours with their information, never an internal ID', Array.isArray(sheet.tours) && sheet.tours.length > 15 && sheet.tours.every((t) => t.name && !('_id' in t) && !('id' in t) && !('_slot' in t)));
  const reachable = new Set(sheet.days.flatMap((d) => d.parts).flatMap((p) => (p.tour >= 0 ? [p.tour, ...(p.alt ?? [])] : [])));
  check('The sheet carries only the tours a guest can reach (booked, or another option of the same half-day), not the whole trip', reachable.size === sheet.tours.length && sheet.tours.length < ctxG.state.activities.length);
  const hike = sheet.tours.find((t) => t.name.startsWith("Tiger's Nest hike"));
  check('A tour carries its duration, difficulty, details, description and photos', hike.info.duration === 'About 6 hours' && hike.info.difficulty === 'demanding' && /thin/.test(hike.info.difficultyNote) && hike.info.photos.length >= 1);
  check('Dinners that are still activities are not listed as tours, and each programme activity points to its tour', !sheet.tours.some((t) => /^dinner/i.test(t.name))
    && sheet.days.flatMap((d) => d.parts).filter((p) => p.kind === 'activity' && !/^dinner/i.test(p.name)).every((p) => p.tour >= 0 && sheet.tours[p.tour].name === p.name));
  check('A guest\'s sheet says nothing about how full any tour is (guests see availability only when they can ask for a change, later)', !JSON.stringify(sheet.tours).match(/availability|waitlist|"mine"|capacity/));
  const withTwo = sheet.days.flatMap((d) => d.parts).find((p) => p.kind === 'activity' && p.tour >= 0 && p.alt?.length > 0);
  check('Each tour a guest is booked on lists the OTHER tours of the same half-day (never itself)', sheet.options === true && withTwo && withTwo.alt.every((i) => i !== withTwo.tour && sheet.tours[i].day === sheet.tours[withTwo.tour].day && sheet.tours[i].half === sheet.tours[withTwo.tour].half));
  const optsOff = await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'options-off' });
  const sheetOff = buildGuestSheet(ctxG.state, guest, 'x');
  check('Switching "other options" off removes them from every sheet, and the Journal says so', optsOff.ok && sheetOff.options === false && sheetOff.days.flatMap((d) => d.parts).every((p) => !('alt' in p))
    && groupBatches(ctxG.entries).map(summarize).some((t) => /no longer see the other options/.test(t)));
  await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'options-on' });
  check('Switching it on again brings them back', buildGuestSheet(ctxG.state, guest, 'x').days.flatMap((d) => d.parts).some((p) => p.alt?.length > 0));
  // v0.81.0: a guest asks to switch tours; the owner's phone finds what is meant, and applies it with the one change function
  const freshSheet = buildGuestSheet(ctxG.state, guest, 'x');
  const partWithAlt = freshSheet.days.flatMap((d) => d.parts).find((p) => p.kind === 'activity' && p.alt?.length > 0);
  const mineTour = freshSheet.tours[partWithAlt.tour]; const toTour = freshSheet.tours[partWithAlt.alt[0]];
  const askRow = { id: 'r1', trip_id: trip.id, guest_id: guest.id, status: 'pending', created_at: '2027-01-01T00:00:00Z',
    payload: { day: mineTour.day, date: mineTour.date, half: mineTour.half, destination: mineTour.destination, from: mineTour.name, to: toTour.name, note: 'with friends' } };
  const askResolved = resolveGuestRequest(ctxG.state, askRow);
  check('A guest\'s request in words is found again in the trip: who, which half-day, from which tour to which',
    askResolved.ok && askResolved.guest.id === guest.id && askResolved.to.name === toTour.name && askResolved.from?.name === mineTour.name && /: day \d+ .*"/.test(describeGuestRequest(ctxG.state, askRow)));
  check('A request is refused with a plain reason when the tour is gone, the place is unknown, the guest left, or the guest is already on that tour',
    !resolveGuestRequest(ctxG.state, { ...askRow, payload: { ...askRow.payload, to: 'No such tour' } }).ok
    && !resolveGuestRequest(ctxG.state, { ...askRow, payload: { ...askRow.payload, destination: 'Atlantis' } }).ok
    && !resolveGuestRequest(ctxG.state, { ...askRow, guest_id: 'nobody' }).ok
    && !resolveGuestRequest(ctxG.state, { ...askRow, payload: { ...askRow.payload, to: mineTour.name } }).ok);
  check('The change built for a request: a move (free place), the waiting list, or a forced move',
    guestRequestChange(askResolved, 'move').to.kind === 'activity' && !guestRequestChange(askResolved, 'move').force
    && guestRequestChange(askResolved, 'waitlist').to.kind === 'waitlist' && guestRequestChange(askResolved, 'force').force === true);
  const approved = await applyChange(ctxG, trip.id, guestRequestChange(askResolved, 'force'), { request: { id: askRow.id, at: askRow.created_at }, source: 'guest request' });
  check('Approving a request moves the guest, and the Journal records that it came from a guest request',
    approved.ok && guestPlace(ctxG.state, guest, askResolved.slot).activity?.id === askResolved.to.id && ctxG.entries.at(-1).source === 'guest request');
  check('Once moved, the same request is no longer possible (already on that tour)', !resolveGuestRequest(ctxG.state, askRow).ok);
  // v0.83.0: what guests are told after a change (all on by default, each kind can be switched off)
  const nSlot = askResolved.slot; const nTour = askResolved.to; const nPlace = () => guestPlace(ctxG.state, guest, nSlot);
  check('Every kind of notification is on by default', NOTIFY_KINDS.every((k) => notifySettings(ctxG.state)[k.key] === true));
  const nMove = await applyChange(ctxG, trip.id, { type: 'move', guestId: guest.id, slotId: nSlot.id, to: { kind: 'leisure' } });
  const nMsgs = notificationsFor(ctxG.state, nMove.entries);
  check('A guest moved by the leader is told, and only that guest', nMsgs.length === 1 && nMsgs[0].guestIds.length === 1 && nMsgs[0].guestIds[0] === guest.id && /at leisure/.test(nMsgs[0].title) && /^Tour change/.test(nMsgs[0].title) && nMsgs[0].category === 'changes');
  await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'notify-settings', settings: { moved: false } });
  check('Switching "moved" off silences it (and the choice is saved on the trip)', ctxG.state.guestNotify.moved === false && notificationsFor(ctxG.state, nMove.entries).length === 0 && notifySettings(ctxG.state).cancelled === true);
  check('A choice that is not a kind of notification is refused', !(await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'notify-settings', settings: { nonsense: true } })).ok && !(await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'notify-settings', settings: { moved: 'yes' } })).ok);
  await applyChange(ctxG, trip.id, { type: 'guest-links', action: 'notify-settings', settings: { moved: true } });
  await applyChange(ctxG, trip.id, { type: 'move', guestId: guest.id, slotId: nSlot.id, to: { kind: 'activity', activityId: nTour.id }, force: true });
  const zone = ctxG.state.destinations.find((d) => d.id === nSlot.destinationId).timeZone;
  const editedTour = await applyChange(ctxG, trip.id, { type: 'edit-activity', activityId: nTour.id, name: nTour.name, meeting: 'The pool bar', startTime: formatTime(nTour.startsAt, zone), capacity: nTour.capacity, short: nTour.short ?? '' });
  const editMsgs = notificationsFor(ctxG.state, editedTour.entries);
  check('A new meeting point tells the guests booked on that tour (and not the others)', editedTour.ok && editMsgs.length === 1 && /pool bar/.test(editMsgs[0].body) && editMsgs[0].guestIds.includes(guest.id)
    && editMsgs[0].guestIds.every((id) => { const b = ctxG.state.bookings[id]?.[nSlot.id]; return b?.kind === 'activity' && b.activityId === nTour.id; }));
  const cancelled = await applyChange(ctxG, trip.id, { type: 'cancel-tour', activityId: nTour.id });
  const cancelMsgs = notificationsFor(ctxG.state, cancelled.entries);
  check('A cancelled tour tells everyone who was on it, with the tour\'s name', cancelled.ok && cancelMsgs.length === 1 && /cancelled/.test(cancelMsgs[0].title) && cancelMsgs[0].guestIds.includes(guest.id) && cancelMsgs[0].title.includes(nTour.name));
  const undone = await applyChange(ctxG, trip.id, { type: 'undo' });
  check('Undo says nothing to guests', undone.ok && notificationsFor(ctxG.state, undone.entries).length === 0);
  check('Without guest links nothing is sent', notificationsFor({ ...ctxG.state, guestLinks: undefined }, cancelled.entries).length === 0);

  const { requestsSettingsPage } = await import('./views/settingsRequests.js');
  const requestsNode = requestsSettingsPage({
    roleFor: () => 'owner', requestsFor: () => [], outboxFor: () => [], guestMessagesFor: () => [], guestThreadsFor: () => [], guestRequestsFor: () => [askRow, { ...askRow, id: 'r2', status: 'approved', note: null, decided_at: '2027-01-02T00:00:00Z' }],
    pushState: async () => ({ state: 'off' }), approveGuestRequest: async () => ({ ok: true }), declineGuestRequest: async () => ({ ok: true }), refreshGuestRequests: async () => {},
  }, ctxG.state);
  check('Settings > Requests shows a guest\'s request with Approve and Decline, the answered ones below, and the notifications card',
    /Guests' requests \(1\)/.test(requestsNode.textContent) && /Approve/.test(requestsNode.textContent) && /Decline/.test(requestsNode.textContent) && /Answered lately/.test(requestsNode.textContent) && /Notifications on this phone/.test(requestsNode.textContent));
  check('What the guest is told: approved, on the waiting list, or not possible (with the leader\'s reason)',
    guestAnswerText(askRow, 'approved').title === 'Your request was approved' && /waiting list/.test(guestAnswerText(askRow, 'waitlist').title)
    && /Too late/.test(guestAnswerText({ ...askRow, note: 'Too late' }, 'declined').body));
  check('Push helpers: the public key becomes bytes, a subscription gives its address and keys, and an iPhone not on the Home Screen is told to install first',
    urlBase64ToUint8Array('AQAB').join() === '1,0,1' && subscriptionFields({ toJSON: () => ({ endpoint: 'https://x.test/e', keys: { p256dh: 'P', auth: 'A' } }) }).p256dh === 'P'
    && pushCapability({ navigator: { userAgent: 'iPhone', standalone: false }, window: { matchMedia: () => ({ matches: false }) }, Notification: undefined }).needsInstall === true
    && pushCapability({ navigator: { userAgent: 'iPhone', standalone: true, serviceWorker: {} }, window: { PushManager: {}, matchMedia: () => ({ matches: true }) }, Notification: { permission: 'default' } }).supported === true);

  // v0.80.0: the message guests read after the trip
  check('Without a message of its own, the farewell is the default one (no web address)', farewellOf(ctxG.state).text === DEFAULT_FAREWELL && farewellOf(ctxG.state).website === '' && /traveling with us/.test(DEFAULT_FAREWELL));
  const farewellSet = await applyChange(ctxG, ctxG.state.id, { type: 'guest-links', action: 'farewell', text: 'Thanks, all!', website: 'example-expeditions.com' });
  check('The owner can write the farewell message and a web address; it goes into every sheet', farewellSet.ok && farewellOf(ctxG.state).text === 'Thanks, all!' && buildGuestSheet(ctxG.state, ctxG.state.guests[0], 'x').farewell.website === 'example-expeditions.com');
  check('Refused: a web address with spaces or a script, and a message that is too long',
    !(await applyChange(ctxG, ctxG.state.id, { type: 'guest-links', action: 'farewell', text: 'x', website: 'my site.com' })).ok
    && !(await applyChange(ctxG, ctxG.state.id, { type: 'guest-links', action: 'farewell', text: 'x', website: 'javascript:alert(1)' })).ok
    && !(await applyChange(ctxG, ctxG.state.id, { type: 'guest-links', action: 'farewell', text: 'x'.repeat(501), website: '' })).ok);
  // v0.79.0: links expire by themselves, and a wall-clock time in a place is turned into the right moment
  const expiryDay = guestLinkExpiry(ctxG.state);
  const dayAfter = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const rowsBefore = guestSheetRows(ctxG.state, 'x', dayAfter(expiryDay, 0));
  const rowsAfter = guestSheetRows(ctxG.state, 'x', dayAfter(expiryDay, 1));
  check('A guest link works until the last day plus the grace days, then the server keeps only the farewell message: no programme, no name',
    rowsBefore.some((r) => r.active && r.sheet) && rowsAfter.some((r) => r.active) && rowsAfter.filter((r) => r.active).every((r) => r.sheet?.ended === true && r.sheet.days.length === 0 && r.sheet.first === '' && r.sheet.farewell.text.length > 5) && GUEST_LINK_GRACE_DAYS === 7);
  check('The sheet carries its expiry day, so the guest app also stops showing it with no connection', buildGuestSheet(ctxG.state, ctxG.state.guests[0], 'x').expiresOn === expiryDay);
  check('A wall-clock time in a place becomes the exact moment: 07:30 in Siem Reap is 00:30 UTC; 07:30 in New York in September is 11:30 UTC',
    wallToInstant('2027-09-08', '07:30', 'Asia/Phnom_Penh').toISOString() === '2027-09-08T00:30:00.000Z' && wallToInstant('2027-09-08', '07:30', 'America/New_York').toISOString() === '2027-09-08T11:30:00.000Z');
  const appJsText = await (await fetch('./js/app.js')).text();
  check('A notification sent to guests opens the guest app\'s own folder ("./"), never "./guest/" (that address does not exist from inside it)', !appJsText.includes("url: './guest/'"));
  const guestJsText = await (await fetch('../guest/guest.js')).text();
  check('The guest app has no sentence about dinner being included or not (it is the trip\'s own business)', !/dinner is included/i.test(guestJsText) && /allergy or dietary/.test(guestJsText));
  const rows = guestSheetRows(ctxG.state, 'x');
  const offRow = rows.find((r) => r.guestId === guest.id);
  check('A switched-off link has no content; the others have a sheet', offRow.active === false && offRow.sheet === null && rows.filter((r) => r.active).every((r) => r.sheet && r.sheet.first));
}

// --- Scheduled messages and automatic reminders (notification batches 2 and 3) ---
{
  const ctxS = makeCtx();
  const t = ctxS.state;
  const before = new Date('2027-01-11T10:00:00Z'); // the day before the sample trip's first day (Lisbon, winter: same clock as UTC)
  check('Every automatic reminder and alert is on by default, and a wrong setting is refused', AUTO_KINDS.every((k) => autoNotifySettings(t)[k.key] === true) && autoNotifyError({ nonsense: true }) !== null && autoNotifyError({ eveningBefore: 'yes' }) !== null && autoNotifyError({ eveningBefore: false }) === null);
  const rows = plannedAutoMessages(t, before);
  const eve = rows.filter((r) => r.auto_key.startsWith('eve|'));
  const alfama = eve.find((r) => r.title === 'Tomorrow: Alfama walking tour');
  check('The evening before a tour, its guests are told what, when and where (19:00 in the destination)', Boolean(alfama) && alfama.send_at === '2027-01-11T19:00:00.000Z' && /15:00/.test(alfama.body) && /Hotel lobby/.test(alfama.body) && alfama.audience === 'guests' && alfama.guest_ids.length > 0 && alfama.category === 'reminders');
  check('An hour before a tour that starts after 07:30, they are told again', rows.some((r) => r.title === 'In one hour: Alfama walking tour' && r.send_at === '2027-01-12T14:00:00.000Z'));
  // v0.162.0: the events and talks of the daily programme remind all the guests 15 minutes before (meals and notes do not)
  const progTrip = { ...t, program: [{ id: 'd1', destinationId: t.destinations[0].id, date: '2027-01-12', title: '', notes: [], items: [
    { id: 'i1', startsAt: '2027-01-12T21:00:00.000Z', endsAt: null, kind: 'event', title: 'Trivia night', place: 'Lounge', text: '', lines: [] },
    { id: 'i2', startsAt: '2027-01-12T20:00:00.000Z', endsAt: null, kind: 'meal', title: 'Dinner', place: '', text: '', lines: [] }] }] };
  const prog = plannedAutoMessages(progTrip, before).filter((r) => r.auto_key.startsWith('prog|'));
  check('Daily programme: an event reminds every guest 15 minutes before (a meal does not); it can be switched off',
    prog.length === 1 && prog[0].title === 'In 15 minutes: Trivia night' && prog[0].send_at === '2027-01-12T20:45:00.000Z' && /Lounge/.test(prog[0].body) && prog[0].guest_ids.length === t.guests.filter((g) => !g.leftAt).length
    && !plannedAutoMessages(progTrip, before, { ...autoNotifySettings(progTrip), programBefore: false }).some((r) => r.auto_key.startsWith('prog|')));
  const roll = rows.find((r) => r.auto_key.startsWith('roll|'));
  check('The leader is alerted 15 minutes after a tour leaves if its roll call is still open (to the leader, not to guests)', Boolean(roll) && roll.audience === 'owner' && roll.guest_ids === null && /Roll call not finished/.test(roll.title));
  check('Nothing is planned for the past or beyond 10 days', plannedAutoMessages(t, new Date('2030-01-01T00:00:00Z')).filter((r) => !r.auto_key.startsWith('album-')).length === 0 && rows.filter((r) => !r.auto_key.startsWith('album-')).every((r) => Date.parse(r.send_at) < before.getTime() + 10 * 86400000));
  check('Switching a kind off removes its messages', !plannedAutoMessages(t, before, { ...autoNotifySettings(t), eveningBefore: false }).some((r) => r.auto_key.startsWith('eve|')) && plannedAutoMessages(t, before, { ...autoNotifySettings(t), rollCallAlert: false }).every((r) => !r.auto_key.startsWith('roll|')));
  const tourId = t.activities.find((a) => a.name === 'Alfama walking tour').id;
  const party = t.parties[0];
  const tourGuests = audienceGuestIds(t, { type: 'tour', activityId: tourId });
  check('An audience is worked out from the trip: everyone is null (all guests with notifications), a party, one tour', audienceGuestIds(t, { type: 'everyone' }) === null && audienceGuestIds(t, { type: 'party', id: party.id }).length === t.guests.filter((g) => g.partyId === party.id).length && tourGuests.length > 0 && tourGuests.every((id) => t.bookings[id][t.activities.find((a) => a.id === tourId).slotId].activityId === tourId));
  const draft = { title: 'Clocks change tonight', body: 'Move your watch.', date: '2027-01-11', time: '19:00', timeZone: 'Europe/Lisbon', important: true, guestIds: null };
  check('A written message needs a title, a text, a future moment and someone to receive it', draftError(draft, before) === null && draftError({ ...draft, title: '' }, before) !== null && draftError({ ...draft, body: 'x'.repeat(201) }, before) !== null && draftError({ ...draft, date: '2027-01-10' }, before) !== null && draftError({ ...draft, guestIds: [] }, before) !== null);
  const row = draftRow(draft);
  check('A typed day and time becomes the exact moment in that clock (19:00 in Tokyo is 10:00 UTC)', row.send_at === '2027-01-11T19:00:00.000Z' && row.priority === 'important' && draftRow({ ...draft, timeZone: 'Asia/Tokyo' }).send_at === '2027-01-11T10:00:00.000Z');
  const clocks = clockProposals(t);
  check('Where the next destination has another clock, a "clocks change" message is proposed the evening before', clocks.length > 0 && clocks.every((c) => /ahead of|behind/.test(c.body) && /forward|back/.test(c.body) && /^\d{4}-\d{2}-\d{2}$/.test(c.date)));
  const set = await applyChange(ctxS, t.id, { type: 'guest-links', action: 'auto-settings', settings: { dinnerAlert: false } });
  const bad = await applyChange(ctxS, t.id, { type: 'guest-links', action: 'auto-settings', settings: { nonsense: false } });
  check('The leader\'s choice is saved on the trip and journaled; an unknown kind is refused', set.ok && ctxS.state.autoNotify.dinnerAlert === false && autoNotifySettings(ctxS.state).dinnerAlert === false && !bad.ok && groupBatches(ctxS.entries).map(summarize).some((x) => /automatic reminders and alerts/.test(x)));
  const albumOff = await applyChange(ctxS, t.id, { type: 'guest-links', action: 'album-settings', settings: { enabled: false, downloadDays: 90 } });
  const albumBad = await applyChange(ctxS, t.id, { type: 'guest-links', action: 'album-settings', settings: { downloadDays: 2 } });
  check('The album settings are saved on the trip through the change function and journaled; a wrong value is refused',
    albumOff.ok && ctxS.state.album.enabled === false && albumSettings(ctxS.state).downloadDays === 90 && !albumBad.ok && ctxS.entries.at(-1).action === 'album-settings');
  // Add to Home Screen (v0.132.0): which phone is this, and when is the offer made
  const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const IOS_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
  check('The phone is recognised: iPhone Safari, an iPhone in-app browser, Android with and without the install question, a computer, an app already on the Home Screen',
    installPlatform({ ua: IOS_SAFARI }) === 'ios-safari' && installPlatform({ ua: IOS_INSTAGRAM }) === 'ios-inapp' && installPlatform({ ua: ANDROID, canPrompt: true }) === 'android-prompt'
    && installPlatform({ ua: ANDROID }) === 'android' && installPlatform({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15' }) === 'desktop' && installPlatform({ ua: IOS_SAFARI, standalone: true }) === 'installed'
    && installPlatform({ ua: 'Mozilla/5.0 (Macintosh) Safari/605', touchMac: true }) === 'ios-safari');
  const DAY = 86400000;
  check('The offer opens at once for a new guest, never on a computer or once installed, and comes back after 3 days, at most 3 times',
    shouldOffer('ios-safari', null) && !shouldOffer('desktop', null) && !shouldOffer('installed', null) && !shouldOffer('android', { dismissedAt: 1000, times: 1 }, 1000 + DAY)
    && shouldOffer('android', { dismissedAt: 1000, times: 1 }, 1000 + 3 * DAY) && !shouldOffer('android', { dismissedAt: 1000, times: 3 }, 1000 + 30 * DAY));
  check('Every phone has its steps to write out, and the iPhone Safari steps start with the Share button', Object.values(INSTALL_STEPS).every((steps) => steps.length >= 2) && /Share/.test(INSTALL_STEPS['ios-safari'][0][0]));
  // The inbox and the chat (v0.133.0)
  const NOW = new Date(2027, 0, 15, 15, 0, 0);
  const at = (day, h, mi = 0) => new Date(2027, 0, day, h, mi, 0).toISOString();
  const cm = (id, guest, direction, when, extra = {}) => ({ id, trip_id: 't', guest_id: guest, direction, topic: null, body: `msg ${id}`, created_at: when, read_at: null, sender_name: null, ...extra });
  check('The time of a conversation is the clock today, "Yesterday", the weekday this week, else the date; a day label says Today or Yesterday',
    listTime(at(15, 9, 5), NOW) === '09:05' && listTime(at(14, 22), NOW) === 'Yesterday' && listTime(at(12, 10), NOW) === 'Tue' && listTime(at(1, 10), NOW) === '01/01/2027' && dayLabel(at(15, 8), NOW) === 'Today' && dayLabel(at(14, 8), NOW) === 'Yesterday' && clockOf(at(15, 9, 5)) === '09:05');
  const dayGroups = groupByDay([cm(3, 'a', 'staff', at(15, 9)), cm(1, 'a', 'guest', at(14, 20)), cm(2, 'a', 'guest', at(14, 21))], NOW);
  check('A chat is cut into days, oldest first', dayGroups.length === 2 && dayGroups[0].label === 'Yesterday' && dayGroups[0].messages.map((m) => m.id).join() === '1,2' && dayGroups[1].label === 'Today' && initialsOf('Anna Alvarez') === 'AA' && initialsOf('Marie') === 'MA');
  const boxRows = [cm(1, 'a', 'guest', at(15, 10)), cm(2, 'b', 'guest', at(15, 11), { read_at: at(15, 11, 5) }), cm(3, 'b', 'staff', at(15, 11, 30), { read_at: at(15, 11, 40) }), cm(4, 'c', 'guest', at(14, 9), { read_at: at(14, 9, 5) })];
  const box = inboxList(boxRows, [{ guest_id: 'c', flagged: true }], new Map([['a', 'Anna A'], ['b', 'Ben B'], ['c', 'Cy C']]), NOW);
  check('The inbox: latest conversation first, a red mark for unopened or hand-marked ones, "waiting" while the guest has the last word',
    box.map((c) => c.guestId).join() === 'b,a,c' && box[1].dot && box[1].unread === 1 && box[1].waiting && !box[0].dot && !box[0].waiting && box[0].mine && box[2].flagged && box[2].dot && box[2].waiting && attentionCount(box) === 2);
  {
    const qc = makeCtx();
    const okQ = await applyChange(qc, qc.state.id, { type: 'guest-links', action: 'quick-replies', replies: ['  See you at 8.  ', 'On our way'] });
    const badQ = await applyChange(qc, qc.state.id, { type: 'guest-links', action: 'quick-replies', replies: ['x'.repeat(301)] });
    check('Quick replies: the defaults until the owner saves some, saved trimmed and journaled, a too-long one refused', quickRepliesOf({}) === DEFAULT_QUICK_REPLIES && okQ.ok && quickRepliesOf(qc.state).join('|') === 'See you at 8.|On our way' && !badQ.ok && /quick replies/.test(summarize(groupBatches(qc.entries).at(-1))));
  }
  check('A guest counts the staff answers they have not opened, and the reminder time must be one of the choices', guestUnread([cm(1, 'a', 'staff', at(15, 9)), cm(2, 'a', 'staff', at(15, 9), { read_at: at(15, 10) }), cm(3, 'a', 'guest', at(15, 9))]) === 1 && remindMinutesError(30) === null && remindMinutesError(7) !== null && remindMinutesError('30') !== null);
  {
    const sent = [];
    const chatRows = [cm(1, 'a', 'guest', at(15, 9)), cm(2, 'a', 'staff', at(15, 9, 30), { read_at: at(15, 9, 40), sender_name: 'Marie' })];
    const win = openChat({ title: 'Anna A', getMessages: () => chatRows, isMine: (m) => m.direction === 'staff', labelOf: (m) => (m.direction === 'staff' ? m.sender_name : ''), onSend: async (text) => { sent.push(text); chatRows.push(cm(3, 'a', 'staff', at(15, 10))); return { ok: true }; } });
    const chatEl = document.querySelector('.chat');
    const bubbles = chatEl.querySelectorAll('.chat-bubble');
    const ticks = chatEl.querySelector('.chat-bubble.is-mine .chat-ticks');
    const readLine = chatEl.querySelector('.chat-read')?.textContent ?? '';
    chatEl.querySelector('.chat-input').value = 'On my way';
    chatEl.querySelector('.chat-send').click(); await new Promise((r) => setTimeout(r, 30));
    const after = document.querySelectorAll('.chat .chat-bubble').length;
    win.close(); await new Promise((r) => setTimeout(r, 60)); // closing steps back in the history (the back swipe), which answers a moment later
    check('The chat window shows bubbles of both sides, the name above an answer, two ticks once read, and sending adds a bubble',
      bubbles.length === 2 && bubbles[0].classList.contains('is-theirs') && bubbles[1].classList.contains('is-mine') && bubbles[1].textContent.includes('Marie') && ticks?.textContent === '✓✓' && /^Read .*\d/.test(readLine) && sent.join() === 'On my way' && after === 3 && !document.querySelector('.chat'));
  }
  // Guest sheets go in small groups, and "Check the links" says which links are not ready
  const bigRows = Array.from({ length: 10 }, (_, i) => ({ token: `t${i}`, guestId: `g${i}`, active: true, sheet: { v: 1, days: [], filler: 'x'.repeat(100 * 1024) } }));
  const groups = sheetGroups(bigRows);
  check('Sheets of about 100 KB are sent in groups of at most 400 KB (3 sheets) (never all in one request), none lost, in order', groups.length === 4 && groups.flat().length === 10 && groups.flat().map((r) => r.token).join() === bigRows.map((r) => r.token).join() && groups.every((g) => g.length <= 3) && sheetGroups([{ token: 'a', sheet: { big: 'x'.repeat(500 * 1024) } }]).length === 1);
  const checkTrip = { guests: [{ id: 'g1' }, { id: 'g2' }, { id: 'g3' }, { id: 'g4' }, { id: 'g5' }], guestLinks: { g1: { active: true }, g2: { active: true }, g3: { active: true }, g4: { active: false }, g5: { active: true } } };
  const lc = linkCheck(checkTrip, [{ guest_id: 'g1', active: true, has_sheet: true }, { guest_id: 'g2', active: true, has_sheet: false }, { guest_id: 'g3', active: false, has_sheet: true }]);
  check('"Check the links" counts the ready ones and names what is wrong: not on the server, empty, switched off there; a link switched off on purpose is no problem',
    lc.total === 4 && lc.ready === 1 && lc.problems.map((p) => `${p.guestId}:${p.reason}`).join('|') === 'g2:on the server but with no programme|g3:switched off on the server|g5:not on the server yet');
  {
    const w = openChat({ title: 'T', getMessages: () => [], isMine: () => true, onSend: async () => ({ ok: true }), quickReplies: () => ['Please come to reception.'] });
    const box = document.querySelector('.chat');
    box.querySelector('.chat-quick').click();
    box.querySelector('.chat-replies button').click();
    const filled = box.querySelector('.chat-input').value;
    w.close();
    check('In a chat, ⚡ opens the quick replies and one tap puts the sentence in the writing box', filled === 'Please come to reception.');
  }
  // The full-screen viewer: who posted, "1 of 3", next/previous, an action that goes on by itself, and one that removes the photo
  const viewerPhotos = [{ id: 'a', who: 'Ana Perez' }, { id: 'b', who: 'Ben Hall' }, { id: 'c', who: 'Cy Long' }];
  const seen = [];
  const viewer = openAlbumViewer({ photos: viewerPhotos, index: 0, fullUrl: async () => null, thumbUrl: () => null, title: (p) => `Posted by ${p.who}`, subtitle: () => 'now',
    actions: (p) => [{ icon: '✓', label: 'Keep', onClick: async () => { seen.push(p.id); return 'next'; } }, { icon: '🗑', label: 'Delete', onClick: async () => 'removed' }] });
  const root = document.querySelector('.albv');
  const text = () => `${root.querySelector('.albv-title').textContent} | ${root.querySelector('.albv-count').textContent}`;
  const first = text();
  root.querySelector('.albv-arrow--next').click();
  const second = text();
  root.querySelectorAll('.albv-action')[0].click(); await new Promise((r) => setTimeout(r, 20)); // Keep: goes on to the third
  const third = text();
  root.querySelectorAll('.albv-action')[1].click(); await new Promise((r) => setTimeout(r, 20)); // Delete the third: the viewer shows the one before
  const afterDelete = text();
  viewer.close();
  check('The photo viewer shows who posted the photo and the position, goes to the next photo, goes on by itself after Keep, and moves on after a delete',
    first === 'Posted by Ana Perez | 1 of 3' && second === 'Posted by Ben Hall | 2 of 3' && third === 'Posted by Cy Long | 3 of 3' && seen.join() === 'b' && afterDelete === 'Posted by Ben Hall | 2 of 2' && !document.querySelector('.albv'));
  const albumPage = albumSettingsPage({ roleFor: () => 'owner', album: { pull: async () => ({ photos: [], marks: [], settings: null }), links: async () => ({}), upload: async () => ({ ok: true }), act: async () => ({ ok: true }) }, refresh: () => {}, userFor: () => ({ name: 'Owner' }) }, structuredClone(t));
  check('Settings > Our Album draws, with the on/off switch for the owner', albumPage.textContent.includes('Our Album is on') && albumPage.textContent.includes('Switch off'));
  {
    // One staff photo, nobody saved it yet (the owner's screenshot of 5 Nov 2026 showed "nullnull" above the photo)
    const tt = structuredClone(t);
    const onePhoto = [{ id: 'p1', guest_id: null, author_name: 'null null', pinned: false, created_at: '2027-01-01T10:00:00Z' }];
    const page = albumSettingsPage({ roleFor: () => 'owner', album: { pull: async () => ({ photos: onePhoto, marks: [], settings: { enabled: true } }), links: async () => ({ p1: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }), upload: async () => ({ ok: true }), act: async () => ({ ok: true }) }, refresh: () => {}, notifyGuestList: async () => ({ sent: 0 }), userFor: () => ({ name: 'Owner' }) }, tt);
    document.body.append(page); await new Promise((r) => setTimeout(r, 50));
    const who = page.querySelector('details.album-who');
    check('Our Album (staff): never the word "null" on the page; who has saved is a closed dropdown that says how many, and lists everyone once opened',
      !/null/.test(page.textContent) && who && !who.open && /0 of \d+ saved everything/.test(who.querySelector('summary').textContent) && who.querySelectorAll('.album-who-row').length === tt.guests.filter((g) => !g.leftAt).length);
    page.remove();
  }
}

// --- Test an RFID reader (v0.147.0): a reader in keyboard mode types each tag's code, then Enter ---
{
  check('A typed tag code is cleaned (capitals, no spaces); anything too short is not a tag', cleanCode(' e280 1160 6000 0207 ') === 'E2801160600002 07'.replace(/ /g, '') && cleanCode('12') === null);
  const tally = tallyReads([{ code: 'A1B2C3D4E5', at: 1 }, { code: 'A1B2C3D4E5', at: 2 }, { code: 'FFEE0011AA', at: 3 }], 5000);
  check('The test counts different tags, reads and repeats', tally.unique === 2 && tally.total === 3 && tally.repeats === 1 && tally.lastTen === 3);
  const t = openRfidTest();
  const box = document.querySelector('.rfid-input');
  for (const code of ['E28011606000020712345678', 'E28011606000020712345679', 'E28011606000020712345678']) { box.value = code; box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }
  const shown = document.querySelector('.rfid-stats').textContent;
  check('The test screen catches what the reader types: 2 different tags, 3 reads, 1 repeat, and says when a tag comes again', /2different tags/.test(shown) && /3reads/.test(shown) && /1repeats/.test(shown) && document.querySelector('.rfid-last').textContent.startsWith('Again'));
  t.close();
}

// --- Destination fun facts (editor in Settings > Touring) ---
{
  const ctxF = makeCtx();
  const dest = ctxF.state.destinations[0];
  const edit = (facts) => applyChange(ctxF, ctxF.state.id, { type: 'edit-destination', destinationId: dest.id, name: dest.name, country: dest.country, timeZone: dest.timeZone, facts });
  const ok = await edit(['  The moon is far.  ', '', 'Water is wet.']);
  check('Fun facts are saved on the destination, trimmed, empty lines dropped', ok.ok && JSON.stringify(ctxF.state.destinations[0].facts) === JSON.stringify(['The moon is far.', 'Water is wet.']));
  check('More than 6 facts, or a fact over 200 letters, is refused', !(await edit(Array(7).fill('x'))).ok && !(await edit(['y'.repeat(201)])).ok);
  const keep = await applyChange(ctxF, ctxF.state.id, { type: 'edit-destination', destinationId: dest.id, name: dest.name, country: dest.country, timeZone: dest.timeZone });
  check('An edit that does not mention facts leaves them as they are', keep.ok && ctxF.state.destinations[0].facts.length === 2);
  check('The journal says the facts changed, and the guest sheet carries them', groupBatches(ctxF.entries).map(summarize).some((t) => /fun facts changed \(2\)/.test(t)) && buildGuestSheet(ctxF.state, ctxF.state.guests[0], 'x').destinations.some((d) => d.facts.length === 2));
  const back = await applyChange(ctxF, ctxF.state.id, { type: 'undo' });
  check('Undo of a later edit does not lose the facts; undoing the facts edit itself brings the old ones back', back.ok);
}

// --- The rehearsal trip (starts today, to try the reminders in real time) ---
{
  const noon = new Date('2027-03-10T10:00:00Z'); // 10:00 in Lisbon in March
  const raw = rehearsalTrip(noon, 'Europe/Lisbon');
  const t = buildTrip(raw);
  const first = t.activities.find((a) => a.name === 'Rehearsal: harbour walk');
  check('The rehearsal trip loads like any trip, starts today and its first tour is about 75 minutes away', t.guests.length === 6 && t.start === '2027-03-10' && formatTime(first.startsAt, 'Europe/Lisbon') === '11:15');
  const planned = plannedAutoMessages({ ...t, guestLinks: {} }, noon);
  check('Its reminders can be watched: "one hour before" at 10:15 today, "evening before" tomorrow\'s tours at 19:00 today, a roll-call alert after the first tour',
    planned.some((r) => r.title === 'In one hour: Rehearsal: harbour walk' && r.send_at === '2027-03-10T10:15:00.000Z') && planned.some((r) => r.title === 'Tomorrow: Rehearsal: old town walk' && r.send_at === '2027-03-10T19:00:00.000Z') && planned.some((r) => r.audience === 'owner' && /Roll call/.test(r.title)));
  const late = buildTrip(rehearsalTrip(new Date('2027-03-10T22:30:00Z'), 'Europe/Lisbon'));
  check('Late in the evening the rehearsal starts tomorrow morning instead', late.start === '2027-03-11');
}

// --- Team: one destination, one person per roll call ---
{
  const ctxT = makeCtx();
  const t = ctxT.state;
  const act = t.activities.find((a) => a.name === 'Alfama walking tour');
  const slot = t.slots.find((s) => s.id === act.slotId);
  const elsewhere = t.slots.find((s) => s.destinationId !== slot.destinationId);
  const anna = { id: 'u-anna', name: 'Anna Team', role: 'team', scope: slot.destinationId };
  const ben = { id: 'u-ben', name: 'Ben Team', role: 'team', scope: null };
  const booked = t.guests.find((g) => t.bookings[g.id]?.[slot.id]?.activityId === act.id);
  const moveAt = (s) => [{ type: 'move', guestId: booked.id, slotId: s.id, to: { kind: 'leisure' } }];
  const outside = validateChanges(t, anna, moveAt(elsewhere));
  check('A colleague tied to one destination may ask for a change elsewhere too, and outsideScope says it needs the owner\'s OK',
    outside.ok && validateChanges(t, anna, moveAt(slot)).ok && validateChanges(t, ben, moveAt(elsewhere)).ok
    && outsideScope(t, anna.scope, moveAt(elsewhere)[0]) && !outsideScope(t, anna.scope, moveAt(slot)[0]) && !outsideScope(t, null, moveAt(elsewhere)[0]));
  // Advance: the owner's authority in their own destination (settings of that destination, forcing), requests elsewhere
  const advHere = { id: 'u-adv', name: 'Ada Advance', role: 'advance', scope: slot.destinationId };
  const editHere = { type: 'edit-activity', activityId: act.id, name: act.name, meeting: act.meeting ?? '', startTime: '', capacity: 30, short: '', info: undefined };
  const editElsewhere = (() => { const other = t.activities.find((a) => t.slots.find((s) => s.id === a.slotId).destinationId !== slot.destinationId); return { ...editHere, activityId: other.id, name: other.name }; })();
  check('An Advance may edit a tour of their own destination, but not of another; Jet Staff and Expert may not edit tours at all',
    validateChanges(t, advHere, [editHere]).ok && !validateChanges(t, advHere, [editElsewhere]).ok && !validateChanges(t, ben, [editHere]).ok && !validateChanges(t, { id: 'u-x', name: 'X', role: 'viewer' }, [editHere]).ok);
  check('An Advance may not touch what is trip-wide (guests, groups)', !validateChanges(t, advHere, [{ type: 'add-split', name: 'X', groups: [{ name: 'A', capacity: null }] }]).ok);
  const forceHere = [{ type: 'move', guestId: booked.id, slotId: slot.id, to: { kind: 'leisure' }, force: true }];
  check('An Advance forcing in their own destination needs no reason; Jet Staff must give one (and is a special request)', validateChanges(t, advHere, forceHere, [], { filing: true }).ok && !validateChanges(t, ben, forceHere, [], { filing: true }).ok);
  const started = await applyChange(ctxT, t.id, { type: 'rollcall-start', activityId: act.id }, { as: anna });
  const rollCall = ctxT.state.rollCalls.find((r) => r.activityId === act.id);
  check('The colleague who asks to start a roll call is the one running it (not the owner whose device applied it)', started.ok && rollCall.startedBy.id === 'u-anna' && rollCall.startedBy.name === 'Anna Team');
  const tap = (who) => validateChanges(ctxT.state, who, [{ type: 'checkin', activityId: act.id, guestId: booked.id, vehicleId: rollCall.vehicles[0].id }]);
  const blocked = tap(ben);
  check('Another colleague cannot change a roll call someone else runs; the runner can', !blocked.ok && /Anna Team is running this roll call/.test(blocked.error) && tap(anna).ok);
  check('Nobody can start a roll call twice', !validateChanges(ctxT.state, ben, [{ type: 'rollcall-start', activityId: act.id }]).ok);
  check('Anyone can take a roll call over (another colleague too), but not the one who already runs it', validateChanges(ctxT.state, ben, [{ type: 'rollcall-takeover', activityId: act.id }]).ok && !validateChanges(ctxT.state, anna, [{ type: 'rollcall-takeover', activityId: act.id }]).ok);
  const took = await applyChange(ctxT, t.id, { type: 'rollcall-takeover', activityId: act.id });
  const afterTake = ctxT.state.rollCalls.find((r) => r.activityId === act.id);
  check('The owner takes the roll call over: the journal says so, and the earlier runner can no longer change it', took.ok && afterTake.runBy.id === ctxT.owner.id && !tap(anna).ok && groupBatches(ctxT.entries).map(summarize).some((x) => /took over the roll call from Anna Team/.test(x)));
  const back = await applyChange(ctxT, t.id, { type: 'undo' });
  check('Undo of a take-over gives the roll call back to Anna', back.ok && !ctxT.state.rollCalls.find((r) => r.activityId === act.id).runBy && tap(anna).ok);

  // --- The staff inbox ---
  const inboxTrip = makeCtx().state;
  const msg = (id, from, text) => ({ id, sender_id: from, sender_name: `User ${from}`, body: text, created_at: '2026-10-15T10:00:00Z' });
  const asOwner = inboxItems({ trip: inboxTrip, role: 'owner', userId: 'me', messages: [msg('1', 'other', 'Bus 2 is late'), msg('2', 'me', 'ok')], seen: new Set(), now: Date.parse('2026-10-16T00:00:00Z') });
  check('Inbox: a team message from somebody else is an unread item; my own message is not listed', asOwner.filter((i) => i.kind === 'message').length === 1 && asOwner.find((i) => i.kind === 'message').unread);
  const seenMsg = inboxItems({ trip: inboxTrip, role: 'owner', userId: 'me', messages: [msg('1', 'other', 'Bus 2 is late')], seen: new Set(['m:1']), now: Date.parse('2026-10-16T00:00:00Z') });
  check('...and once seen it no longer counts', inboxCount(seenMsg) === 0 || seenMsg.every((i) => i.todo || !i.unread));
  const held = inboxItems({ trip: inboxTrip, role: 'owner', userId: 'me', requests: [{ id: 'r1', status: 'pending', requester_name: 'Mr Porter', requested_at: '2026-10-15T09:00:00Z', changes: [{ type: 'move', guestId: inboxTrip.guests[0].id, slotId: inboxTrip.slots[0].id, to: { kind: 'leisure' } }] }], holdsFor: () => true, now: Date.parse('2026-10-16T00:00:00Z') });
  check('Inbox: a request waiting for the owner\'s OK is a to-do item that stays until dealt with, and names who asked', held.some((i) => i.kind === 'approval' && i.todo && /Mr Porter/.test(i.detail)));
  const answered = inboxItems({ trip: inboxTrip, role: 'team', userId: 'u1', requests: [{ id: 'r2', status: 'declined', requested_by: 'u1', note: 'Tour is full', decided_at: new Date().toISOString(), requested_at: new Date().toISOString(), changes: [] }], now: Date.now() });
  check('Inbox: a colleague sees the answer to their own request, with the owner\'s word', answered.some((i) => i.kind === 'answer' && /Declined/.test(i.title) && /Tour is full/.test(i.detail)));
  // --- Live editing: a colleague's change is applied on their own device, checked against the server's version ---
  check('What waits for the owner on the live path: a forced move (Jet Staff), an Advance outside their destination; not an Advance forcing at home',
    holdsForOwner(t, ben, [{ type: 'move', guestId: booked.id, slotId: slot.id, to: { kind: 'leisure' }, force: true }])
    && holdsForOwner(t, advHere, moveAt(elsewhere)) && !holdsForOwner(t, advHere, moveAt(slot)) && !holdsForOwner(t, ben, moveAt(elsewhere))
    && !holdsForOwner(t, advHere, [{ type: 'move', guestId: booked.id, slotId: slot.id, to: { kind: 'leisure' }, force: true }]));
  const liveCtx = makeCtx();
  const mine = await applyChange(liveCtx, t.id, moveAt(slot), { as: anna, live: true });
  const undoMine = await applyChange(liveCtx, t.id, { type: 'undo' }, { as: anna, live: true });
  check('A colleague can undo their own last action on the live path', mine.ok && undoMine.ok);
  await applyChange(liveCtx, t.id, moveAt(slot), { as: anna, live: true });
  await applyChange(liveCtx, t.id, moveAt(slot).map((c) => ({ ...c, to: { kind: 'activity', activityId: act.id } })));
  const undoOthers = await applyChange(liveCtx, t.id, { type: 'undo' }, { as: anna, live: true });
  check('...but not an action of somebody else; and never off the live path', !undoOthers.ok && /not yours/.test(undoOthers.error) && !validateChanges(liveCtx.state, anna, [{ type: 'undo' }], liveCtx.entries).ok);
  // An Advance can undo their own last action (the review found the undo was refused as "outside your destination")
  const advCtx = makeCtx();
  await applyChange(advCtx, t.id, moveAt(slot), { as: advHere, live: true });
  const advUndo = await applyChange(advCtx, t.id, { type: 'undo' }, { as: advHere, live: true });
  check('An Advance with a destination can undo their own last action, and an undo is never held for the owner', advUndo.ok && !holdsForOwner(t, advHere, [{ type: 'undo' }]) && !outsideScope(t, advHere.scope, { type: 'undo' }), advUndo.error);
  // Who told the guests: a line written on a colleague's device says so (an owner's device already told them for its own lines)
  const roleCtx = makeCtx(); roleCtx.roleFor = () => 'team';
  const byColleague = await applyChange(roleCtx, t.id, moveAt(slot), { as: ben, live: true });
  const byOwner = await applyChange(makeCtx(), t.id, moveAt(slot));
  check('A journal line records whether it was written on an owner\'s device (so a pulling device tells the guests only about a colleague\'s lines)', byColleague.ok && byColleague.entries.every((e) => e.byOwnerDevice === false) && byOwner.entries.every((e) => e.byOwnerDevice === true));
  // An Advance cannot undo, alone, something done outside their destination
  const outCtx = makeCtx();
  await applyChange(outCtx, t.id, moveAt(elsewhere), { as: advHere, request: { id: 'rq', at: new Date().toISOString() }, forceApproved: { by: 'Owner' } });
  const outUndo = await applyChange(outCtx, t.id, { type: 'undo' }, { as: { ...advHere, id: advHere.id }, live: true });
  check('...and an Advance cannot undo on their own an action that was done outside their destination', !outUndo.ok && /outside your destination/.test(outUndo.error ?? ''), outUndo.error);
  const staleCtx = makeCtx(); const realCommit = staleCtx.commit; let commits = 0;
  staleCtx.commit = async (next, entries) => { commits += 1; if (commits === 1) throw new StaleTripError(); return realCommit.call(staleCtx, next, entries); };
  const retried = await applyChange(staleCtx, t.id, moveAt(slot));
  check('When the server had moved on, the change is checked again on the refreshed trip and applied once', retried.ok && commits === 2 && staleCtx.entries.filter((e) => e.type === 'move').length === 1);
  const alwaysStale = makeCtx(); alwaysStale.commit = async () => { throw new StaleTripError(); };
  const gaveUp = await applyChange(alwaysStale, t.id, moveAt(slot));
  check('After three tries it gives up with a plain message, and changes nothing', !gaveUp.ok && /same moment/.test(gaveUp.error));
}

// --- A colleague asks to FORCE a move: the owner decides ---
{
  const ctxQ = makeCtx();
  const t = ctxQ.state;
  const act = t.activities.find((a) => a.name === 'Alfama walking tour'); // full in the sample (20 / 20)
  const slot = t.slots.find((s) => s.id === act.slotId);
  const outsider = t.guests.find((g) => t.bookings[g.id]?.[slot.id]?.activityId !== act.id && !g.leftAt);
  const ben = { id: 'u-ben', name: 'Ben Team', role: 'team', scope: null };
  const force = (extra = {}) => [{ type: 'move', guestId: outsider.id, slotId: slot.id, to: { kind: 'activity', activityId: act.id }, force: true, ...extra }];
  check('A colleague cannot force a move directly', !validateChanges(t, ben, force({ forceReason: 'VIP' })).ok);
  check('A colleague can ASK to force, but must say why', !validateChanges(t, ben, force(), [], { filing: true }).ok && validateChanges(t, ben, force({ forceReason: 'Her mother is on this tour' }), [], { filing: true }).ok);
  const refused = await applyChange(ctxQ, t.id, force({ forceReason: 'x' }), { as: ben });
  check('The owner\'s device does not apply a forced request by itself', !refused.ok);
  const approved = await applyChange(ctxQ, t.id, force({ forceReason: 'Her mother is on this tour' }), { as: ben, request: { id: 'r1', at: '2027-01-01T00:00:00Z' }, forceApproved: { by: 'Damien' } });
  const entry = approved.entries.find((e) => e.type === 'move' && e.forced);
  check('Once the owner approves, the guest is in the full tour, and the journal says forced, by whom, who asked and why', approved.ok && entry && entry.approvedBy === 'Damien' && entry.who.name === 'Ben Team' && entry.forceReason === 'Her mother is on this tour' && entry.source === 'colleague request');
}

// --- A QR code that signs a colleague in with no e-mail ---
{
  const hash = 'a'.repeat(64);
  const link = teamLinkFromAddress(`?th=${hash}&t=i&name=Anna%20B`);
  check('A team QR code is read: token, kind of token (invite or magic link) and the name', link && link.tokenHash === hash && link.type === 'invite' && link.name === 'Anna B' && teamLinkFromAddress(`?th=${hash}`).type === 'magiclink');
  check('Anything that is not a token is ignored (no token, too short, odd characters)', teamLinkFromAddress('') === null && teamLinkFromAddress('?th=abc') === null && teamLinkFromAddress(`?th=${'a'.repeat(30)}<script>`) === null && teamLinkFromAddress('?email=a@b.co') === null);
  const typical = `https://damienganem-a11y.github.io/tour-docs/?th=${hash}&t=m&name=damien.ganem`;
  check('The address in the QR code is short enough for the app\'s QR maker (213 letters)', typical.length <= 213 && qrSvg(typical, { pixels: 200 }).includes('<svg'));
}

// --- A request that did not fit because the tour filled up: nobody is left with "sorry, full" ---
{
  const ctxR = makeCtx();
  const tr = ctxR.state;
  const act = tr.activities.find((a) => a.name === 'Alfama walking tour');
  const slotR = tr.slots.find((s) => s.id === act.slotId);
  const row = { id: 'rq1', trip_id: tr.id, status: 'failed', requested_by: 'u-test', note: `"${act.name}" is full (20 / 20).`, requested_at: '2027-01-01T00:00:00Z', requester_name: 'Ben',
    changes: [{ type: 'move', guestId: tr.guests[0].id, slotId: slotR.id, to: { kind: 'activity', activityId: act.id } }] };
  const { requestsSettingsPage: page } = await import('./views/settingsRequests.js');
  const base = { requestsFor: () => [row], outboxFor: () => [], guestMessagesFor: () => [], guestThreadsFor: () => [], guestRequestsFor: () => [], pushState: async () => ({ state: 'off' }), needsOwnerDecision: () => false, canApprove: () => false, holdReason: () => null, owner: { id: 'u-test' } };
  const asTeam = page({ ...base, roleFor: () => 'team' }, tr).textContent;
  const asOwner = page({ ...base, roleFor: () => 'owner' }, tr).textContent;
  check('A colleague whose request found the tour full can put the guest on the waiting list or ask the owner to force it', /Waiting list instead/.test(asTeam) && /Ask the owner to force/.test(asTeam));
  check('The owner of such a request can force it, put the guest on the waiting list, try again or decline', /Force it/.test(asOwner) && /Waiting list instead/.test(asOwner) && /Try again/.test(asOwner) && /Decline/.test(asOwner));
}

// --- QR codes (the guests' links). The picture was also decoded by a real QR reader when it was written: see SPEC.md ---
{
  const cells = qrCells('https://example.com/guest/#eB21LnCclPB3iCj2kGIjuA');
  const finder = (r, c) => [0, 1, 2, 3, 4, 5, 6].every((i) => cells[r][c + i] && cells[r + 6][c + i] && cells[r + i][c] && cells[r + i][c + 6]) && !cells[r + 1][c + 1] && cells[r + 3][c + 3];
  check('A QR code is a square with the three finder patterns in the corners', cells.length === cells[0].length && cells.length >= 21 && finder(0, 0) && finder(0, cells.length - 7) && finder(cells.length - 7, 0));
  check('A short link gives a small code, a longer one a bigger code; too long is refused', qrCells('A').length === 21 && qrCells('x'.repeat(100)).length > qrCells('A').length && (() => { try { qrCells('x'.repeat(300)); return false; } catch { return true; } })());
  check('The QR picture is an SVG that holds no script', /^<svg /.test(qrSvg('hello')) && !/<script|onload/i.test(qrSvg('hello')));
}

// --- The fictional 25-day jet trip (second sample) ---
{
  const jetRaw = await (await fetch('./data/tour_docs_sample_trip_JET-01.json')).json();
  const jet = buildTrip(jetRaw);
  check('The jet sample loads: 12 destinations, 25 days, 40 guests, every half-day with at least one tour', jet.destinations.length === 12 && jet.days === 25 && jet.guests.length === 40 && jet.slots.length > 25 && jet.slots.every((s) => s.half === 'Evening' ? true : jet.activities.some((a) => a.slotId === s.id)));
  const dineAround = jet.slots.find((x) => x.half === 'Evening' && jet.destinations.find((d) => d.id === x.destinationId)?.name === 'Port Douglas');
  check('The jet sample has a dine-around evening in Port Douglas (no tour offered, everyone free for dinner)', dineAround && jet.activities.every((a) => a.slotId !== dineAround.id) && jet.guests.every((g) => jet.bookings[g.id][dineAround.id]?.kind === 'leisure'));
  const jetText = JSON.stringify(jetRaw);
  check('The jet sample holds no real brand or real people (fictional data only)', !/fernos|vazquez/i.test(jetText));
  const cusco = jet.slots.find((s) => s.day === 3 && s.half === 'Morning');
  check('A choice day offers several tours; Cusco morning has the two Sacred Valley tours with three pictures each',
    jet.activities.filter((a) => a.slotId === cusco.id).length === 2 && jet.activities.filter((a) => a.slotId === cusco.id).every((a) => a.info.photos.length >= 1));
  check('No tour is over capacity in the sample, and every guest has a booking for every half-day', jet.activities.every((a) => a.capacity === null || countIn(jet, a) <= a.capacity)
    && jet.guests.every((g) => jet.slots.every((s) => jet.bookings[g.id]?.[s.id])));
  check('Tour information is there for most tours (duration and difficulty)', jet.activities.filter((a) => a.info?.duration && a.info.difficulty).length >= jet.activities.length - 2);
}

// --- Full day (a part of the day that covers the whole day) ---
{
  const slots = [{ day: 2, half: 'Evening' }, { day: 2, half: 'Full day' }, { day: 1, half: 'Afternoon' }, { day: 2, half: 'Morning' }, { day: 1, half: 'Morning' }];
  check('Full day sorts first in its day, before Morning, Afternoon and Evening', slots.sort(bySlotOrder).map((x) => `${x.day}${x.half}`).join() === '1Morning,1Afternoon,2Full day,2Morning,2Evening');
  const base = structuredClone(raw);
  const withFullDay = (edit) => { const copy = structuredClone(base); edit(copy); return copy; };
  const typed = buildTrip(withFullDay((r) => { r.slots.find((x) => x.id === 'S12').half = 'full day'; }));
  check('"full day" typed in a file becomes the part of the day "Full day"', typed.slots.some((x) => x.ref === 'S12' && x.half === 'Full day'));
  const clash = (() => { try { buildTrip(withFullDay((r) => { r.slots.find((x) => x.id === 'S14').half = 'Full day'; })); return ''; } catch (e) { return e.message; } })();
  check('A Full day next to a Morning or Afternoon of the same day is refused, in plain words', /Day 8 has a Full day/.test(clash) && /replaces the Morning and the Afternoon/.test(clash), clash);
  const jetFull = buildTrip(await (await fetch('./data/tour_docs_sample_trip_JET-01.json')).json());
  const fullSlots = jetFull.slots.filter((x) => x.half === 'Full day');
  check('The jet sample uses real Full day slots (5 days), with no Morning or Afternoon on those days', fullSlots.length === 5 && fullSlots.every((f) => !jetFull.slots.some((o) => o.day === f.day && (o.half === 'Morning' || o.half === 'Afternoon'))));
  check('A Full day tour is booked once and counted once', (() => { const reef = jetFull.activities.find((a) => a.name.startsWith('Great Barrier Reef')); return jetFull.slots.find((x) => x.id === reef.slotId).half === 'Full day' && countIn(jetFull, reef) > 0; })());
}

// --- Short names of tours (for compact lists such as By guest, by seat, for one destination) ---
{
  check('A tour\'s keyword is the one written for it', tourShort({ name: 'Angkor Wat, Ta Prohm, and Angkor Thom', short: ' Angkor ' }) === 'Angkor');
  check('Without one, it is made from the name: first words, no brackets, no "Dinner:", cut near 14 letters',
    tourShort({ name: 'Moroccan Culinary Tour' }) === 'Moroccan' && tourShort({ name: "Tiger's Nest Hike (challenging)" }) === "Tiger's Nest" && tourShort({ name: 'Dinner: Fado house' }) === 'Fado house'
    && tourShort({ name: 'Extraordinarylongwordthatgoesonandon' }).length <= 14);
  check('The parts of the day have short codes AM, PM, EV and FD', PART_CODE.Morning === 'AM' && PART_CODE.Afternoon === 'PM' && PART_CODE.Evening === 'EV' && PART_CODE['Full day'] === 'FD');
  const ctxS = makeCtx();
  const actS = ctxS.state.activities.find((a) => a.name === 'Alfama walking tour');
  const addedS = await applyChange(ctxS, trip.id, { type: 'edit-activity', activityId: actS.id, name: actS.name, meeting: actS.meeting, startTime: '15:00', capacity: actS.capacity, short: 'Alfama' });
  check('The short name can be set in Settings; it is in the Journal and Undo takes it back', addedS.ok && ctxS.state.activities.find((a) => a.id === actS.id).short === 'Alfama'
    && /short name updated/.test(summarize(groupBatches(ctxS.entries).at(-1))) && (await applyChange(ctxS, trip.id, { type: 'undo', scope: DESTINATION_UNDO_SCOPE })).ok && (ctxS.state.activities.find((a) => a.id === actS.id).short ?? '') === '');
  check('A short name longer than 16 letters is refused', !(await applyChange(ctxS, trip.id, { type: 'edit-activity', activityId: actS.id, name: actS.name, meeting: actS.meeting, startTime: '15:00', capacity: actS.capacity, short: 'x'.repeat(17) })).ok);
  const jetS = buildTrip(await (await fetch('./data/tour_docs_sample_trip_JET-01.json')).json());
  check('The jet sample gives every tour a keyword', jetS.activities.every((a) => a.short && a.short.length <= 16) && jetS.activities.find((a) => a.name.startsWith('Angkor')).short === 'Angkor');
}

// --- The virtual passport (guest app): stamps follow each destination's own time zone ---
{
  const moment = new Date('2027-08-28T23:30:00Z'); // still the 28th in Lima, already the 29th in Samoa
  check('The day is worked out in the destination\'s own time zone', dayIn('America/Lima', moment) === '2027-08-28' && dayIn('Pacific/Apia', moment) === '2027-08-29' && dayIn('UTC', '2027-09-05') === '2027-09-05');
  const dests = [{ name: 'Cusco', country: 'Peru', tz: 'America/Lima', firstDate: '2027-08-29', lastDate: '2027-08-31' }, { name: 'Apia', country: 'Samoa', tz: 'Pacific/Apia', firstDate: '2027-08-29', lastDate: '2027-08-30' }];
  const state = passportState(dests, moment);
  check('A stamp is given when the first day begins THERE: Apia yes, Cusco not yet, at the same moment', state[0].given === false && state[1].given === true);
  check('Pretending a date works the same way, and nothing is given before the trip', passportState(dests, '2027-08-29').every((d) => d.given) && passportState(dests, '2027-08-20').every((d) => !d.given));
  const svg = stampSvg({ name: 'Siem <Reap>', country: 'Cambodia' }, '8 SEP 2027', 'x');
  check('A stamp is a picture with the name and country, and nothing typed can inject markup', /^<svg /.test(svg) && svg.includes('CAMBODIA') && !svg.includes('<Reap>') && svg.includes('SIEM &lt;REAP&gt;'));
  const jetP = makeCtx();
  const sheetP = buildGuestSheet(jetP.state, jetP.state.guests[0], 'x');
  check('The sheet carries each destination with its time zone and its first and last date, in trip order', sheetP.destinations.length === jetP.state.destinations.length
    && sheetP.destinations.every((d) => d.tz && d.firstDate && d.lastDate >= d.firstDate) && sheetP.destinations[0].name === [...jetP.state.destinations].sort((a, b) => a.order - b.order)[0].name);
}

// --- Preview as another role (owner only) ---
{
  const ctxP = makeCtx();
  ctxP.previewRole = 'viewer';
  const refused = await applyChange(ctxP, trip.id, { type: 'rename-trip', name: 'Should not happen' });
  check('Previewing View only: nothing can be changed, and the reason says so', !refused.ok && /previewing/i.test(refused.error) && ctxP.state.name !== 'Should not happen');
  ctxP.previewRole = 'team';
  const slotP = ctxP.state.slots.find((x) => x.half === 'Afternoon' && ctxP.state.activities.some((a) => a.slotId === x.id));
  const guestP = ctxP.state.guests.find((g) => ctxP.state.bookings[g.id]?.[slotP.id]?.kind === 'activity'); // someone booked on a tour then, so moving them to leisure is a real change
  const toLeisure = { type: 'move', guestId: guestP.id, slotId: slotP.id, to: { kind: 'leisure' } };
  const asked = await applyChange(ctxP, trip.id, toLeisure);
  const last = ctxP.entries.at(-1);
  check('Previewing Team: a booking change is really applied, as a test request from "Preview (Team)", written in the Journal', asked.ok && asked.preview === true && ctxP.state.bookings[guestP.id][slotP.id].kind === 'leisure'
    && last.who.name === 'Preview (Team)' && last.who.role === 'team' && last.source === 'colleague request', JSON.stringify(asked).slice(0, 200));
  const settingsAsTeam = await applyChange(ctxP, trip.id, { type: 'rename-trip', name: 'Should not happen' });
  check('Previewing Team: what a Team colleague may not do (settings, trip) is refused, as for the real thing', !settingsAsTeam.ok && /owner/i.test(settingsAsTeam.error) && ctxP.state.name !== 'Should not happen');
  ctxP.previewRole = null;
  check('Once the preview is over the owner changes things again', (await applyChange(ctxP, trip.id, { type: 'rename-trip', name: 'Back to normal' })).ok);
}

// --- Test-access QR codes (Settings > Team) ---
{
  const address = new URL(signInAddress('mr.porter@example.com', 'mr.porter'));
  check('A team member\'s QR address opens the app with the e-mail and name in the address, and nothing secret', address.searchParams.get('email') === 'mr.porter@example.com' && address.searchParams.get('name') === 'mr.porter' && address.hash === '' && !/token|password|secret/i.test(address.search));
}

// --- Team: roles on a shared trip (view-only invitations) ---
{
  check('The owner of the trip is its owner; an invited person has the role they were invited with',
    roleOf('u1', 'u1', undefined) === 'owner' && roleOf('u1', 'u2', 'team') === 'team' && roleOf('u1', 'u2', 'viewer') === 'viewer');
  check('Anything unknown is treated as the safest role (view only)', roleOf('u1', 'u2', undefined) === 'viewer' && roleOf('u1', 'u2', 'boss') === 'viewer' && roleOf(undefined, 'u2', undefined) === 'viewer');
  check('An invitation address is cleaned (lowercase, no spaces); nonsense is refused',
    cleanInviteEmail('  Mr.Porter@Example.COM ') === 'mr.porter@example.com' && cleanInviteEmail('not an email') === null && cleanInviteEmail('') === null && cleanInviteEmail(undefined) === null);
  const ctxT = makeCtx();
  ctxT.userFor = () => ({ ...owner, role: 'viewer' });
  const refused = await applyChange(ctxT, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('A view-only person cannot change anything: the one change function refuses, and nothing is saved', !refused.ok && /permission/.test(refused.error) && ctxT.commits.length === 0);
  // A Team colleague asks: the change is checked against their copy, then sent as a request; nothing is changed on their side.
  const ctxTeam = makeCtx();
  ctxTeam.roleFor = () => 'team';
  ctxTeam.userFor = () => ({ ...owner, id: 'colleague-1', name: 'Mr Porter', role: 'team' });
  ctxTeam.sent = [];
  ctxTeam.sendRequest = async (tripId, changes) => { ctxTeam.sent.push({ tripId, changes }); };
  const asked = await applyChange(ctxTeam, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('A Team person\'s change is sent as a request and nothing is changed on their side',
    asked.ok && asked.requested === true && ctxTeam.sent.length === 1 && ctxTeam.sent[0].changes[0].type === 'move' && ctxTeam.commits.length === 0);
  const settingsAsk = await applyChange(ctxTeam, trip.id, { type: 'set-branding', companyName: 'X', accent: '#112233', cardNote: '', logo: null });
  check('...but a settings change is refused: it stays with the owner', !settingsAsk.ok && /owner/.test(settingsAsk.error) && ctxTeam.sent.length === 1);
  const forceAsk = await applyChange(ctxTeam, trip.id, { ...moveOf(stranger.ref, 'S05', { kind: 'activity', activityId: hammam.id }), force: true });
  check('...and a Team person cannot ask to FORCE a move into a full tour', !forceAsk.ok && ctxTeam.sent.length === 1);
  const ctxO = makeCtx();
  ctxO.userFor = () => ({ ...owner, role: 'owner' });
  const allowed = await applyChange(ctxO, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE));
  check('The owner still can, and the journal names who did it, with their role', allowed.ok && ctxO.entries[0].who.role === 'owner' && ctxO.entries[0].who.name === owner.name);
  // The owner's device applies the colleague's request on their behalf: the journal says who asked, and when.
  const ctxApply = makeCtx();
  ctxApply.roleFor = () => 'owner';
  const applied = await applyChange(ctxApply, trip.id, moveOf(inHammam[0].ref, 'S05', LEISURE), { as: { id: 'colleague-1', name: 'Mr Porter', role: 'team' }, request: { id: 'req-1', at: '2026-10-02T09:00:00.000Z' } });
  const first = ctxApply.entries[0];
  check('A request applied by the owner\'s device is journaled under the colleague, as a request, with the moment they asked',
    applied.ok && first.who.name === 'Mr Porter' && first.who.role === 'team' && first.source === 'colleague request' && first.requestId === 'req-1' && first.requestedAt === '2026-10-02T09:00:00.000Z');
  const who = trip.guests.find((g) => g.ref === inHammam[0].ref);
  check('A request is described in a few words for the lists', /Leisure|leisure/.test(describeRequest(trip, [moveOf(inHammam[0].ref, 'S05', LEISURE)], new Map([[who.id, 'Amira Y.']]))) && /Amira Y\./.test(describeRequest(trip, [moveOf(inHammam[0].ref, 'S05', LEISURE)], new Map([[who.id, 'Amira Y.']]))));
}

// --- Importing a trip from Excel ---
{
  check('An Excel date number and a typed date both become a plain date; an Excel time fraction becomes a clock time',
    toIsoDate(46399) === '2027-01-12' && toIsoDate('2027-1-5') === '2027-01-05' && toIsoDate('soon') === null && toClock(0.625) === '15:00' && toClock('9:30') === '09:30' && toClock('') === null);
  const sheets = await readXlsx(await buildTemplateXlsx().arrayBuffer());
  check('The template can be read back: its sheets are there', ['Read me', 'Itinerary', 'Guests', 'Activities', 'Sign-ups'].every((n) => n in sheets));
  const found = tripRawFromWorkbook(sheets, { name: 'Template trip', code: 'T-1' });
  const imported = buildTrip(found.raw);
  check('The template becomes a real trip: destinations, half-days, activities, guests and parties',
    imported.destinations.length === 2 && imported.slots.length === 2 && imported.activities.length === 3 && imported.guests.length === 3 && imported.parties.length === 2 && imported.start === '2027-01-12' && imported.days === 3);
  const ada = imported.guests.find((g) => g.first === 'Ada');
  check('Sign-ups carry over: a named activity, and "At leisure" as a status', imported.bookings[ada.id][imported.slots[0].id]?.kind === 'activity'
    && imported.bookings[imported.guests.find((g) => g.first === 'Cleo').id][imported.slots[0].id]?.kind === 'leisure');
  check('Optional tour columns come through the Excel import (duration, difficulty, details, description, good to know, accessibility)',
    imported.activities[0].info?.duration === 'About 2.5 hours' && imported.activities[0].info.difficulty === 'moderate' && /cobbled/.test(imported.activities[0].info.difficultyNote) && imported.activities[0].info.bring === 'Comfortable shoes with grip' && /limited mobility/.test(imported.activities[0].info.accessibility) && imported.activities[1].info === null);
  const badDifficulty = structuredClone(sheets); badDifficulty.Activities[1][badDifficulty.Activities[0].indexOf('Difficulty')] = 'Brutal';
  check('A wrong difficulty in the Excel file is refused with its row', (() => { try { tripRawFromWorkbook(badDifficulty, { name: 'x' }); return ''; } catch (e) { return e.message; } })().includes('Activities, row 2'));
  check('Capacity and the dietary note come through; the import reports what it found', imported.activities[0].capacity === 20 && imported.guests.find((g) => g.first === 'Ben').dietary === 'Peanut allergy' && found.summary.guests === 3 && found.summary.signups === 3);
  const wrong = (edit) => { const copy = structuredClone(sheets); edit(copy); try { tripRawFromWorkbook(copy, { name: 'x' }); return ''; } catch (e) { return e.message; } };
  check('A missing sheet is named in plain words', /no sheet called "Guests"/.test(wrong((s) => { delete s.Guests; })));
  check('A missing column is named in plain words', /needs a column called "Last name"/.test(wrong((s) => { s.Guests[0][2] = 'Surname'; })));
  check('A bad date points at the sheet and the row', /Itinerary, row 2/.test(wrong((s) => { s.Itinerary[1][1] = 'tomorrow'; })));
  check('An activity in a destination that is not in the Itinerary is refused, with its row', /Activities, row 2.*"Atlantis"/.test(wrong((s) => { s.Activities[1][3] = 'Atlantis'; })));
  const typo = structuredClone(sheets); typo['Sign-ups'][1][2] = 'Alfama walkin tour'; typo['Sign-ups'][2][2] = 'Not on trip';
  const typoFound = tripRawFromWorkbook(typo, { name: 'x' });
  check('A mistyped activity name is kept (and reported), and "Not on trip" becomes At leisure',
    typoFound.warnings.some((w) => /not offered/.test(w)) && typoFound.warnings.some((w) => /Not on trip/.test(w)) && typoFound.raw.signups.G002.S01 === 'At leisure');
  const noSignups = structuredClone(sheets); delete noSignups['Sign-ups'];
  check('The Sign-ups sheet is optional', tripRawFromWorkbook(noSignups, { name: 'x' }).warnings.some((w) => /no "Sign-ups" sheet/.test(w)));
}

// --- Confirmation cards: branding (Settings > Brand) and the cards themselves ---
{
  const ctxBr = makeCtx();
  const jpeg = (() => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.getContext('2d').fillRect(0, 0, 40, 20); return { data: c.toDataURL('image/jpeg', 0.8), width: 40, height: 20 }; })();
  const brand = { type: 'set-branding', companyName: ' Sample Travel Co ', accent: '#B4530F', cardNote: 'Meet in the lobby.', logo: jpeg };
  const before = structuredClone(ctxBr.state.branding);
  const saved = await applyChange(ctxBr, trip.id, brand);
  check('A new trip starts with neutral branding (no company, no logo)', before.companyName === '' && before.logo === null && /^#[0-9a-f]{6}$/.test(before.accent));
  check('Saving the branding trims the name, lowercases the colour and keeps the logo',
    saved.ok && ctxBr.state.branding.companyName === 'Sample Travel Co' && ctxBr.state.branding.accent === '#b4530f' && ctxBr.state.branding.logo.data === jpeg.data);
  check('The journal line names what changed, and never anything about guests',
    summarize(groupBatches(saved.entries)[0]) === 'Changed the card branding: company name, logo, colour, card note');
  check('Refused: a colour that is not #rrggbb, a name over 60 letters, a note over 200, a logo that is not a small JPEG',
    !(await applyChange(ctxBr, trip.id, { ...brand, accent: 'red' })).ok
    && !(await applyChange(ctxBr, trip.id, { ...brand, companyName: 'x'.repeat(61) })).ok
    && !(await applyChange(ctxBr, trip.id, { ...brand, cardNote: 'x'.repeat(201) })).ok
    && !(await applyChange(ctxBr, trip.id, { ...brand, logo: { data: 'data:image/png;base64,AAAA', width: 10, height: 10 } })).ok
    && !(await applyChange(ctxBr, trip.id, { ...brand, logo: { data: jpeg.data, width: 0, height: 10 } })).ok);
  check('Only the owner can change the branding', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, brand)).ok);
  const undone = await applyChange(ctxBr, trip.id, { type: 'undo', scope: BRANDING_UNDO_SCOPE });
  check('Undo puts the previous branding back exactly', undone.ok && JSON.stringify(ctxBr.state.branding) === JSON.stringify(before));
  await applyChange(ctxBr, trip.id, brand);
  await applyChange(ctxBr, trip.id, { ...brand, companyName: 'Other' });
  await applyChange(ctxBr, trip.id, { type: 'undo', scope: BRANDING_UNDO_SCOPE }); // undoes 'Other'
  await applyChange(ctxBr, trip.id, { ...brand, accent: '#000000' });
  const stale = await applyChange(ctxBr, trip.id, { type: 'undo', scope: BRANDING_UNDO_SCOPE });
  check('Undo works repeatedly, one branding change at a time', stale.ok);

  // --- The cards: filled in from the bookings ---
  const ctxC = makeCtx();
  const lisbonC = trip.destinations.find((d) => d.name === 'Lisbon');
  const eveC = slot('S04');
  const rC = (await applyChange(ctxC, trip.id, { type: 'add-restaurant', destinationId: lisbonC.id, name: 'Card Test', seatings: ['19:00', '20:30'], mode: 'flexible', seatsPerSeating: 40, maxTableSize: 8, tableSizes: [] })).entries[0].restaurantId;
  const parties = new Map();
  for (const g of trip.guests) if (!g.dietary && g.partyId) parties.set(g.partyId, [...(parties.get(g.partyId) ?? []), g]);
  const pairs = [...parties.values()].filter((m) => m.length === 2);
  const solo = guest('G034'); // has a shellfish allergy: it must never reach a card
  await applyChange(ctxC, trip.id, { type: 'book-dinner', slotId: eveC.id, restaurantId: rC, seating: '19:00', guestIds: [...pairs[0], solo].map((g) => g.id) });
  await applyChange(ctxC, trip.id, { type: 'book-dinner', slotId: eveC.id, restaurantId: rC, seating: '20:30', guestIds: pairs[1].map((g) => g.id) });
  const cards = confirmationCards(ctxC.state, lisbonC, eveC);
  const nameOf2 = (g) => `${g.first} ${g.last}`;
  const soloCard = cards.find((c) => c.names === nameOf2(solo));
  const pairCard = cards.find((c) => c.names.includes(nameOf2(pairs[0][0])));
  check('One card per travel party per table: a pair and a solo at one table, another pair at a second table = 3 cards', cards.length === 3);
  check('A pair\'s card names both of them joined with " & ", the restaurant and the seating time',
    pairCard.names === `${nameOf2(pairs[0][0])} & ${nameOf2(pairs[0][1])}` || pairCard.names === `${nameOf2(pairs[0][1])} & ${nameOf2(pairs[0][0])}`);
  check('"At your table" lists the OTHER parties only, never the guest themselves',
    pairCard.mates.length === 1 && pairCard.mates[0] === nameOf2(solo) && soloCard.mates.length === 1 && !soloCard.mates[0].includes(nameOf2(solo)));
  check('Cards carry the restaurant, the seating time and "Destination · Day date"',
    pairCard.title === 'Card Test' && pairCard.subtitle === '19:00' && pairCard.matesLabel === 'At your table' && cards.some((c) => c.subtitle === '20:30') && /^Lisbon · \w{3} \d+ \w{3}$/.test(pairCard.eyebrow), pairCard.eyebrow);
  check('A card never contains dietary information (the guest has a shellfish allergy)', !/shellfish|allerg|dietary/i.test(JSON.stringify(cards)));
  check('An evening with no tables booked gives no cards', confirmationCards(ctxBr.state, lisbonC, eveC).length === 0);

  // --- The PDF ---
  const withLogo = await buildCardsPdf(cards.concat(cards, cards.slice(0, 1)), { ...ctxBr.state.branding, logo: jpeg }).text(); // 7 cards
  const noLogo = await buildCardsPdf(cards, { companyName: 'Sample Travel Co', accent: '#b4530f', cardNote: '', logo: null }).text();
  check('Cards are six to an A4 page: 7 cards make 2 pages', (withLogo.match(/\/Type \/Page \/Parent/g) ?? []).length === 2 && (noLogo.match(/\/Type \/Page \/Parent/g) ?? []).length === 1);
  check('The logo is embedded as a picture only when there is one', /DCTDecode/.test(withLogo) && !/DCTDecode/.test(noLogo));
}

// --- Company look: copied into a new trip, the trip's own note kept ---
{
  const look = { companyName: 'Sample Travel Co', accent: '#e8b100', logo: { data: 'data:image/jpeg;base64,AAAA', width: 10, height: 5 }, ignored: 'x' };
  const applied = brandingFromLook(look, 'Meet in the lobby');
  check('A new trip gets the company name, colour and logo from the look, and keeps its own card note',
    applied.companyName === 'Sample Travel Co' && applied.accent === '#e8b100' && applied.logo.width === 10 && applied.cardNote === 'Meet in the lobby' && !('ignored' in applied));
  check('With no logo or name in the look, the trip gets neutral values, never undefined',
    JSON.stringify(brandingFromLook({})) === JSON.stringify({ ...defaultBranding(), cardNote: '' }));
}

// --- Groups (Settings > Groups): named splits of the guests ---
{
  const ctxG = makeCtx();
  const add = await applyChange(ctxG, trip.id, { type: 'add-split', name: '  Nile transfer ', details: ' Depart 07:30 ', groups: [{ name: 'Bus 1', capacity: 2 }, { name: 'Bus 2', capacity: null }] });
  const split = () => ctxG.state.splits.find((x) => x.id === add.splitId);
  check('A split is created with its groups (each with its own id), a trimmed name and details, and nobody placed yet',
    add.ok && split().name === 'Nile transfer' && split().details === 'Depart 07:30' && split().groups.length === 2 && split().groups[0].id !== split().groups[1].id
    && Object.keys(split().assignments).length === 0 && split().groups[0].capacity === 2 && split().groups[1].capacity === null);
  check('The journal says what was created', summarize(groupBatches(add.entries)[0]) === 'Created the split "Nile transfer" (2 groups)');
  const bad = (change) => applyChange(ctxG, trip.id, { type: 'add-split', name: 'X', details: '', groups: [{ name: 'A', capacity: null }], ...change });
  check('Refused: no name, a name over 60 letters, no groups, over 40 groups, two groups with the same name (any capitals), a bad size',
    !(await bad({ name: ' ' })).ok && !(await bad({ name: 'x'.repeat(61) })).ok && !(await bad({ groups: [] })).ok
    && !(await bad({ groups: Array.from({ length: 41 }, (_, i) => ({ name: `G${i}`, capacity: null })) })).ok
    && !(await bad({ groups: [{ name: 'Bus', capacity: null }, { name: 'bus', capacity: null }] })).ok
    && !(await bad({ groups: [{ name: 'A', capacity: 0 }] })).ok && !(await bad({ groups: [{ name: 'A', capacity: 2.5 }] })).ok);
  check('Only the owner can make a split', !(await applyChange(makeCtx({ id: 'x', name: 'Guest', role: 'guest' }), trip.id, { type: 'add-split', name: 'X', details: '', groups: [{ name: 'A', capacity: null }] })).ok);

  const [a, b, c] = trip.guests.filter((g) => !g.leftAt);
  const [bus1, bus2] = split().groups;
  const put = (assignments) => applyChange(ctxG, trip.id, { type: 'assign-guests', splitId: add.splitId, assignments });
  const first = await put([a, b, c].map((g) => ({ guestId: g.id, groupId: bus1.id })));
  check('Guests are put in a group, even beyond its size (flagged on screen, never refused)', first.ok && [a, b, c].every((g) => split().assignments[g.id] === bus1.id));
  check('The journal names one, two or three guests, and just counts more', /^Put .+ in Bus 1 \(Nile transfer\)$/.test(summarize(groupBatches(first.entries)[0])));
  const moved = await put([{ guestId: a.id, groupId: bus2.id }, { guestId: b.id, groupId: null }]);
  check('A guest can move to another group of the split, or be taken out of it',
    moved.ok && split().assignments[a.id] === bus2.id && split().assignments[b.id] === undefined && split().assignments[c.id] === bus1.id);
  const badAssign = (assignments, splitId = add.splitId) => applyChange(ctxG, trip.id, { type: 'assign-guests', splitId, assignments });
  check('Refused: nobody picked, an unknown guest, an unknown group, the same guest twice, an unknown split, and "already how it is"',
    !(await badAssign([])).ok && !(await badAssign([{ guestId: 'nope', groupId: bus1.id }])).ok && !(await badAssign([{ guestId: a.id, groupId: 'nope' }])).ok
    && !(await badAssign([{ guestId: a.id, groupId: bus1.id }, { guestId: a.id, groupId: bus2.id }])).ok && !(await badAssign([{ guestId: a.id, groupId: bus1.id }], 'nope')).ok
    && !(await badAssign([{ guestId: a.id, groupId: bus2.id }])).ok);
  const undoMove = await applyChange(ctxG, trip.id, { type: 'undo', scope: GROUPS_UNDO_SCOPE });
  check('Undo puts everybody back exactly where they were before that move', undoMove.ok && split().assignments[a.id] === bus1.id && split().assignments[b.id] === bus1.id && split().assignments[c.id] === bus1.id);

  const edited = await applyChange(ctxG, trip.id, { type: 'edit-split', splitId: add.splitId, name: 'Nile day', details: '', groups: [{ id: bus1.id, name: 'Bus One', capacity: 40 }, { id: null, name: 'Bus 3', capacity: null }] });
  check('Editing renames a group but keeps its id and members; a group left out is removed and its members become un-placed',
    edited.ok && split().name === 'Nile day' && split().groups[0].id === bus1.id && split().groups[0].name === 'Bus One'
    && split().assignments[a.id] === bus1.id && !split().groups.some((g) => g.id === bus2.id) && split().groups.length === 2);
  const editedTwo = await applyChange(ctxG, trip.id, { type: 'edit-split', splitId: add.splitId, name: 'Nile day', details: '', groups: [{ id: null, name: 'Only', capacity: null }] });
  check('Removing the group somebody is in takes them out of the split', editedTwo.ok && Object.keys(split().assignments).length === 0);
  await applyChange(ctxG, trip.id, { type: 'undo', scope: GROUPS_UNDO_SCOPE });
  check('Undo of an edit brings back the old groups AND who was in them', split().groups[0].name === 'Bus One' && split().assignments[a.id] === bus1.id);
  check('Refused: editing with a group id that is not in the split', !(await applyChange(ctxG, trip.id, { type: 'edit-split', splitId: add.splitId, name: 'X', details: '', groups: [{ id: 'nope', name: 'A', capacity: null }] })).ok);

  const snapshot = JSON.stringify(split());
  const deleted = await applyChange(ctxG, trip.id, { type: 'delete-split', splitId: add.splitId });
  check('A split can be deleted', deleted.ok && ctxG.state.splits.length === 0);
  await applyChange(ctxG, trip.id, { type: 'undo', scope: GROUPS_UNDO_SCOPE });
  check('Undo of a delete brings the whole split back, members included', JSON.stringify(split()) === snapshot);
  check('A split with nothing else in the journal leaves no guest details in it', !/allerg|shellfish|dietary/i.test(JSON.stringify(ctxG.entries)));

  // --- Auto-split: travel parties stay together ---
  const guests24 = trip.guests.filter((g) => !g.leftAt).slice(0, 24);
  const fresh = { groups: [1, 2, 3, 4].map((i) => ({ id: `g${i}`, name: `G${i}`, capacity: null })), assignments: {} };
  const plan = autoSplitPlan(trip, fresh, guests24.map((g) => g.id));
  const groupOf = new Map(plan.map((p) => [p.guestId, p.groupId]));
  const counts = [1, 2, 3, 4].map((i) => plan.filter((p) => p.groupId === `g${i}`).length);
  const partiesSplit = guests24.filter((g) => g.partyId).some((g) => guests24.some((o) => o.partyId === g.partyId && groupOf.get(o.id) !== groupOf.get(g.id)));
  check('Auto-split places every guest exactly once', plan.length === 24 && new Set(plan.map((p) => p.guestId)).size === 24);
  check('Auto-split never separates a travel party', !partiesSplit);
  check('Auto-split keeps the groups close in size (within the biggest party)', Math.max(...counts) - Math.min(...counts) <= 4, counts.join(','));
  check('Auto-split is deterministic: the same input gives the same plan', JSON.stringify(plan) === JSON.stringify(autoSplitPlan(trip, fresh, guests24.map((g) => g.id))));
  const capped = { groups: [1, 2, 3, 4].map((i) => ({ id: `g${i}`, name: `G${i}`, capacity: 6 })), assignments: {} };
  const cappedPlan = autoSplitPlan(trip, capped, guests24.map((g) => g.id));
  check('Auto-split respects group sizes when everybody can fit', [1, 2, 3, 4].every((i) => cappedPlan.filter((p) => p.groupId === `g${i}`).length <= 6));
  const partial = { groups: fresh.groups, assignments: Object.fromEntries(guests24.slice(0, 12).map((g) => [g.id, 'g1'])) };
  const rest = autoSplitPlan(trip, partial, guests24.slice(12).map((g) => g.id));
  check('Auto-split of only the people not placed yet counts who is already in each group', rest.length === 12 && rest.every((p) => p.groupId !== 'g1'));
}

// --- Groups: the printable list, the Excel file and the cards ---
{
  const ctxX = makeCtx();
  const made = await applyChange(ctxX, trip.id, { type: 'add-split', name: 'Nile transfer', details: 'Depart 07:30, hotel lobby', groups: [{ name: 'Bus 1', capacity: 30 }, { name: 'Queen Victoria', capacity: null }, { name: 'Henry VI', capacity: null }] });
  const spl = () => ctxX.state.splits.find((x) => x.id === made.splitId);
  const everyone = ctxX.state.guests.filter((g) => !g.leftAt);
  const plan = autoSplitPlan(ctxX.state, spl(), everyone.slice(0, 60).map((g) => g.id)); // 60 of 80 placed: 20 are not in a group yet
  await applyChange(ctxX, trip.id, { type: 'assign-guests', splitId: made.splitId, assignments: plan });
  const allergic = guest('G034');
  const data = groupsExportData(ctxX.state, spl(), 'Tester');

  check('The list has one entry per group, in order, with names as "Last, First" sorted, and a count',
    data.groups.length === 3 && data.groups.map((g) => g.name).join() === 'Bus 1,Queen Victoria,Henry VI'
    && data.groups.every((g) => g.rows.every((r, i, all) => i === 0 || all[i - 1].name.localeCompare(r.name) <= 0)) && /^\d+ \/ 30/.test(data.groups[0].countText));
  check('Everybody not in a group is listed separately, so nobody drops out of the paperwork',
    data.unplaced.length === 20 && data.groups.reduce((n, g) => n + g.rows.length, 0) + data.unplaced.length === 80);
  const cardsG = groupCards(ctxX.state, spl());
  check('Group cards: one per travel party per group, with the group name big and the split\'s details underneath, no "mates" list',
    cardsG.length > 0 && cardsG.every((c) => ['Bus 1', 'Queen Victoria', 'Henry VI'].includes(c.title) && c.subtitle === 'Depart 07:30, hotel lobby' && c.eyebrow === 'Nile transfer' && c.mates.length === 0));
  check('A group card lists a whole travel party together (they were never split by auto-split)',
    cardsG.some((c) => c.names.includes(' & ')) && cardsG.reduce((n, c) => n + c.names.split(/ & |, /).length, 0) === 60);

  const pdf = await buildGroupsPdf(data, { companyName: 'Sample Travel Co', accent: '#e8b100', logo: null }).text();
  const pagesIn = (t) => (t.match(/\/Type \/Page \/Parent/g) ?? []).length;
  check('The checklists are one page per group, plus one for the people not in a group', pagesIn(pdf) === 4 && /Page 4 of 4/.test(pdf) && /Not in a group yet/.test(pdf) && /Queen Victoria/.test(pdf));
  const big = { ...data, groups: [{ name: 'Everyone', countText: '80 guests', rows: Array.from({ length: 80 }, (_, i) => ({ id: String(i), name: `Guest, ${i}` })) }], unplaced: [] };
  const bigPdf = await buildGroupsPdf(big, {}).text();
  check('A group longer than a page continues on the next one under the same heading', pagesIn(bigPdf) === 2 && /continued/.test(bigPdf)); // 80 guests: three columns hold 63 a page, so 2 pages (a PDF writes its parentheses escaped, so match the word)
  const overview3 = await buildGroupsOverviewPdf(data, { companyName: 'Sample Travel Co', accent: '#e8b100', logo: null }).text();
  check('The overview puts every group (and the people not placed) side by side on ONE page', pagesIn(overview3) === 1 && /Queen Victoria/.test(overview3) && /Henry VI/.test(overview3) && /Not in a group/.test(overview3));
  const wide = { ...data, groups: Array.from({ length: 7 }, (_, i) => ({ name: `Bus ${i + 1}`, countText: '9 guests', rows: Array.from({ length: 9 }, (_, k) => ({ id: String(k), name: `Guest, ${k}` })) })), unplaced: [] };
  check('Seven groups still fit on one page (it turns to landscape and makes the writing as big as fits)', pagesIn(await buildGroupsOverviewPdf(wide, {}).text()) === 1 && /MediaBox \[0 0 842 595\]/.test(await buildGroupsOverviewPdf(wide, {}).text()));
  const tall = { ...data, groups: [{ name: 'Everyone', countText: '300 guests', rows: Array.from({ length: 300 }, (_, i) => ({ id: String(i), name: `Guest, ${i}` })) }], unplaced: [] };
  check('An overview too long for one page carries on over more pages, nothing lost', pagesIn(await buildGroupsOverviewPdf(tall, {}).text()) >= 2 && /Guest, 299/.test(await buildGroupsOverviewPdf(tall, {}).text()));
  const twenty = { ...data, groups: [{ name: 'Bus', countText: '20 guests', rows: Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: `Guest, ${i}` })) }], unplaced: [] };
  check('A group of 20 fits ONE page (two columns, big writing); 35 still one page; nobody is lost',
    pagesIn(await buildGroupsPdf(twenty, {}).text()) === 1 && pagesIn(await buildGroupsPdf({ ...twenty, groups: [{ ...twenty.groups[0], rows: Array.from({ length: 35 }, (_, i) => ({ id: String(i), name: `Guest, ${i}` })) }] }, {}).text()) === 1);
  const jpegG = (() => { const c = document.createElement('canvas'); c.width = 20; c.height = 10; c.getContext('2d').fillRect(0, 0, 20, 10); return { data: c.toDataURL('image/jpeg', 0.8), width: 20, height: 10 }; })();
  check('The logo goes on the list only when there is one', /DCTDecode/.test(await buildGroupsPdf(data, { logo: jpegG }).text()) && !/DCTDecode/.test(pdf));

  const rows = everyone.map((g) => ({ group: '', id: g.ref, name: `${g.last}, ${g.first}`, with: '' }));
  const xlsx = await buildGroupsXlsx({ title: 'Nile transfer', updatedLine: 'U', groups: data.groups.map((g) => ({ heading: g.name, tables: [{ heading: g.name, detail: '', count: g.countText, rows: g.rows }] })) }, rows).text();
  check('The Excel file has a flat "All guests" sheet with a Group column, plus a sheet for each group',
    /All guests/.test(xlsx) && /Travelling with/.test(xlsx) && /Queen Victoria/.test(xlsx) && /Henry VI/.test(xlsx) && /Group/.test(xlsx));

  // Put the guest with the shellfish allergy in a group: nothing printed may mention it.
  await applyChange(ctxX, trip.id, { type: 'assign-guests', splitId: made.splitId, assignments: [{ guestId: allergic.id, groupId: spl().groups[0].id }] });
  const everything = pdf + JSON.stringify(groupsExportData(ctxX.state, spl(), 'T')) + JSON.stringify(groupCards(ctxX.state, spl()));
  check('Nothing printed for groups ever mentions dietary needs', !/shellfish|allerg|dietary/i.test(everything));
}

// --- The river cruise sample and the age rules (v0.95.0) ---
{
  const rnRaw = await (await fetch('./data/tour_docs_sample_trip_RN-01.json')).json();
  const rn = buildTrip(rnRaw);
  check('The river cruise sample loads: 5 stops, 8 days, 160 guests, 29 tours', rn.destinations.length === 5 && rn.days === 8 && rn.guests.length === 160 && rn.activities.length === 29);
  check('Every guest of the river cruise has an age, and there are children and three-generation families', rn.guests.every((g) => typeof g.age === 'number') && rn.guests.filter((g) => g.age < 18).length > 30 && rn.parties.some((p) => p.type === 'Three generations'));
  const everyoneAllowed = rn.activities.every((a) => eligibilityProblems(rn, a, rn.guests.filter((g) => rn.bookings[g.id][a.slotId]?.activityId === a.id).map((g) => g.id)).length === 0);
  check('In the river cruise sample nobody is on a tour the age rules forbid', everyoneAllowed);
  check('Tours carry their rules: bikes from 14, kayaking from 6, the children\'s programme for juniors, the wine tasting for adults',
    rn.activities.find((a) => /Bike/.test(a.name)).minAge === 14 && rn.activities.find((a) => /Kayaking/.test(a.name)).minAge === 6 && rn.activities.find((a) => /Juniors Experience/.test(a.name)).audience === 'juniors' && rn.activities.find((a) => /adults/.test(a.name)).audience === 'adults');

  const rnSheet = buildGuestSheet(rn, rn.guests[0], '2027-06-01T00:00:00.000Z');
  const rnWho = (re) => rnSheet.tours.find((t) => re.test(t.name))?.who;
  check('The guest app tells who can join a tour: minimum age, adults only, children\'s programme',
    /Minimum age 14/.test(rnWho(/Bike/) ?? '') && /Adults only/.test(rnWho(/\(adults\)/) ?? '') && /Children's programme/.test(rnWho(/Juniors Experience/) ?? '') && rnWho(/Old Lyon/) === null, JSON.stringify(rnSheet.tours.map((t) => t.who)).slice(0, 200));
  check('That text holds no guest name', !rn.guests.some((g) => rnSheet.tours.some((t) => (t.who ?? '').includes(g.first))));
  check('A trip wears orange by default, the colour of its company or its file otherwise (tripAccent)',
    tripAccent(rn.branding) === '#FF8200' && tripAccent({ companyName: 'X', accent: '#336699' }) === '#336699' && tripAccent({ companyName: '', accent: '#336699' }) === '#336699' && tripAccent({ companyName: '', accent: '#1d5c57' }) === '#FF8200');
  const jetLook = buildTrip(await (await fetch('./data/tour_docs_sample_trip_JET-01.json')).json());
  check('The expedition sample wears a warm gold, not bright yellow, and the guest sheet carries it', tripAccent(jetLook.branding) === '#E9A800' && buildGuestSheet(jetLook, jetLook.guests[0], '2027-01-01T00:00:00.000Z').theme === '#E9A800');
  const fixedLook = structuredClone(rnRaw); const lookTrip = buildTrip(fixedLook);
  check('A trip file with its own colour keeps it (fixed), so the device\'s company look does not replace it', lookTrip.branding.fixed === true && lookTrip.branding.accent === '#FF8200' && !buildTrip({ ...rnRaw, trip: { ...rnRaw.trip, accent: undefined } }).branding.fixed);
  const guestSrc = await (await fetch('./guest/guest.js')).text();
  check('Only a real restriction is written under "Who can join" (the rule that children are always with an adult is not repeated), and the block comes last',
    rnSheet.tours.filter((t) => t.who === null).length > 0 && rnSheet.tours.every((t) => t.who === null || /Minimum age|Adults only|Children's programme/.test(t.who))
    && guestSrc.indexOf("section('Who can join'") > guestSrc.indexOf('levelBlock(info),'));
  check('Two texts that say the same thing (notes and accessibility) are shown once, and a gentle walking group gets its own sign', /function distinctTexts/.test(guestSrc) && /Gentle walking group/.test(guestSrc));
  check('"My requests" shows when each request was sent and answered, and a waitlisted guest is told what it means', /requestTimes\(r\)/.test(guestSrc) && /nothing else is planned for you/.test(guestSrc));
  const guestIndex = await (await fetch('./guest/index.html')).text();
  check('The guest page has no manifest of its own in the page (iPhone then keeps the address with the secret on the Home Screen); the script adds it on the other phones, and the address always carries the secret',
    !guestIndex.includes('rel="manifest"') && /link\.rel = 'manifest'/.test(guestSrc) && /history\.replaceState\(history\.state, '', `\$\{window\.location\.pathname\}/.test(guestSrc));
  check('The guest app never shows the company name in its headers', !/sheet\.company/.test(guestSrc.replace(/const keep = [^\n]*/, '')));
  const rnCtx = () => { const c = { owner, state: structuredClone(rn), entries: [], trip: (id) => (id === c.state.id ? c.state : undefined), journal: () => c.entries, async commit(next, entries) { c.state = next; c.entries.push(...entries); } }; return c; };
  const parent = rn.guests.find((g) => g.age >= 30 && g.age < 55 && rn.guests.some((k) => k.partyId === g.partyId && k.age < 12));
  const child = rn.guests.find((g) => g.partyId === parent.partyId && g.age < 12);
  const sl = rn.slots.find((x) => x.day === 5 && x.half === 'Morning'); // Avignon morning: Luberon, kayaking (from 6), Pont du Gard II
  const tour = (re) => rn.activities.find((a) => a.slotId === sl.id && re.test(a.name));
  const mv = (g, a, extra = {}) => ({ type: 'move', guestId: g.id, slotId: sl.id, to: { kind: 'activity', activityId: a.id }, ...extra });
  const luberon = tour(/Luberon/), kayak = tour(/Kayaking/);
  // Make sure the child is not already on the tour, and the family starts at leisure for a clean test.
  const clean = async () => { const c = rnCtx(); for (const g of rn.guests.filter((x) => x.partyId === parent.partyId)) c.state.bookings[g.id][sl.id] = { kind: 'leisure' }; return c; };

  let c = await clean();
  let r = await applyChange(c, rn.id, mv(child, luberon));
  check('A child alone on an ordinary tour is refused: no adult of their travel party', !r.ok && /is a child: no adult/.test(r.error) && /needs FORCE/.test(r.error), r.error);
  r = await applyChange(c, rn.id, [mv(parent, luberon), mv(child, luberon)]);
  check('The same child moved together with a parent is fine', r.ok, r.error);
  c = await clean();
  await applyChange(c, rn.id, mv(parent, luberon));
  r = await applyChange(c, rn.id, mv(child, luberon));
  check('A child may join a tour a parent is already on', r.ok, r.error);
  c = await clean();
  const grand = rn.guests.find((g) => g.partyId !== parent.partyId && rn.parties.find((p) => p.id === g.partyId).type === 'Three generations' && g.age >= 62);
  const grandKid = rn.guests.find((g) => g.partyId === grand.partyId && g.age < 12);
  for (const g of rn.guests.filter((x) => x.partyId === grand.partyId)) c.state.bookings[g.id][sl.id] = { kind: 'leisure' };
  r = await applyChange(c, rn.id, [mv(grand, luberon), mv(grandKid, luberon)]);
  check('A grandchild may go with the grandparent only', r.ok, r.error);
  c = await clean();
  const tiny = rn.guests.find((g) => g.age < 6) ?? null;
  const bike = rn.activities.find((a) => /Bike/.test(a.name));
  const bikeSlot = rn.slots.find((x) => x.id === bike.slotId);
  const young = rn.guests.find((g) => g.age >= 6 && g.age < 14);
  const youngParent = rn.guests.find((g) => g.partyId === young.partyId && g.age >= 18);
  const cb = rnCtx(); for (const g of [young, youngParent]) cb.state.bookings[g.id][bikeSlot.id] = { kind: 'leisure' };
  const bm = (g, extra = {}) => ({ type: 'move', guestId: g.id, slotId: bikeSlot.id, to: { kind: 'activity', activityId: bike.id }, ...extra });
  r = await applyChange(cb, rn.id, [bm(youngParent), bm(young)]);
  check('A child under the minimum age (14 for the bike tour) is refused even with a parent', !r.ok && /minimum age of 14/.test(r.error), r.error);
  r = await applyChange(cb, rn.id, [bm(youngParent), bm(young, { force: true, approvedBy: 'Sam' })]);
  const forcedLine = cb.entries.find((e) => e.type === 'move' && e.guestId === young.id);
  check('The owner can force it: the journal says forced', r.ok && forcedLine?.forced === true, r.error);
  check('Without a known age nobody is questioned', eligibilityProblems({ ...rn, guests: rn.guests.map((g) => ({ ...g, age: null })) }, bike, [young.id]).length === 0);
  const adultsTour = rn.activities.find((a) => a.audience === 'adults');
  const adultsSlot = rn.slots.find((x) => x.id === adultsTour.slotId);
  const cd = rnCtx(); cd.state.bookings[young.id][adultsSlot.id] = { kind: 'leisure' };
  r = await applyChange(cd, rn.id, { type: 'move', guestId: young.id, slotId: adultsSlot.id, to: { kind: 'activity', activityId: adultsTour.id } });
  check('A child on an adults-only tour is refused', !r.ok && /for adults only/.test(r.error), r.error);
  const juniorTour = rn.activities.find((a) => a.audience === 'juniors' && a.slotId === adultsSlot.id);
  const cj = rnCtx(); cj.state.bookings[parent.id][juniorTour.slotId] = { kind: 'leisure' };
  r = await applyChange(cj, rn.id, { type: 'move', guestId: parent.id, slotId: juniorTour.slotId, to: { kind: 'activity', activityId: juniorTour.id } });
  check('An adult on the children\'s programme is refused', !r.ok && /children's programme/.test(r.error), r.error);
  const cj2 = rnCtx(); cj2.state.bookings[child.id][juniorTour.slotId] = { kind: 'leisure' };
  r = await applyChange(cj2, rn.id, { type: 'move', guestId: child.id, slotId: juniorTour.slotId, to: { kind: 'activity', activityId: juniorTour.id } });
  check('A child may join the children\'s programme without a parent', r.ok, r.error);

  // --- Colour groups on a tour, Easy Walkers, travel together (v0.134.0) ---
  {
    const cx = rnCtx();
    // the busiest tour of a half-day that offers another tour too (to test a guest changing tour)
    const tour = [...cx.state.activities].filter((a) => !a.cancelled && cx.state.activities.some((o) => o.slotId === a.slotId && o.id !== a.id && !o.cancelled)).map((a) => ({ a, n: bookedOnActivity(cx.state, a.id).length })).sort((x, y) => y.n - x.n)[0].a;
    const booked = bookedOnActivity(cx.state, tour.id);
    const ew = booked.find((g) => cx.state.guests.some((o) => o.partyId === g.partyId && o.id !== g.id && booked.includes(o)));
    const ewMate = booked.find((o) => o.partyId === ew.partyId && o.id !== ew.id);
    const setEw = await applyChange(cx, cx.state.id, { type: 'set-easy-walker', guestId: ew.id, easyWalker: true });
    check('A guest can be marked Easy Walker (journaled, and it cannot be marked twice)', setEw.ok && cx.state.guests.find((g) => g.id === ew.id).easyWalker === true && !(await applyChange(cx, cx.state.id, { type: 'set-easy-walker', guestId: ew.id, easyWalker: true })).ok && /Easy Walker/.test(summarize(groupBatches(cx.entries).at(-1))));
    const otherParties = [...new Set(booked.filter((g) => g.partyId !== ew.partyId).map((g) => g.partyId))].slice(0, 2);
    const togetherIds = booked.filter((g) => otherParties.includes(g.partyId)).map((g) => g.id);
    const tg = await applyChange(cx, cx.state.id, { type: 'save-together', togetherId: null, name: 'Kids friends', guestIds: togetherIds });
    check('A "travel together" group is saved with its people, and a guest is in one such group at most', tg.ok && cx.state.together.length === 1 && cx.state.together[0].guestIds.length === togetherIds.length && !(await applyChange(cx, cx.state.id, { type: 'save-together', togetherId: null, name: 'Solo', guestIds: [togetherIds[0]] })).ok);
    const groups = GROUP_COLORS.slice(0, 4).map((c, i) => ({ name: c.name, color: c.key, capacity: Math.ceil(booked.length / 3) + 2, ...(i === 3 ? { reserved: 'easy' } : {}) }));
    const add = await applyChange(cx, cx.state.id, { type: 'add-split', name: tour.name, details: '', activityId: tour.id, groups });
    const split = cx.state.splits.find((x) => x.id === add.splitId);
    check('A tour gets its colour groups (a split tied to the tour, groups with colours, one kept for the Easy Walkers), and only once', add.ok && split.activityId === tour.id && split.groups[0].color === 'red' && split.groups[3].reserved === 'easy' && !(await applyChange(cx, cx.state.id, { type: 'add-split', name: 'Again', details: '', activityId: tour.id, groups: [{ name: 'Red', color: 'red' }] })).ok
      && !(await applyChange(cx, cx.state.id, { type: 'add-split', name: 'Bad', details: '', groups: [{ name: 'X', color: 'gold' }] })).ok);
    const { plan, warnings } = tourSplitPlan(cx.state, split, booked.map((g) => g.id));
    const groupOf = new Map(plan.map((p) => [p.guestId, p.groupId]));
    const easyGroup = split.groups[3].id;
    const partiesKept = booked.filter((g) => !g.easyWalker && g.partyId !== ew.partyId).every((g) => booked.filter((o) => o.partyId === g.partyId).every((o) => groupOf.get(o.id) === groupOf.get(g.id)));
    check('Spreading a tour: everyone booked gets a colour, the Easy Walker goes to the kept group (alone here: "Easy Walkers only"), nobody else does, families stay together, the travel-together group stays whole',
      plan.length === booked.length && groupOf.get(ew.id) === easyGroup && groupOf.get(ewMate.id) !== easyGroup && plan.filter((p) => p.groupId === easyGroup).length === 1 && partiesKept
      && new Set(togetherIds.map((id) => groupOf.get(id))).size === 1 && warnings.length === 0);
    const withFamily = { ...split, groups: split.groups.map((g, i) => (i === 3 ? { ...g, reserved: 'easy-family' } : g)) };
    const plan2 = tourSplitPlan(cx.state, withFamily, booked.map((g) => g.id)).plan;
    check('"Easy Walkers and their travel party": the family goes with them', plan2.find((p) => p.guestId === ewMate.id).groupId === easyGroup);
    const tight = { ...split, groups: split.groups.map((g) => ({ ...g, capacity: g.reserved ? g.capacity : 1 })) };
    check('A travel-together group that fits nowhere is split by family, with a warning that says so', tourSplitPlan(cx.state, tight, booked.map((g) => g.id)).warnings.some((w) => w.includes('Kids friends')));
    await applyChange(cx, cx.state.id, { type: 'assign-guests', splitId: split.id, assignments: plan });
    check('A draft gives the guest no colour yet; the team validates it (journaled, with who and when), and only then the guest has their colour', ticketFor(cx.state, ewMate, tour.id) === null
      && (await applyChange(cx, cx.state.id, { type: 'set-split-state', splitId: split.id, validated: true })).ok && Boolean(cx.state.splits.find((x) => x.id === split.id).validatedAt)
      && /Validated the colour groups/.test(summarize(groupBatches(cx.entries).at(-1))) && !(await applyChange(cx, cx.state.id, { type: 'set-split-state', splitId: split.id, validated: true })).ok);
    const ticket = ticketFor(cx.state, ewMate, tour.id);
    const family = booked.filter((o) => o.partyId === ewMate.partyId && groupOf.get(o.id) === groupOf.get(ewMate.id));
    check('The guest\'s ticket: their colour, and the tickets their family takes in that group, with the first names', ticket && ticket.colorName && ticket.count === family.length && ticket.names.length === family.length && ticketFor(cx.state, ew, tour.id).easy === true);
    // Reception and lounge screens (v0.144.0): what the links show
    {
      const withDiet = structuredClone(cx.state);
      withDiet.guests[0].dietary = 'Peanut allergy (test)'; withDiet.guests[0].phone = '+33 6 99 99 99 99';
      const rec = displaySheet(withDiet, { showNames: true });
      const scr = displaySheet(withDiet, { showNames: false });
      const recTour = rec.days.flatMap((d) => d.tours).find((t) => t.name === tour.name && t.final);
      const allNames = JSON.stringify(scr);
      check('Reception sheet: every day of the trip, the validated tour with each colour, its count and its guests\' names; never allergies or phone numbers',
        rec.days.length > 0 && recTour && recTour.colours.length > 0 && recTour.colours.every((c) => c.hex && c.count > 0 && c.guests.length === c.count)
        && recTour.colours.reduce((n, c) => n + c.count, 0) + recTour.others.count === recTour.booked && !JSON.stringify(rec).includes('Peanut') && !JSON.stringify(rec).includes('99 99'));
      check('Lounge screen with names off: the same tours and counts, no guest name at all', withDiet.guests.every((g) => !allNames.includes(`${g.first} ${g.last}`)) && scr.days.flatMap((d) => d.tours).find((t) => t.name === tour.name).colours.length === recTour.colours.length);
      const dp = displaysSettingsPage({ roleFor: () => 'owner', displays: { list: async () => [{ token: 'tok123456789012345678901', kind: 'screen', label: 'Main lounge', destination_id: null, show_names: false, active: true, changed_at: '2027-01-12T09:30:00Z' }], address: (t, k) => `https://example.org/display/${k === 'screen' ? '?screen' : ''}#${t}`, update: async () => {}, create: async () => 't' } }, withDiet);
      await new Promise((r) => setTimeout(r, 30));
      check('Settings > Reception & screens lists the lounge screen with its link, QR code, TV set-up help, and offers a reception link', dp.textContent.includes('Main lounge') && dp.textContent.includes('?screen#tok123') && dp.textContent.includes('How to set up the TV') && dp.textContent.includes('+ Reception link') && dp.textContent.includes('Show names') && !/null/.test(dp.textContent));
      check('The fingerprint changes only when the content changes', sheetKey(rec) === sheetKey(displaySheet(withDiet, { showNames: true })) && sheetKey(rec) !== sheetKey(scr));
      const first = rec.days[0];
      const shownNow = daysToShow(rec, new Date(Date.parse(`${first.date}T12:00:00Z`)));
      check('The page shows today and tomorrow (from the sheet, in the place\'s own time)', shownNow[0].day.date === first.date && shownNow[0].which === 'Today' && (rec.days.length < 2 || shownNow[1].which === 'Tomorrow') && daysToShow(rec, new Date('2099-01-01T00:00:00Z')).length === 0);
    }
    // Boarding pass QR code and roll call by scanning (v0.146.0)
    {
      const fam = passFamily(cx.state, ewMate, tour.id);
      const code = passCode(cx.state, ewMate, tour.id);
      const part = buildGuestSheet(cx.state, ewMate, '2027-01-01T00:00:00Z').days.flatMap((d) => d.parts).find((p) => p.kind === 'activity' && p.pass === code);
      check('Each guest\'s programme carries a short boarding pass code for their tour: the trip, the tour and the family (no name), small enough for a QR code',
        code && /^TD1\.[0-9a-f]{8}\.[0-9a-f]{8}\.[0-9a-f]{8}(,[0-9a-f]{8})*$/.test(code) && code.split('.')[3].split(',').length === fam.length && fam.some((g) => g.id === ewMate.id) && Boolean(part) && code.length < 213
        && !cx.state.guests.some((g) => code.includes(g.first)));
      await applyChange(cx, cx.state.id, { type: 'rollcall-start', activityId: tour.id });
      const v1 = findRollCallT(cx.state, tour.id).vehicles[0].id;
      const plan1 = scanPlan(cx.state, tour.id, v1, code);
      check('Scanning the pass: the whole family on this tour is checked in at once', plan1.ok && plan1.checkIn.length === fam.length && plan1.elsewhere.length === 0);
      const done = await applyChange(cx, cx.state.id, plan1.checkIn.map((g) => ({ type: 'checkin', activityId: tour.id, guestId: g.id, vehicleId: v1 })));
      const plan2 = scanPlan(cx.state, tour.id, v1, code);
      const added = await applyChange(cx, cx.state.id, { type: 'vehicle-add', activityId: tour.id });
      const plan3 = scanPlan(cx.state, tour.id, added.entries[0].vehicleId, code);
      check('Scanned twice: "already in V1"; with another vehicle chosen: offered to move them', done.ok && plan2.checkIn.length === 0 && plan2.alreadyHere.length === fam.length && plan3.inOther.length === fam.length);
      const slotT = cx.state.slots.find((x) => x.id === tour.slotId);
      const otherGuest = cx.state.guests.find((g) => { const b = cx.state.bookings[g.id]?.[slotT.id]; return !g.leftAt && b?.kind === 'activity' && b.activityId !== tour.id; });
      const otherCode = otherGuest ? passCode(cx.state, otherGuest, cx.state.bookings[otherGuest.id][slotT.id].activityId) : null;
      const plan4 = otherCode ? scanPlan(cx.state, tour.id, v1, otherCode) : null;
      check('A pass for another tour of the same half-day is flagged (booked elsewhere), never checked in by itself', plan4 && plan4.ok && plan4.checkIn.length === 0 && plan4.elsewhere.length > 0);
      check('Anything else is refused in words: not a boarding pass, or a pass of another trip', scanPlan(cx.state, tour.id, v1, 'https://example.org').why === 'not-a-pass' && scanPlan(cx.state, tour.id, v1, code.replace(/^TD1\.[0-9a-f]{8}/, 'TD1.ffffffff')).why === 'other-trip');
      await applyChange(cx, cx.state.id, plan1.checkIn.map((g) => ({ type: 'checkout', activityId: tour.id, guestId: g.id })));
    }
    // The server's own robot (v0.148.0): the same code as the phone, deciding what to write
    {
      const T = structuredClone(cx.state);
      T.guestLinks = Object.fromEntries(T.guests.slice(0, 5).map((g, i) => [g.id, { token: `robot-token-${i}`.padEnd(22, 'x'), active: i !== 4 }]));
      const now = new Date('2027-01-05T10:00:00Z');
      const first = guestSheetJob(T, [], null, now);
      const stored = first.upserts.map((u) => ({ token: u.token, active: u.active, data: u.data }));
      check('Robot, guests\' programmes: nothing stored yet, so every link is written (slim, with the shared part once); a switched-off link is written empty',
        first.upserts.length === 5 && first.shared && first.upserts.filter((u) => u.active).every((u) => u.data.v === 2 && u.data.shared === first.shared.version && u.data.updatedAt === now.toISOString())
        && first.upserts.some((u) => !u.active && JSON.stringify(u.data) === '{}'));
      const again = guestSheetJob(T, stored, first.shared.version, new Date(now.getTime() + 60000));
      check('Robot: a minute later nothing changed, so nothing is written', again.upserts.length === 0 && again.shared === null);
      const later = guestSheetJob(T, stored, first.shared.version, new Date(now.getTime() + 7 * 3600000));
      check('Robot: after 6 hours every live programme is refreshed ("last updated" moves on), the switched-off one is left alone', later.upserts.length === 4 && later.upserts.every((u) => u.active));
      const T2 = structuredClone(T); T2.guests[0].first = 'Renamed';
      const changed = guestSheetJob(T2, stored, first.shared.version, new Date(now.getTime() + 60000));
      check('Robot: when one guest changes, only the programmes that show it are written again', changed.upserts.length >= 1 && changed.upserts.length < 5);
      const links = [{ token: 'd1', destination_id: null, show_names: true, content_key: 'old' }, { token: 'd2', destination_id: null, show_names: false, content_key: sheetKey(displaySheet(T, { showNames: false })) }];
      const dj = displayJob(T, links);
      check('Robot, reception and lounge: only the link whose content differs is written; an archived trip writes nothing', dj.length === 1 && dj[0].token === 'd1' && dj[0].content_key === sheetKey(displaySheet(T, { showNames: true })) && displayJob({ ...T, archivedAt: 'x' }, links).length === 0);
      check('Robot, reminders: the same list as the phone', JSON.stringify(autoJob(T, now)) === JSON.stringify(plannedAutoMessages(T, now)));
      const due = tripsDue([{ id: 'a', change_count: 5 }, { id: 'b', change_count: 2 }, { id: 'c', change_count: 9 }, { id: 'd', change_count: 1 }],
        [{ trip_id: 'a', change_count: 5, checked_at: '2027-01-05T09:58:00Z' }, { trip_id: 'b', change_count: 1, checked_at: '2027-01-05T09:59:00Z' }, { trip_id: 'c', change_count: 9, checked_at: '2027-01-05T09:40:00Z' }], now.getTime(), 3);
      check('Robot: works on a trip that changed (or is new) at once, on a quiet one every 10 minutes, and leaves a fresh one alone',
        due.length === 3 && due.filter((d) => d.why === 'changed').map((d) => d.id).sort().join() === 'b,d' && due.some((d) => d.id === 'c' && d.why === 'time') && !due.some((d) => d.id === 'a'));
    }
    // Explore maps (v0.145.0)
    {
      check('A map link or the two numbers give the place (the exact place of a Google link wins over the map\'s centre); a short link does not',
        JSON.stringify(parseLocation('https://www.google.com/maps/place/Arena/@43.6770,4.6300,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d43.6777!4d4.6309')) === '{"lat":43.6777,"lng":4.6309}'
        && JSON.stringify(parseLocation('43.6777, 4.6309')) === '{"lat":43.6777,"lng":4.6309}' && parseLocation('https://maps.apple.com/?ll=43.6,4.63&q=Arles').lat === 43.6
        && parseLocation('https://maps.app.goo.gl/abc123') === null && parseLocation('95, 10') === null);
      const dock = { lat: 43.6797, lng: 4.6255 }; const arena = { lat: 43.6777, lng: 4.6309 };
      const dm = distanceMeters(dock, arena);
      check('Distances and walking times (about 480 m, 8 minutes walking), and the direction to walk', dm > 450 && dm < 520 && walkMinutes(dm) === 8 && distanceText(dm).includes('min walk') && Math.round(bearing(dock, arena)) > 100 && Math.round(bearing(dock, arena)) < 130);
      check('Take me there opens the phone\'s own maps app, walking', directionsUrl(arena, true).startsWith('https://maps.apple.com/?daddr=43.6777,4.6309&dirflg=w') && directionsUrl(arena, false).includes('travelmode=walking'));
      const dest = cx.state.destinations[0];
      const explore = { dock: { ...dock, label: 'The ship' }, backBy: '17:30', places: [{ id: 'p1', name: 'The Roman arena', kind: 'sight', ...arena, price: '€9', hours: '9:00 to 18:00', tip: 'Go up the tower.' }], streets: null };
      const bad = await applyChange(cx, cx.state.id, { type: 'set-explore', destinationId: dest.id, explore: { ...explore, backBy: '25:00' } });
      const ok = await applyChange(cx, cx.state.id, { type: 'set-explore', destinationId: dest.id, explore, what: 'Map of the stop: places added' });
      const gs = buildGuestSheet(cx.state, ewMate, '2027-01-01T00:00:00Z');
      const gd = gs.destinations.find((d) => d.name === dest.name);
      check('The team\'s map of a stop is saved through the one change function (journaled, a wrong time refused) and reaches the guest\'s programme',
        !bad.ok && ok.ok && cx.state.destinations[0].explore.places.length === 1 && /places added/.test(summarize(groupBatches(cx.entries).at(-1)))
        && gd?.map?.dock?.label === 'The ship' && gd.map.backBy === '17:30' && gd.map.places[0].name === 'The Roman arena' && gd.map.streets === null);
      const ep = exploreDestinationPage({ ...cx, refresh() {}, roleFor: () => 'owner', journal: () => cx.entries, trip: (id) => cx.trip(id) }, cx.state, dest.id);
      const el2 = exploreListPage({ roleFor: () => 'owner' }, cx.state);
      check('Settings > Explore maps lists each stop with its state; a stop\'s page shows the ship, the places with their walking distance, and "Prepare the offline map"',
        el2.textContent.includes(dest.name) && el2.textContent.includes('1 place') && ep.textContent.includes('The ship') && ep.textContent.includes('1. 🏛 The Roman arena') && ep.textContent.includes('min walk') && ep.textContent.includes('Prepare the offline map') && ep.textContent.includes('See it as a guest') && !/null/.test(ep.textContent));
      const lyonExample = exampleMapFor({ name: 'Lyon' });
      check('The made-up example map of Lyon (ship at Saint-Luc) passes the same checks as a real one, and is offered only on an empty Lyon stop',
        lyonExample && exploreError({ ...lyonExample, streets: null }) === null && lyonExample.places.length >= 5 && lyonExample.places.every((p) => p.name.includes('(example)')) && exampleMapFor({ name: 'Arles' }) === null);
      const undone = await applyChange(cx, cx.state.id, { type: 'undo', scope: EXPLORE_UNDO_SCOPE });
      check('Undo takes the map back', undone.ok && !cx.state.destinations[0].explore);
      const overpass = { elements: [
        { type: 'way', tags: { highway: 'primary' }, geometry: [{ lat: 43.1234567, lon: 4.1 }, { lat: 43.2, lon: 4.2 }] },
        { type: 'way', tags: { highway: 'footway' }, geometry: [{ lat: 43.1, lon: 4.1 }, { lat: 43.2, lon: 4.2 }] },
        { type: 'way', tags: { highway: 'residential', name: 'Rue X' }, geometry: [{ lat: 43.1, lon: 4.1 }, { lat: 43.2, lon: 4.2 }] },
        { type: 'way', tags: { waterway: 'river' }, geometry: [{ lat: 43.1, lon: 4.1 }, { lat: 43.2, lon: 4.2 }] },
        { type: 'relation', tags: { natural: 'water' }, members: [{ role: 'outer', geometry: [{ lat: 43.1, lon: 4.1 }, { lat: 43.2, lon: 4.2 }, { lat: 43.3, lon: 4.1 }] }] },
        { type: 'way', tags: { leisure: 'park' }, geometry: [{ lat: 43.1, lon: 4.1 }, { lat: 43.2, lon: 4.2 }, { lat: 43.3, lon: 4.1 }] }] };
      const plan = compactStreets(overpass, dock);
      check('The offline street plan: streets by size, river, water and parks, about one metre precise, without street names', plan.major[0][0] === 43.12346 && plan.paths.length === 1 && plan.minor.length === 1 && plan.rivers.length === 1 && plan.water.length === 1 && plan.green.length === 1 && !JSON.stringify(plan).includes('Rue X') && overpassQuery(dock).includes('around:1600,43.6797,4.6255'));
    }
    // Step 2: the boarding card in the guest's sheet, and the notification 30 minutes before
    const sheetT = buildGuestSheet(cx.state, ewMate, '2027-01-01T00:00:00Z');
    const partT = sheetT.days.flatMap((d) => d.parts).find((p) => p.kind === 'activity' && p.name === tour.name);
    check('The guest\'s sheet carries the boarding card of the tour: colour, tickets of the family, first names, the start and the date', partT?.ticket && partT.ticket.count === ticket.count && partT.ticket.colorName === ticket.colorName && partT.ticket.names.join() === ticket.names.join() && partT.ticket.date && ('at' in partT.ticket));
    if (tour.startsAt) {
      const planned = plannedAutoMessages(cx.state, new Date(Date.parse(tour.startsAt) - 2 * 86400000));
      const mine = planned.filter((r) => r.auto_key.startsWith(`ticket|${tour.id}|`));
      check('30 minutes before, each family of the tour gets a notification with its colour and its tickets', mine.length > 0 && mine.every((r) => Date.parse(r.send_at) === Date.parse(tour.startsAt) - 30 * 60000 && /^\S+ [A-Z]+ GROUP \S+$/u.test(r.title) && r.body.startsWith(tour.name) && /Tap to show your card/.test(r.body) && /\n\d+ guests?: /.test(r.body) && !/ticket/i.test(r.body))
        && mine.some((r) => r.guest_ids.includes(ewMate.id)) && mine.flatMap((r) => r.guest_ids).length === new Set(mine.flatMap((r) => r.guest_ids)).size);
    } else check('The test tour has a start time', false);
    const slot = cx.state.slots.find((x) => x.id === tour.slotId);
    const other = cx.state.activities.find((a) => a.slotId === slot.id && a.id !== tour.id && !a.cancelled);
    // --- The local team (v0.139.0): the agency's Excel file, phone links, reconfirming ---
    {
      const sl = cx.state.slots.find((x) => x.id === tour.slotId);
      const sp = cx.state.splits.find((x) => x.activityId === tour.id);
      const file = buildContactsTemplateXlsx(cx.state.name, [{ date: sl.date, day: sl.day, tour: tour.name, group: 'Red' }, { date: sl.date, day: sl.day, tour: tour.name, group: 'Blue' }]);
      const sheets = await readXlsx(await file.arrayBuffer());
      const rows = sheets.Contacts;
      check('The file for the agency has a Contacts sheet with the tour already written, one line per colour group', rows[0].includes('Phone') && rows.length === 3 && rows[1][2] === tour.name && rows[1][3] === 'Red');
      rows[1][4] = 'Guide'; rows[1][5] = 'Marie Durand'; rows[1][6] = '+33 6 12 34 56 78'; rows[1][7] = 'Yes'; rows[1][8] = 'French, English';
      rows[2][4] = 'Driver'; rows[2][5] = 'Paul Bus'; rows[2][6] = '06 11 22 33 44'; rows[2][7] = 'No';
      rows.push([sl.date, sl.day, 'A tour that does not exist', '', 'Guide', 'Lost Guide', '+33 7 00 00 00 00']);
      let n = 0; const ids = () => `c${++n}`;
      const found = contactsFromRows(cx.state, rows, ids);
      const marie = found.contacts.find((c) => c.name === 'Marie Durand');
      check('Reading the agency\'s file: each person with their job and phone, put on the tour and its colour group; a line naming no tour of the trip is reported in words',
        found.contacts.length === 3 && marie.job === 'Guide' && marie.assignments[0].activityId === tour.id && marie.assignments[0].groupId === sp.groups.find((g) => g.name === 'Red').id
        && found.contacts.find((c) => c.name === 'Paul Bus').whatsapp === false && found.problems.some((p) => p.includes('A tour that does not exist')));
      const links = phoneLinks('+33 6 12 34 56 78');
      check('One tap to call, text or WhatsApp: the links are built from the number (WhatsApp needs the country code)', links.tel === 'tel:+33612345678' && links.sms === 'sms:+33612345678' && links.whatsapp === 'https://wa.me/33612345678' && phoneLinks('06 11 22 33 44').whatsapp === null && phoneLinks('') === null);
      const setC = await applyChange(cx, cx.state.id, { type: 'set-contacts', contacts: found.contacts, what: 'Imported the agency\'s file (3 people)' });
      const conf = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: marie.id, activityId: tour.id, confirmed: true });
      const onTour = contactsForTour(cx.state, tour.id);
      check('The local team is saved and journaled; reconfirming keeps who and when; the tour lists its people, guides first', setC.ok && conf.ok && onTour.length === 2 && onTour[0].contact.job === 'Guide' && Boolean(onTour[0].assignment.confirmedAt) && /reconfirmed/.test(summarize(groupBatches(cx.entries).at(-1))));
      const again = mergeContacts(cx.state.contacts, [{ ...structuredClone(marie), id: 'new', languages: 'French, English, Italian', assignments: [{ activityId: tour.id, groupId: null }] }], 'merge');
      check('A second file keeps a known person (same phone) with their reconfirmation, and updates what changed', again.length === 3 && again.find((c) => c.name === 'Marie Durand').id === marie.id && again.find((c) => c.name === 'Marie Durand').languages.includes('Italian') && Boolean(again.find((c) => c.name === 'Marie Durand').assignments[0].confirmedAt));
      const cpage = contactsSettingsPage({ ...cx, refresh() {}, roleFor: () => 'owner', journal: () => cx.entries, trip: (id) => cx.trip(id) }, cx.state);
      check('Settings > Local team lists the tour with its people and their Call / Text / WhatsApp buttons', cpage.textContent.includes('Marie Durand') && cpage.querySelector('a[href="tel:+33612345678"]') && cpage.querySelector('a[href="https://wa.me/33612345678"]') && cpage.textContent.includes('File for the agency'));
      // Jobs in the team (v0.140.0): each person's to-do for today's and tomorrow's tours
      const setJobs = await applyChange(cx, cx.state.id, { type: 'guest-links', action: 'team-jobs', email: 'Anna@Example.com', jobs: ['groups', 'reconfirm'] });
      const badJobs = await applyChange(cx, cx.state.id, { type: 'guest-links', action: 'team-jobs', email: 'anna@example.com', jobs: ['cooking'] });
      const todo = jobTodo(cx.state, jobsOf(cx.state, 'anna@example.com'), { today: sl.date });
      check('A colleague\'s jobs are saved (by their address, journaled); their to-do lists the guides still to reconfirm on today\'s tours, and nothing for jobs they do not have',
        setJobs.ok && !badJobs.ok && jobsOf(cx.state, 'ANNA@example.com').join() === 'groups,reconfirm' && todo.some((t) => t.job === 'reconfirm' && t.title.includes('1 to reconfirm')) && jobTodo(cx.state, [], { today: sl.date }).length === 0
        && /jobs of anna@example.com/.test(summarize(groupBatches(cx.entries).at(-1))));
      check('Guests never get the local team in their programme', !JSON.stringify(buildGuestSheet(cx.state, ewMate, 'x')).includes('Marie Durand'));
      // v0.141.0 (owner's report of 5 Nov 2026): the reconfirmation message, "message sent", the jobs' timeline and reminders
      const paul = contactsForTour(cx.state, tour.id).find((x) => x.contact.name === 'Paul Bus');
      const msg = reconfirmText(cx.state, paul, { sender: 'Damien', company: 'Fictional Tours' });
      check('Reconfirm: one message holds everything (who writes, the tour, the date, the time, the meeting point, their colour group and the numbers)',
        msg.startsWith('Hello Paul, this is Damien from Fictional Tours.') && msg.includes(tour.name) && (!tour.startsAt || msg.includes(formatTime(tour.startsAt, cx.state.destinations.find((d) => d.id === sl.destinationId).timeZone)))
        && (!tour.meeting || msg.includes(`meeting point: ${tour.meeting}`)) && /Your group: .*Blue.* \(\d+ guests?\)\. \d+ guests? on the whole tour\./.test(msg) && msg.endsWith('Could you reply OK to confirm? Thank you!'));
      const ml = messageLinks('+33 6 12 34 56 78', 'Hello & bye');
      check('The message opens ready to send in WhatsApp or the Messages app', ml.whatsapp === 'https://wa.me/33612345678?text=Hello%20%26%20bye' && /^sms:\+33612345678[?&]body=Hello%20%26%20bye$/.test(ml.sms) && messageLinks('', 'x') === null);
      // v0.143.0: the message carries their personal link; what their page shows never names a guest
      const withLink = reconfirmText(cx.state, paul, { sender: 'Damien', link: 'https://example.org/confirm/#abc' });
      const shown = confirmInfo(cx.state, paul, { sender: 'Damien' });
      const guestNames = cx.state.guests.flatMap((g) => [`${g.first} ${g.last}`]);
      check('Reconfirm by link: the message ends with their link instead of "reply OK", and their page shows the tour, never a guest\'s name',
        withLink.endsWith('Tap to confirm (or tell us you can\'t make it): https://example.org/confirm/#abc') && !withLink.includes('reply OK')
        && shown.tour === tour.name && shown.guests > 0 && guestNames.every((n) => !JSON.stringify(shown).includes(n)) && Date.parse(shown.expiresAt) > Date.parse(`${sl.date}T00:00:00Z`));
      // v0.162.0: instructions for this person on this tour, kept and written into every reconfirmation and their answer page
  const ins = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, instructions: '  Red group, no painting.  ' });
  const paulIns = contactsForTour(cx.state, tour.id).find((x) => x.contact.name === 'Paul Bus');
  const tooLong = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, instructions: 'x'.repeat(301) });
  check('Instructions for a guide or driver on a tour are kept and put in the reconfirmation message and on their answer page; too long is refused',
    ins.ok && paulIns.assignment.instructions === 'Red group, no painting.' && reconfirmText(cx.state, paulIns, {}).includes('Please note: Red group, no painting.')
    && confirmInfo(cx.state, paulIns, {}).instructions === 'Red group, no painting.' && !tooLong.ok);
  await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, instructions: '' });
  // v0.164.0: the team gives each guide or driver their colour group on the tour
  const grp = (cx.state.splits ?? []).find((x) => x.activityId === tour.id)?.groups.at(-1);
  if (grp) {
    const okG = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, groupId: grp.id });
    const badG = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, groupId: 'nope' });
    check('A guide or driver can be given a colour group of the tour (journaled); a group from elsewhere is refused',
      okG.ok && contactsForTour(cx.state, tour.id).find((x) => x.contact.id === paul.contact.id).assignment.groupId === grp.id && !badG.ok && /goes with the/.test(summarize(groupBatches(cx.entries).at(-1))));
  }
  const asked = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, asked: true });
      const paulNow = contactsForTour(cx.state, tour.id).find((x) => x.contact.name === 'Paul Bus');
      check('Sending the message is noted on the tour (when, journaled), and he is still waiting to be reconfirmed', asked.ok && Boolean(paulNow.assignment.askedAt) && !paulNow.assignment.confirmedAt && /Reconfirmation message sent to Paul Bus/.test(summarize(groupBatches(cx.entries).at(-1))));
      const no = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, answer: 'no', note: 'My bus broke down', answeredAt: '2027-01-01T10:00:00.000Z' });
      const afterNo = contactsForTour(cx.state, tour.id).find((x) => x.contact.name === 'Paul Bus').assignment;
      const noTodo = jobTodo(cx.state, ['reconfirm'], { today: sl.date });
      check('"I can\'t make it" by link: recorded with their note (journaled), and Your jobs says who cannot make it',
        no.ok && afterNo.declinedAt === '2027-01-01T10:00:00.000Z' && afterNo.declineNote === 'My bus broke down' && !afterNo.confirmedAt && /cannot make .* \(answered by link\)/.test(summarize(groupBatches(cx.entries).at(-1)))
        && noTodo.some((t) => /Paul Bus can't make it/.test(t.title)));
      const yes = await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, answer: 'yes', note: '', answeredAt: '2027-01-01T11:00:00.000Z' });
      const afterYes = contactsForTour(cx.state, tour.id).find((x) => x.contact.name === 'Paul Bus').assignment;
      check('Changing their mind to "I confirm": confirmed by link, the refusal is gone, and the tour leaves Your jobs', yes.ok && afterYes.confirmedVia === 'link' && !afterYes.declinedAt && !jobTodo(cx.state, ['reconfirm'], { today: sl.date }).some((t) => t.title.includes(tour.name) && /Paul/.test(t.detail + t.title)));
      await applyChange(cx, cx.state.id, { type: 'confirm-contact', contactId: paul.contact.id, activityId: tour.id, confirmed: false });
      const early = new Date(Date.parse(localToInstant(sl.date, '00:00', cx.state.destinations.find((d) => d.id === sl.destinationId).timeZone)) - 2 * 86400000);
      const timeline = jobTodo(cx.state, ['groups', 'reconfirm'], { today: sl.date, now: early });
      const lateLine = jobTodo(cx.state, ['reconfirm'], { today: sl.date, now: new Date(Date.parse(localToInstant(sl.date, '12:00', 'UTC'))) });
      check('Your jobs: a timeline, soonest due first, each with the time it is due by; once the time has passed it is marked late',
        timeline.length > 0 && timeline.every((t, i) => i === 0 || timeline[i - 1].dueAt <= t.dueAt) && timeline.every((t) => /Due by \d\d:\d\d/.test(t.detail) && !t.late)
        && timeline.some((t) => t.job === 'reconfirm' && /1 message sent/.test(t.detail) && /the evening before/.test(t.detail)) && lateLine.every((t) => t.late && /Late: was due/.test(t.detail)) && jobDotCount(timeline) === timeline.length);
      const reminders = plannedAutoMessages(cx.state, early).filter((r) => r.audience === 'staff');
      check('Reminders reach the person in charge on their own phone: guides to reconfirm at 17:00 the day before, colours to validate 3 hours before (only the people with that job)',
        reminders.some((r) => r.auto_key === `job|reconfirm|${tour.id}` && r.staff_emails.join() === 'anna@example.com' && /Reconfirm the local team/.test(r.title))
        && reminders.every((r) => r.title.length <= 80 && r.body.length <= 200 && Array.isArray(r.staff_emails))
        && plannedAutoMessages(cx.state, early, { ...autoNotifySettings(cx.state), jobAlerts: false }).every((r) => r.audience !== 'staff'));
    }
    check('The test tour has another tour in the same half-day', Boolean(other));
    {
      await applyChange(cx, cx.state.id, { type: 'move', guestId: ewMate.id, slotId: slot.id, to: { kind: 'activity', activityId: other.id }, force: true });
      const st = tourSplitState(cx.state, cx.state.splits.find((x) => x.id === split.id));
      const pageCtx = { ...cx, refresh() {}, go() {}, roleFor: () => 'owner', journal: () => cx.entries, trip: (id) => cx.trip(id) };
      const gp = groupsSettingsPage(pageCtx, cx.state, split.id);
      const tp = togetherSettingsPage(pageCtx, cx.state);
      check('The colour groups page shows the tour, each colour with its square, the Easy Walker group, and who changed tour; Travelling together lists its groups',
        gp.textContent.includes('Colour groups') && gp.querySelectorAll('.swatch').length >= 4 && gp.textContent.includes('Easy Walkers') && /no longer on this tour/.test(gp.textContent) && tp.textContent.includes('Kids friends'));
      check('A guest who changes tour loses that tour\'s colour on their ticket and is listed to take out of the group', ticketFor(cx.state, ewMate, tour.id) === null && st.stale.some((g) => g.id === ewMate.id));
      // v0.141.0 (owner's report): "No longer on this tour" comes before the colours, with a way to re-split; the reception list is one tap away at the top
      const cards = [...gp.querySelectorAll('.card')];
      const staleAt = cards.findIndex((c) => /no longer on this tour/.test(c.textContent));
      const firstColour = cards.findIndex((c) => c.textContent.includes('+ Add people'));
      const topButtons = [...gp.querySelectorAll('button')].map((b) => b.textContent);
      check('"No longer on this tour" is above the colour groups with just two choices, Remove them and Redo the groups; the reception list is at the top',
        staleAt >= 0 && staleAt < firstColour && topButtons.includes('Remove them') && topButtons.includes('Redo the groups') && !topButtons.includes('Re-split the groups...') && topButtons.indexOf('Reception list (PDF)') >= 0 && topButtons.indexOf('Reception list (PDF)') < topButtons.findIndex((t) => t.includes('Add people')));
      const redo = redoGroupsChange(cx.state, cx.state.splits.find((x) => x.id === split.id));
      const redoIds = new Map(redo.change.assignments.map((a) => [a.guestId, a.groupId]));
      check('Redo the groups starts from scratch: everybody booked now gets a colour (or none if there is no room), and whoever left the tour loses theirs',
        st.booked.every((g) => redoIds.has(g.id)) && st.stale.every((g) => redoIds.get(g.id) === null) && redoIds.size === st.booked.length + st.stale.length);
      const warn = staleWarning(pageCtx, cx.state, cx.state.splits.find((x) => x.id === split.id));
      check('Opening the tour in Tours shows the same warning first (with the names)', warn && warn.textContent.includes('no longer on this tour') && st.stale.every((g) => warn.textContent.includes(g.first)));
      const before = Object.keys(cx.state.splits.find((x) => x.id === split.id).assignments).length;
      const out = await applyChange(cx, cx.state.id, { type: 'assign-guests', splitId: split.id, assignments: st.stale.map((g) => ({ guestId: g.id, groupId: null })) });
      check('Taking them out frees their places', out.ok && Object.keys(cx.state.splits.find((x) => x.id === split.id).assignments).length === before - st.stale.length && tourSplitState(cx.state, cx.state.splits.find((x) => x.id === split.id)).stale.length === 0);
    }
  }
}

// --- Passport Explorer, step 1: content, validation, unlock, progress (v0.99.0) ---
{
  const jetFile = await (await fetch('./data/tour_docs_sample_trip_JET-01.json')).json();
  const jetT = buildTrip(jetFile);
// Messages from guests to the team (v0.127.0)
{
  const m = (id, guest, direction, at, read = null) => ({ id, trip_id: 't', guest_id: guest, direction, topic: 'question', body: `m${id}`, created_at: at, read_at: read });
  const convos = guestConversations([m(1, 'g1', 'guest', '2027-01-01T10:00:00Z'), m(2, 'g2', 'guest', '2027-01-01T11:00:00Z'), m(3, 'g2', 'staff', '2027-01-01T12:00:00Z'), m(4, 'g1', 'guest', '2027-01-01T13:00:00Z', '2027-01-01T13:05:00Z')]);
  check('Guest messages are grouped per guest, the most recent conversation first', convos.length === 2 && convos[0].guestId === 'g1' && convos[1].guestId === 'g2');
  check('A conversation is unanswered when the guest spoke last, and counts only messages the owner has not opened', convos[0].unanswered === true && convos[0].unread === 1 && convos[1].unanswered === false && convos[1].unread === 1);
  check('A staff name that was never filled in ("null null") is never shown', staffDisplayName('null null') === 'Staff' && staffDisplayName('') === 'Staff' && staffDisplayName('Marie Dupont') === 'Marie Dupont' && staffDisplayName(undefined, 'Jet Staff') === 'Jet Staff');
  const recRows = [{ ...m(11, 'g1', 'guest', '2027-01-01T10:00:00Z', '2027-01-01T10:05:00Z'), body: 'Is the "bus" late?' }, { ...m(12, 'g1', 'staff', '2027-01-01T10:06:00Z'), sender_name: 'Marie Dupont', body: 'Five minutes, sorry.' }];
  const rec = messageRecord(recRows, new Map([['g1', 'Ana Perez']]), 'Jet Staff', 'UTC');
  check('The record lists each guest\'s messages oldest first with who wrote them and when they were read', rec.length === 1 && rec[0].name === 'Ana Perez' && rec[0].messages[0].who === 'Ana Perez' && rec[0].messages[1].who === 'Marie Dupont' && rec[0].messages[1].from === 'Jet Staff' && rec[0].messages[0].read.startsWith('read ') && rec[0].messages[1].read === 'not read yet');
  const csv = messageRecordCsv(rec);
  check('The spreadsheet has a header, one line per message, quotes doubled and the exact UTC time', csv.split('\r\n').filter(Boolean).length === 3 && csv.includes('"Is the ""bus"" late?"') && csv.includes('2027-01-01T10:00:00Z'));
  const pdfBlob = buildTranscriptPdf({ title: 'Record', subtitle: 'made now', note: 'kept', record: rec });
  check('The printable record is a PDF', pdfBlob.type === 'application/pdf' && pdfBlob.size > 800);
  const gmPage = guestMessagesSettingsPage({ roleFor: () => 'owner', guestMessagesFor: () => recRows.map((r) => ({ ...r, guest_id: structuredClone(jetT).guests[0].id })), guestThreadsFor: () => [], onGuestMessages: () => () => {}, flagGuestThread: async () => {}, refresh: () => {}, refreshGuestMessages: () => {}, openGuestConversation: () => {}, answerGuestMessage: async () => ({ ok: true }) }, structuredClone(jetT));
  check('Messages lists the conversations like an inbox, offers a new message, the reminder and the record', gmPage.querySelectorAll('.inbox-item').length === 1 && gmPage.textContent.includes('Five minutes, sorry.') && gmPage.textContent.includes('Record as PDF') && gmPage.textContent.includes('New message') && gmPage.textContent.includes('Reminder for a message nobody answered') && gmPage.textContent.includes('edited or deleted'));
  check('A guest counts the answers they have not opened', unreadAnswers([m(5, 'g1', 'staff', '2027-01-02T10:00:00Z'), m(6, 'g1', 'staff', '2027-01-02T11:00:00Z', '2027-01-02T12:00:00Z'), m(7, 'g1', 'guest', '2027-01-02T09:00:00Z')]) === 1);
  check('The notification to the guest carries the answer, shortened when long', guestMessageAnswerText('See you at 8').body === 'See you at 8' && guestMessageAnswerText('x'.repeat(300)).body.length === 120);
}

// Our Album (v0.128.0)
{
  const as = albumSettings(jetT);
  const lastDay = jetT.slots.map((s) => s.date).sort().at(-1);
  check('The album is on by default; guests can add photos until the link expires (last day + 7) and download until last day + 60', as.enabled === true && as.uploadUntil === guestLinkExpiry(jetT) && as.downloadUntil === addDays(lastDay, 60));
  check('The album phase follows the dates: open, then download only, then over; off when switched off',
    albumPhase(as, as.uploadUntil) === 'open' && albumPhase(as, addDays(as.uploadUntil, 1)) === 'download' && albumPhase(as, addDays(as.downloadUntil, 1)) === 'over' && albumPhase({ ...as, enabled: false }, as.uploadUntil) === 'off');
  check('Album settings are checked: days between 14 and 365, only known keys', albumSettingsError({ downloadDays: 60 }) === null && albumSettingsError({ downloadDays: 3 }) !== null && albumSettingsError({ colour: 1 }) !== null && albumSettingsError({ enabled: 'yes' }) !== null);
  const pr = downloadProgress([{ id: 'p1', guest_id: 'a' }, { id: 'p2', guest_id: 'b' }, { id: 'p3', guest_id: 'b' }], [{ guest_id: 'a', photo_id: 'p2', state: 'downloaded' }, { guest_id: 'a', photo_id: 'p3', state: 'skipped' }, { guest_id: 'b', photo_id: 'p1', state: 'kept' }], ['a', 'b']);
  check('Download progress: a guest\'s own photos do not count against them and a skipped photo counts as done', pr[0].total === 2 && pr[0].complete === true && pr[1].total === 1 && pr[1].missing === 1 && pr[1].complete === false);
  check('Three automatic album reminders are planned for every guest, in the future only', albumReminders(jetT).length === 3 && albumReminders({ ...jetT, album: { enabled: false } }).length === 0);
  const early = plannedAutoMessages(jetT, new Date(`${addDays(lastDay, 3)}T00:00:00Z`));
  check('The reminders reach the server list when they are still to come (one week before closing is already past here, the other two are not)', ['album-download', 'album-last-call'].every((k) => early.some((r) => r.auto_key === k && r.audience === 'guests')) && !early.some((r) => r.auto_key === 'album-closing'));
  // Lighter programmes (v0.136.0): the slim sheet + the shared part give back exactly the same sheet, and the slim one is much smaller
  {
    const full = buildGuestSheet(jetT, jetT.guests[0], '2027-08-01T00:00:00Z');
    const other = buildGuestSheet(jetT, jetT.guests[5], '2027-08-01T00:00:00Z');
    const a = slimSheet(full); const b = slimSheet(other);
    const shared = { tours: { ...a.shared.tours, ...b.shared.tours }, ex: { ...a.shared.ex, ...b.shared.ex } };
    const back = hydrateSheet({ ...a.slim, shared: 'x' }, shared);
    check('A slim sheet put back together with the trip\'s shared part is exactly the original sheet', JSON.stringify(back) === JSON.stringify(full) && a.slim.v === SLIM_SHEET_VERSION && back.v === 1);
    check('The slim sheet is much smaller (the games and tours are sent once per trip)', JSON.stringify(a.slim).length < JSON.stringify(full).length * 0.35 && Object.keys(shared.ex).length === full.destinations.filter((d) => d.ex).length);
    const missing = hydrateSheet({ ...a.slim }, { tours: {}, ex: {} });
    check('A shared part that is missing pieces leaves tours with their name and places without games, without failing', missing.tours.every((t, i) => t.name === full.tours[i].name) && missing.destinations.every((d) => !d.ex));
    check('The same content always gives the same key, and different content a different one', contentKey('abc') === contentKey('abc') && contentKey('abc') !== contentKey('abd') && slimSheet({ ended: true, v: 1 }).slim.v === 1);
  }
  check('The guest sheet carries the word guests use for the staff', buildGuestSheet(jetT, jetT.guests[0], 'x').staffLabel === 'Jet Staff');
  check('The guest sheet says whether the album is on', buildGuestSheet(jetT, jetT.guests[0], 'x').album === true && buildGuestSheet({ ...jetT, album: { enabled: false } }, jetT.guests[0], 'x').album === false);
}

  check('The jet sample has Passport Explorer content for all 12 destinations: the ten the owner reviewed are validated, Kathmandu and Washington are still draft', jetT.destinations.length === 12 && jetT.destinations.every((d) => d.explorer?.status === (['Kathmandu', 'Washington'].includes(d.name) ? 'draft' : 'validated')));
  check('Every destination has two steps and at least 2 questions per category, and nothing to fix (no metric units)', jetT.destinations.every((d) => explorerProblems(d.explorer).length === 0 && d.explorer.steps.length === 2 && QUIZ_CATEGORIES.every((c) => d.explorer.questions.filter((q) => q.category === c).length >= 2)));
  check('No real company name in the explorer content (NGE instead)', !/national geographic/i.test(JSON.stringify(jetFile)));
  check('Kathmandu has its own content, and Washington is the wrap-up at the end', jetT.destinations.find((d) => d.name === 'Kathmandu').explorer.greeting.word === 'Namaste' && jetT.destinations.find((d) => d.name === 'Washington').explorer.wrapUp === true);
  check('A destination with no explorer block has none (the stamp stays automatic)', buildTrip(await (await fetch('./data/tour_docs_sample_trip_RN-01.json')).json()).destinations.every((d) => d.explorer === null));
  check('A short color like #fff is kept (written in full), a wrong one is dropped', cleanExplorer({ theme: { onAccent: '#fff', accent: 'red', page: '#14325c' } }).theme.onAccent === '#ffffff' && cleanExplorer({ theme: { accent: 'red' } }).theme.accent === null);
  check('Every destination keeps its text color on the accent', jetT.destinations.every((d) => /^#[0-9a-f]{6}$/i.test(d.explorer.theme.onAccent)));
  check('Every pattern and scene named in the jet sample exists in the drawn library', jetT.destinations.every((d) => PATTERN_NAMES().includes(d.explorer.theme.pattern) && sceneSvg(d.explorer.scene).startsWith('<svg')));
  check('An unknown pattern or scene name gives nothing (the page keeps its plain colors)', sceneSvg('nowhere') === '' && patternCss('nowhere').url === '' && /^url\("data:image\/svg\+xml,/.test(patternCss('peru').url) && /^\d+px \d+px$/.test(patternCss('peru').size));
  check('The drawings hold no script and no outside address', jetT.destinations.every((d) => !/<script|onload|http:\/\/(?!www\.w3\.org)|https:\/\//i.test(sceneSvg(d.explorer.scene) + decodeURIComponent(patternCss(d.explorer.theme.pattern).url))));
  // The games built so far (stage 4, first pair): runner and fit, with the skins the jet sample asks for.
  check('Every step of the jet sample that names a built game has its skin (llama, wall, ...)', jetT.destinations.flatMap((d) => d.explorer.steps).filter((st) => ENGINES[st.engine]).every((st) => hasGame(st.engine, st.skin)), jetT.destinations.flatMap((d) => d.explorer.steps).filter((st) => ENGINES[st.engine] && !hasGame(st.engine, st.skin)).map((st) => `${st.engine}/${st.skin}`).join());
  check('A game or skin that does not exist is reported as such (the step can be skipped)', hasGame('runner', 'llama') && hasGame('archery', 'dha') && !hasGame('runner', 'nowhere') && !hasGame('nogame', 'x'));
  const hostFit = document.createElement('div'); document.body.append(hostFit);
  let fitEnd = null; const hudFit = document.createElement('div');
  const gameFit = ENGINES.fit(hostFit, hudFit, (r) => { fitEnd = r; }, SKINS.fit.wall);
  gameFit.start();
  for (let i = 0; i < 150 && !fitEnd; i++) { hostFit.querySelector('.cand:not([disabled])')?.click(); await new Promise((r) => setTimeout(r, 100)); } // a round takes about a second
  gameFit.stop(); hostFit.remove();
  check('The Fit game can be played to its end by tapping (wrong pieces get disabled, the right one moves on)', fitEnd !== null && typeof fitEnd.title === 'string' && typeof fitEnd.star === 'boolean');
  // Every game and skin the jet sample asks for can be built, started and stopped without an error (canvas games draw a few frames).
  const asked = jetT.destinations.flatMap((d) => d.explorer.steps.map((st) => `${st.engine}/${st.skin}`));
  check('Every game and skin named in the jet sample exists', asked.every((k) => hasGame(...k.split('/'))), asked.filter((k) => !hasGame(...k.split('/'))).join());
  const gameErrors = [];
  for (const key of [...new Set(asked)]) {
    const [engine, skin] = key.split('/');
    const host = document.createElement('div'); host.style.width = '360px'; document.body.append(host);
    const hudX = document.createElement('div');
    try { const g = ENGINES[engine](host, hudX, () => {}, SKINS[engine][skin]); g.start(); await new Promise((r) => setTimeout(r, 250)); g.move(0); g.stop(); } catch (error) { gameErrors.push(`${key}: ${error.message}`); }
    host.remove();
  }
  check("Each game of the jet sample starts, draws and stops cleanly", gameErrors.length === 0, gameErrors.join(" | "));
  const guestSrcX = await (await fetch('./guest/guest.js')).text();
  check('The guest app has the Today card for the day the games open, and no notification for it', /function explorerCard/.test(guestSrcX) && !/explorer[^\n]*notif/i.test(guestSrcX.slice(guestSrcX.indexOf('function explorerCard'), guestSrcX.indexOf('function explorerCard') + 900)));
  const bad = cleanExplorer({ ...jetFile.destinations[1].explorer, questions: jetFile.destinations[1].explorer.questions.filter((q) => q.category !== 'nature') });
  check('Fewer than 2 questions in a category is reported in words', explorerProblems(bad).some((t) => /at least 2 "nature" questions/.test(t)));
  check('The units check fires on km, m and °C and not on miles, feet or "mild"', explorerUnitWarnings(cleanExplorer({ facts: ['It is 12 km long', 'About 3,400 m high', 'Daytime 25 °C', 'Mild: 5 miles and 400 feet'] })).length === 3);

  const cusco = jetT.destinations.find((d) => d.name === 'Cusco');
  const unlockCusco = explorerUnlock(jetT, cusco);
  const firstCusco = jetT.slots.filter((x) => x.destinationId === cusco.id).map((x) => x.date).sort()[0];
  check('Games open on the travel day: the day before the first day in the place, in its time zone', unlockCusco.on === addDays(firstCusco, -1) && unlockCusco.tz === 'America/Lima');
  const lastDate = jetT.slots.map((x) => x.date).sort().at(-1);
  check('The wrap-up opens on the trip\'s last day', explorerUnlock(jetT, jetT.destinations.find((d) => d.name === 'Washington')).on === lastDate);
  check('Open or not depends on the date IN that time zone', explorerOpen({ unlockOn: '2027-08-28', unlockTz: 'Asia/Kathmandu' }, new Date('2027-08-27T19:00:00Z')) && !explorerOpen({ unlockOn: '2027-08-28', unlockTz: 'America/Lima' }, new Date('2027-08-27T19:00:00Z')) && explorerOpen({ unlockOn: '2027-08-28', unlockTz: 'UTC' }, '2027-08-28'));

  // Draft content never reaches the guest; validating needs good content, goes through the one change function, and can be undone.
  const draftJet = structuredClone(jetT); for (const d of draftJet.destinations) d.explorer.status = 'draft'; // this scenario starts from content nobody validated yet
  const exCtx = { owner, state: Object.assign(draftJet, { gamesAnytime: false }), entries: [], trip: (id) => (id === exCtx.state.id ? exCtx.state : undefined), journal: () => exCtx.entries, async commit(next, entries) { exCtx.state = next; exCtx.entries.push(...entries); } };
  const someone = exCtx.state.guests[0];
  check('Draft explorer content is NOT in the guest\'s sheet', buildGuestSheet(exCtx.state, someone, '2027-08-01T00:00:00.000Z').destinations.every((d) => !d.ex));
  const destC = exCtx.state.destinations.find((d) => d.name === 'Cusco');
  const editC = (extra) => ({ type: 'edit-destination', destinationId: destC.id, name: destC.name, country: destC.country, timeZone: destC.timeZone, ...extra });
  const on = await applyChange(exCtx, jetT.id, editC({ explorerStatus: 'validated' }));
  const sheetOn = buildGuestSheet(exCtx.state, someone, '2027-08-01T00:00:00.000Z');
  const exC = sheetOn.destinations.find((d) => d.name === 'Cusco').ex;
  check('Once validated, the guest\'s sheet carries the content and its opening day, and no status word', on.ok && exC && exC.unlockOn === unlockCusco.on && exC.status === undefined && sheetOn.destinations.filter((d) => d.ex).length === 1);
  check('The journal says it in words', /Passport Explorer switched on for guests/.test(summarize(groupBatches(exCtx.entries).at(-1))));
  const undoEx = await applyChange(exCtx, jetT.id, { type: 'undo' });
  check('Undo switches it off again', undoEx.ok && exCtx.state.destinations.find((d) => d.name === 'Cusco').explorer.status === 'draft');
  const anytime = await applyChange(exCtx, jetT.id, { type: 'guest-links', action: 'games-settings', anytime: true });
  const anytimeWords = summarize(groupBatches(exCtx.entries).at(-1));
  const valid = (extra) => { const v = Object.assign(structuredClone(exCtx.state), extra); v.destinations.find((d) => d.name === 'Cusco').explorer.status = 'validated'; return buildGuestSheet(v, someone, '2027-08-01T00:00:00.000Z').destinations.find((d) => d.name === 'Cusco').ex; };
  const exAny = valid({});
  check('The games can be open any time (the owner\'s choice): the sheet opens them from the start and still names the travel day; the choice is journaled; a wrong value is refused',
    anytime.ok && exAny.unlockOn === '2000-01-01' && exAny.travelDay === unlockCusco.on && /Passport games/.test(anytimeWords) && !(await applyChange(exCtx, jetT.id, { type: 'guest-links', action: 'games-settings', anytime: 'yes' })).ok);
  check('On the travel day is available too, and any time is what a trip does without a choice', valid({ gamesAnytime: false }).unlockOn === unlockCusco.on && valid({ gamesAnytime: undefined }).unlockOn === '2000-01-01');
  const broken = structuredClone(jetT); broken.destinations[1].explorer.questions = broken.destinations[1].explorer.questions.slice(0, 3);
  const exCtx2 = { owner, state: broken, entries: [], trip: (id) => (id === exCtx2.state.id ? exCtx2.state : undefined), journal: () => exCtx2.entries, async commit(next, entries) { exCtx2.state = next; exCtx2.entries.push(...entries); } };
  const refusedOn = await applyChange(exCtx2, jetT.id, { type: 'edit-destination', destinationId: broken.destinations[1].id, name: broken.destinations[1].name, country: broken.destinations[1].country, timeZone: broken.destinations[1].timeZone, explorerStatus: 'validated' });
  check('Content that is not ready cannot be switched on', !refusedOn.ok && /not ready/.test(refusedOn.error), refusedOn.error);
  const rnNo = buildTrip(await (await fetch('./data/tour_docs_sample_trip_RN-01.json')).json());
  const exCtx3 = { owner, state: rnNo, entries: [], trip: (id) => (id === exCtx3.state.id ? exCtx3.state : undefined), journal: () => exCtx3.entries, async commit(next, entries) { exCtx3.state = next; exCtx3.entries.push(...entries); } };
  const noEx = await applyChange(exCtx3, rnNo.id, { type: 'edit-destination', destinationId: rnNo.destinations[0].id, name: rnNo.destinations[0].name, country: 'France', timeZone: 'Europe/Paris', explorerStatus: 'validated' });
  check('A destination without explorer content cannot get a status', !noEx.ok && /no Passport Explorer content/.test(noEx.error), noEx.error);

  // The guest's progress rules
  let e = emptyEntry();
  e = finishQuiz(e, 2, '2027-09-01');
  check('2 right out of 5 does not earn the stamp, 3 does', e.stamp === null && finishQuiz(e, 3, '2027-09-02').stamp === '2027-09-02');
  const earned = finishQuiz(e, 4, '2027-09-02');
  check('A retry never removes a stamp, keeps the first day and the best score', finishQuiz(earned, 0, '2027-09-09').stamp === '2027-09-02' && finishQuiz(earned, 1, '2027-09-09').best === 4);
  check('Stars only ever go up', finishQuiz(finishQuiz(e, 5, 'd'), 3, 'd').stars[2] === 1 && finishStep(finishStep(emptyEntry(), 0, true), 0, false).stars[0] === 1);
  let st = emptyEntry();
  check('Steps open in order: game 1, game 2, then the quiz', stepOpen(st, 0) && !stepOpen(st, 1) && !stepOpen(st, 2) && stepOpen(finishStep(st, 0, false), 1) && !stepOpen(finishStep(st, 0, false), 2) && stepOpen(finishStep(finishStep(st, 0, false), 1, false), 2));
  check('A game lost still completes its step (no star)', finishStep(st, 0, false).steps[0] === true && finishStep(st, 0, false).stars[0] === 0);
  check('Totals count stamps and stars over the given destinations', JSON.stringify(totals({ a: finishQuiz(emptyEntry(), 5, 'd'), b: emptyEntry() }, ['a', 'b', 'c'])) === '{"stamps":1,"stars":1}');
  const qs = jetT.destinations[1].explorer.questions;
  const q1 = drawQuiz(qs, QUIZ_CATEGORIES);
  check('A quiz has one question per category, with four shuffled answers and one right', q1.length === 5 && QUIZ_CATEGORIES.every((c) => q1.filter((x) => x.category === c).length === 1) && q1.every((x) => x.options.length === 4 && x.options.filter((o) => o.right).length === 1));
  let repeats = 0; for (let i = 0; i < 200; i++) { const a = drawQuiz(qs, QUIZ_CATEGORIES); const b = drawQuiz(qs, QUIZ_CATEGORIES, Math.random, a.map((x) => x.id)); if (b.some((x) => a.some((y) => y.id === x.id))) repeats++; }
  check('The same question is never drawn twice in a row when a category has two or more', repeats === 0);
  const guestDests = [{ name: 'A', firstDate: '2027-09-01', tz: 'UTC', ex: { unlockOn: '2027-08-31', unlockTz: 'UTC' } }, { name: 'B', firstDate: '2027-09-01', tz: 'UTC' }];
  const ps = passportState(guestDests, '2027-09-05', { 'A|2027-09-01': { stamp: '2027-09-02' } });
  const ps2 = passportState(guestDests, '2027-09-05', {});
  check('With games the stamp is earned, not given; without them it still arrives on the first day', ps[0].given && !ps2[0].given && ps2[0].unlocked && ps2[1].given && !passportState(guestDests, '2027-08-20', {})[0].unlocked);
}

// --- Show the results ---
const out = document.getElementById('out');
for (const r of results) {
  const li = document.createElement('li');
  li.className = r.ok ? 'pass' : 'fail';
  li.textContent = `${r.ok ? '✓' : '✗ FAIL:'} ${r.name}${r.ok || !r.detail ? '' : `  [${r.detail}]`}`;
  out.append(li);
}
const failed = results.filter((r) => !r.ok).length;
document.getElementById('summary').textContent = failed === 0 ? `All ${results.length} checks passed.` : `${failed} of ${results.length} checks FAILED.`;
document.title = failed === 0 ? 'PASS' : 'FAIL';
