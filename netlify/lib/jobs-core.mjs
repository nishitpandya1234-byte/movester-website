/* Shared logic for the Movester move tracker (staff API + public customer view). Data lives in Netlify Blobs. */
import { getStore } from "@netlify/blobs";
import { randomBytes, timingSafeEqual } from "node:crypto";

export const store = () => getStore({ name: "movester-moves", consistency: "strong" });

// Staff PIN: set TRACKER_PIN on the Netlify site. Until then the demo PIN is 2714 (last 4 of the business number).
export const PIN = () => String(process.env.TRACKER_PIN || "2714");
export function pinOk(req) {
  const a = Buffer.from(String(req.headers.get("x-pin") || "")), b = Buffer.from(PIN());
  return a.length === b.length && timingSafeEqual(a, b);
}

export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" }
});

export const newId = () => randomBytes(12).toString("base64url");   // 16 chars, unguessable = the customer's private link

export const SIZES = ["Student move", "1 bedroom", "2 bedroom", "3+ bedroom / house", "Office / commercial", "Single item / small load"];
export const EXTRAS = ["Packing", "Unpacking", "Furniture assembly", "Heavy item (piano, safe)", "Junk removal", "Storage", "Long distance"];

/* the steps of a move; optional ones only appear when that extra is booked */
export function buildStages(extras) {
  const has = (x) => (extras || []).includes(x);
  const labels = [
    "Booked", "Move confirmed", "Crew on the way", "Arrived & walkthrough",
    ...(has("Packing") ? ["Packing"] : []),
    "Loading the truck",
    ...(has("Storage") ? ["Into storage"] : []),
    "On the road", "Unloading",
    ...(has("Furniture assembly") ? ["Furniture assembly"] : []),
    ...(has("Unpacking") ? ["Unpacking"] : []),
    ...(has("Junk removal") ? ["Junk removal"] : []),
    "Final walkthrough", "Move complete"
  ];
  return labels.map((label) => ({ label, at: null, note: "", photos: [] }));
}
export const ON_THE_WAY = 2;   // index of "Crew on the way": before it = upcoming, after it = moving now

/* day-before confirmation (made at booking) */
export function bookingReminders(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return [];
  const d = new Date(date + "T14:00:00Z"); d.setUTCDate(d.getUTCDate() - 1);   // ~10 am Toronto the day before
  return [{ type: "Day-before confirmation", due: d.toISOString(), sent: null }];
}
/* follow-ups made when the move is complete */
export function doneReminders(doneAt) {
  const add = (days) => new Date(new Date(doneAt).getTime() + days * 864e5).toISOString();
  return [{ type: "Settling-in check + referral ask", due: add(14), sent: null }];
}

export const current = (job) => { const i = job.stages.findIndex((s) => !s.at); return i < 0 ? job.stages.length - 1 : i; };
export const titleOf = (j) => [j.from, j.to].filter(Boolean).join(" → ") || j.size || "Move";

/* what the customer may see: no phone numbers, no staff notes, no price */
export function publicView(job) {
  const done = job.stages.filter((s) => s.at).length;
  return {
    id: job.id, first: (job.customer.name || "").split(/\s+/)[0], title: titleOf(job), from: job.from, to: job.to,
    size: job.size, extras: job.extras, date: job.date, window: job.window || "", crew: job.crew || "", truck: job.truck || "",
    stages: job.stages.map(({ label, at, note, photos }) => ({ label, at, note, photos })),
    current: current(job), progress: Math.round((done / job.stages.length) * 100),
    complete: !!job.stages[job.stages.length - 1].at, started: !!job.stages[ON_THE_WAY].at,
    updatedAt: job.updatedAt, createdAt: job.createdAt
  };
}

export const DEFAULT_SETTINGS = {
  reviewUrl: "https://g.page/r/CaY7KM6WMj7XEBI/review",   // same link as the website's review section
  phone: "+1 437-269-2714",
  siteUrl: "https://movestermoving.ca"
};
export async function getSettings(st) {
  return { ...DEFAULT_SETTINGS, ...((await st.get("settings", { type: "json" })) || {}) };
}
