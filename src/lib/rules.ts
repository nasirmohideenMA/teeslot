// Booking rules. Pure functions only, so they are easy to test.

export type DayHours = { first: string; last: string };

/** A weekly time range, e.g. Saturdays and Sundays 05:30 to 08:00. days: 0 = Sunday ... 6 = Saturday. */
export type TimeWindow = { days: number[]; start: string; end: string };

/** Green fee in rupees for players of a category (e.g. affiliate members). */
export type CategoryFee = { weekday: number; weekend: number };

export type Rules = {
  intervalMin: number; // minutes between tee times
  windowDays: number; // how many days ahead members can book
  releaseTime: string; // the furthest day opens at this time each day
  maxPlayers: number; // players per tee time
  maxGuests: number; // guests per booking
  maxBookingsPerDay: number; // per member, counting every booking they play in (0 = no limit)
  maxUpcoming: number; // per member, future bookings they made (0 = no limit)
  cancelCutoffHours: number; // members cannot cancel later than this
  startTees: string[]; // e.g. ["1", "3"]
  weekday: DayHours;
  weekend: DayHours;
  categoryWindowDays: Record<string, number>; // optional per-category booking window
  guestFeeWeekday: number; // rupees
  guestFeeWeekend: number;
  noGuestTimes: TimeWindow[]; // guests may not play in these hours (empty = any time)
  guestMonthlyLimit: number; // rounds per month for the same guest (0 = no limit)
  lateGuestRefund: boolean; // a guest removed inside the cancel limit: true = fee taken off the bill, false = fee stays
  juniorWords: string[]; // a category containing any of these words is a junior category
  juniorTimes: TimeWindow[]; // when juniors may book on their own (empty = any time)
  greenFees: Record<string, CategoryFee>; // categories that pay a green fee per round, rupees
  buggyCount: number; // buggies the club has (0 = no buggies offered)
  buggyRate: number; // rupees per buggy per round
  caddieRate: number; // rupees per caddie per round
  waitlistOfferMin: number; // minutes the first on the waitlist has to take a free spot
  checkinBeforeMin: number; // members can check in from this many minutes before tee time
  noShowAfterMin: number; // not checked in this long after tee time = "not arrived"
  reminderTime: string; // reminder goes out the evening before at this time
  confirmDays: number; // a partner has this many days to confirm a score, then it goes to the secretary
  handicapSource: "ghin" | "club"; // always "club" since 21 Dec 2026: net, points and competitions use the club handicap
};

export const DEFAULT_RULES: Rules = {
  intervalMin: 10,
  windowDays: 7,
  releaseTime: "00:00",
  maxPlayers: 4,
  maxGuests: 3,
  maxBookingsPerDay: 1,
  maxUpcoming: 0,
  cancelCutoffHours: 2,
  startTees: ["1", "3"],
  weekday: { first: "05:30", last: "18:30" },
  weekend: { first: "05:30", last: "18:30" },
  categoryWindowDays: {},
  guestFeeWeekday: 0,
  guestFeeWeekend: 0,
  noGuestTimes: [],
  guestMonthlyLimit: 0,
  lateGuestRefund: true,
  juniorWords: ["Junior"],
  juniorTimes: [],
  greenFees: {},
  buggyCount: 0,
  buggyRate: 0,
  caddieRate: 0,
  waitlistOfferMin: 30,
  checkinBeforeMin: 60,
  noShowAfterMin: 15,
  reminderTime: "19:00",
  confirmDays: 2,
  handicapSource: "club",
};

export function normalizeRules(raw: unknown): Rules {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Rules>;
  return {
    ...DEFAULT_RULES,
    ...r,
    weekday: { ...DEFAULT_RULES.weekday, ...(r.weekday ?? {}) },
    weekend: { ...DEFAULT_RULES.weekend, ...(r.weekend ?? {}) },
    categoryWindowDays: { ...(r.categoryWindowDays ?? {}) },
    noGuestTimes: Array.isArray(r.noGuestTimes) ? r.noGuestTimes : [],
    juniorTimes: Array.isArray(r.juniorTimes) ? r.juniorTimes : [],
    juniorWords: Array.isArray(r.juniorWords) ? r.juniorWords : DEFAULT_RULES.juniorWords,
    greenFees: { ...(r.greenFees ?? {}) },
    startTees: r.startTees?.length ? r.startTees : DEFAULT_RULES.startTees,
    // Nasir, 21 Dec 2026: the club handicap always works out net scores and results; the Handicap Index is for information.
    handicapSource: "club",
  };
}

/** "HH:MM" -> minutes after midnight. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** minutes after midnight -> "HH:MM". */
export function fromMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" plus n days. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function isWeekend(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

export function hoursFor(rules: Rules, date: string): DayHours {
  return isWeekend(date) ? rules.weekend : rules.weekday;
}

export function guestFeeFor(rules: Rules, date: string): number {
  return isWeekend(date) ? rules.guestFeeWeekend : rules.guestFeeWeekday;
}

/** Every tee time of the day, as "HH:MM". */
export function slotTimes(rules: Rules, date: string): string[] {
  const { first, last } = hoursFor(rules, date);
  const out: string[] = [];
  const step = Math.max(1, rules.intervalMin);
  for (let t = toMinutes(first); t <= toMinutes(last); t += step) out.push(fromMinutes(t));
  return out;
}

export type ClubNow = { date: string; minutes: number };

export function windowFor(rules: Rules, category?: string): number {
  if (category && rules.categoryWindowDays[category] != null) return rules.categoryWindowDays[category];
  return rules.windowDays;
}

/** Dates a member can book today, from today to the furthest open day. */
export function bookableDates(rules: Rules, now: ClubNow, category?: string): string[] {
  const window = windowFor(rules, category);
  const furthest = now.minutes >= toMinutes(rules.releaseTime) ? window : window - 1;
  const out: string[] = [];
  for (let i = 0; i <= Math.max(0, furthest); i++) out.push(addDays(now.date, i));
  return out;
}

/** Minutes from now until a tee time (negative if passed). */
export function minutesUntil(now: ClubNow, date: string, time: string): number {
  const dayDiff = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${now.date}T00:00:00Z`)) / 86_400_000,
  );
  return dayDiff * 1440 + toMinutes(time) - now.minutes;
}

export type Block = { start_time: string; end_time: string; start_tee: string | null; reason: string };

export function blockFor(blocks: Block[], time: string, tee: string): Block | undefined {
  const t = toMinutes(time);
  return blocks.find(
    (b) =>
      (b.start_tee == null || b.start_tee === tee) &&
      t >= toMinutes(b.start_time.slice(0, 5)) &&
      t < toMinutes(b.end_time.slice(0, 5)),
  );
}

export type BookingCheck = {
  rules: Rules;
  now: ClubNow;
  date: string;
  time: string;
  tee: string;
  bookerCategory: string;
  playerCount: number;
  guestCount: number;
  /** For each member playing: how many live bookings they already play in that day. */
  memberDayCounts: { name: string; count: number }[];
  /** Future live bookings the booker has made. */
  bookerUpcoming: number;
  slotTaken: boolean;
  block?: Block;
  /** Staff can override window and caps, never a taken or blocked slot. */
  staffOverride?: boolean;
};

/** Returns a list of reasons the booking is not allowed. Empty means OK. */
export function checkBooking(c: BookingCheck): string[] {
  const errors: string[] = [];
  const { rules } = c;

  if (!rules.startTees.includes(c.tee)) errors.push("That starting tee is not in use.");
  if (!slotTimes(rules, c.date).includes(c.time)) errors.push("That is not a tee time at this club.");
  if (c.slotTaken) errors.push("Sorry, this tee time has just been taken.");
  if (c.block) errors.push(`This time is blocked: ${c.block.reason}.`);
  if (c.playerCount < 1) errors.push("Add at least one player.");
  if (c.playerCount > rules.maxPlayers) errors.push(`A group can have at most ${rules.maxPlayers} players.`);
  if (c.guestCount > rules.maxGuests)
    errors.push(rules.maxGuests === 0 ? "Guests cannot be added." : `A booking can have at most ${rules.maxGuests} ${rules.maxGuests === 1 ? "guest" : "guests"}.`);
  if (minutesUntil(c.now, c.date, c.time) <= 0) errors.push("This tee time has already passed.");

  if (!c.staffOverride) {
    if (!bookableDates(rules, c.now, c.bookerCategory).includes(c.date)) {
      errors.push("This date is not open for booking yet.");
    }
    for (const m of c.memberDayCounts) {
      if (rules.maxBookingsPerDay > 0 && m.count >= rules.maxBookingsPerDay) {
        const has = m.name === "You" ? "You already have" : `${m.name} already has`;
        errors.push(`${has} ${rules.maxBookingsPerDay === 1 ? "a booking" : `${m.count} bookings`} that day.`);
      }
    }
    if (rules.maxUpcoming > 0 && c.bookerUpcoming >= rules.maxUpcoming) {
      errors.push(`You can hold at most ${rules.maxUpcoming} upcoming bookings.`);
    }
  }
  return errors;
}

/** Does removing a guest now take their fee off the host's bill? Staff always can; members inside the cancel limit only if the club allows. */
export function refundsGuestFee(rules: Rules, now: ClubNow, date: string, time: string, staff = false): boolean {
  return staff || rules.lateGuestRefund !== false || canMemberCancel(rules, now, date, time);
}

export function canMemberCancel(rules: Rules, now: ClubNow, date: string, time: string): boolean {
  return minutesUntil(now, date, time) >= rules.cancelCutoffHours * 60;
}
