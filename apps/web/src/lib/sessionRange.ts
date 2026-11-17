export type HourSlot = { startsAt: string; endsAt: string };

export function hoursBetween(startIso: string, endIso: string) {
  return Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 3_600_000);
}

export function openStretches(slots: HourSlot[]) {
  const ordered = [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const ranges: HourSlot[] = [];
  for (const slot of ordered) {
    const last = ranges[ranges.length - 1];
    if (last && last.endsAt === slot.startsAt) last.endsAt = slot.endsAt;
    else ranges.push({ startsAt: slot.startsAt, endsAt: slot.endsAt });
  }
  return ranges;
}

export function endsInsideFreeHours(startIso: string, slots: HourSlot[]) {
  const ordered = [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const index = ordered.findIndex((slot) => slot.startsAt === startIso);
  if (index < 0) return [] as { endsAt: string; hours: number }[];
  const ends: { endsAt: string; hours: number }[] = [];
  let cursor = startIso;
  for (let i = index; i < ordered.length; i += 1) {
    if (ordered[i].startsAt !== cursor) break;
    cursor = ordered[i].endsAt;
    ends.push({ endsAt: cursor, hours: hoursBetween(startIso, cursor) });
  }
  return ends;
}

export function startsThatFit(slots: HourSlot[], minutes: number) {
  const needed = minutes * 60 * 1000;
  return slots.filter((slot) => {
    const ends = endsInsideFreeHours(slot.startsAt, slots);
    const last = ends[ends.length - 1];
    return Boolean(last) && new Date(last.endsAt).getTime() - new Date(slot.startsAt).getTime() >= needed;
  });
}
