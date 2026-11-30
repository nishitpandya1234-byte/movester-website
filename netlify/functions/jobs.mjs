/*
 * Movester move tracker, staff API (every call needs header x-pin).
 *   GET    /api/jobs                    list moves (+ sizes, extras, settings)
 *   POST   /api/jobs                    create {customer:{name,phone}, from, to, size, extras[], date, window, crew, truck, notes}
 *   GET    /api/jobs/:id                one move
 *   PATCH  /api/jobs/:id                {action:"advance"|"undo"|"note"|"edit"|"remove-photo"|"link-sent"|"review-asked"|"reminder-sent", ...}
 *   DELETE /api/jobs/:id                delete move + its photos
 *   POST   /api/jobs/:id/photo          raw JPEG body, ?stage=<index>&note=  -> adds a photo to that step
 *   GET/PUT /api/jobs/settings          review link, site url
 *   POST   /api/jobs/demo               creates a sample move (for showing the team)
 */
import { store, pinOk, json, newId, buildStages, bookingReminders, doneReminders, current, SIZES, EXTRAS, getSettings } from "../lib/jobs-core.mjs";

const clean = (v, n = 120) => String(v == null ? "" : v).trim().slice(0, n);
const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
const save = (st, job) => { job.updatedAt = new Date().toISOString(); return st.setJSON(`job/${job.id}`, job); };

export default async (req) => {
  if (!pinOk(req)) { await new Promise((r) => setTimeout(r, 600)); return json(401, { error: "Wrong PIN" }); }
  const st = store();
  const url = new URL(req.url);
  const [id, sub] = url.pathname.replace(/^\/api\/jobs\/?/, "").split("/").filter(Boolean);

  try {
    /* ---- settings ---- */
    if (id === "settings") {
      if (req.method === "PUT") {
        const b = await req.json(), cur = await getSettings(st);
        const next = { ...cur, reviewUrl: clean(b.reviewUrl ?? cur.reviewUrl, 400), siteUrl: clean(b.siteUrl ?? cur.siteUrl, 200) };
        await st.setJSON("settings", next); return json(200, next);
      }
      return json(200, await getSettings(st));
    }

    /* ---- list / create ---- */
    if (!id) {
      if (req.method === "GET") {
        const { blobs } = await st.list({ prefix: "job/" });
        const jobs = (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean);
        jobs.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
        return json(200, { jobs, sizes: SIZES, extras: EXTRAS, settings: await getSettings(st) });
      }
      if (req.method === "POST") {
        const b = await req.json();
        const extras = (Array.isArray(b.extras) ? b.extras : []).map((s) => clean(s, 60)).filter((s) => EXTRAS.includes(s));
        if (!clean(b.customer?.name)) return json(400, { error: "Customer name is needed" });
        if (!isoDay(b.date)) return json(400, { error: "Pick the move date" });
        const now = new Date().toISOString();
        const job = {
          id: newId(), createdAt: now, updatedAt: now,
          customer: { name: clean(b.customer.name, 80), phone: clean(b.customer.phone, 30) },
          from: clean(b.from, 80), to: clean(b.to, 80), size: clean(b.size, 40), extras, date: isoDay(b.date), window: clean(b.window, 60),
          crew: clean(b.crew, 80), truck: clean(b.truck, 60), notes: clean(b.notes, 800),
          stages: buildStages(extras), reminders: bookingReminders(isoDay(b.date)), reviewAsked: null, linkSent: null
        };
        job.stages[0].at = now;                                    // booked
        await save(st, job); return json(201, job);
      }
    }

    /* ---- demo move (sample for showing the team) ---- */
    if (id === "demo" && req.method === "POST") {
      const now = Date.now(), h = (n) => new Date(now - n * 3600e3).toISOString();
      const extras = ["Packing", "Furniture assembly"];
      const job = {
        id: newId(), createdAt: h(50), updatedAt: h(0.2), customer: { name: "Priya (demo)", phone: "" },
        from: "Waterloo", to: "Kitchener", size: "2 bedroom", extras, date: new Date(now).toISOString().slice(0, 10), window: "8 to 9 am",
        crew: "Lubin, Raj & Arjun", truck: "16 ft truck", notes: "Sample move for the demo. 3rd floor, elevator booked 8-12.",
        stages: buildStages(extras), reminders: [], reviewAsked: null, linkSent: null
      };
      job.reminders = [{ type: "Day-before confirmation", due: h(30), sent: h(28) }];
      [50, 28, 4, 3.3, 2.5].forEach((t, i) => { job.stages[i].at = h(t); });   // booked .. packing done; loading in progress
      job.stages[3].note = "Walked through every room with Priya. Photos of the dresser and TV before wrapping.";
      job.stages[4].note = "Kitchen and books boxed. Mattresses in covers.";
      await save(st, job); return json(201, job);
    }

    const key = `job/${id}`;
    const job = await st.get(key, { type: "json" });
    if (!job) return json(404, { error: "Move not found" });

    if (req.method === "GET") return json(200, job);

    if (req.method === "DELETE") {
      const { blobs } = await st.list({ prefix: `photo/${id}/` });
      await Promise.all(blobs.map((b) => st.delete(b.key)));
      await st.delete(key); return json(200, { ok: true });
    }

    /* ---- photo upload ---- */
    if (sub === "photo" && req.method === "POST") {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 4_500_000) return json(400, { error: "Photo missing or too big" });
      const si = Math.min(job.stages.length - 1, Math.max(0, parseInt(url.searchParams.get("stage") ?? current(job), 10) || 0));
      const pid = newId().slice(0, 10);
      await st.set(`photo/${id}/${pid}`, buf, { metadata: { type: req.headers.get("content-type") || "image/jpeg" } });
      job.stages[si].photos.push(pid);
      const note = clean(url.searchParams.get("note"), 300); if (note) job.stages[si].note = note;
      await save(st, job); return json(200, job);
    }

    /* ---- updates ---- */
    if (req.method === "PATCH") {
      const b = await req.json(), now = new Date().toISOString();
      const ci = current(job), last = job.stages.length - 1;
      switch (b.action) {
        case "advance": {                                         // mark the current step done
          if (job.stages[last].at) break;
          job.stages[ci].at = now; if (b.note) job.stages[ci].note = clean(b.note, 300);
          if (ci === last) job.reminders = [...job.reminders.filter((r) => r.type === "Day-before confirmation"), ...doneReminders(now)];
          break;
        }
        case "undo": {                                            // un-tick the last done step
          const li = job.stages.map((s) => !!s.at).lastIndexOf(true);
          if (li > 0) { job.stages[li].at = null; if (li === last) job.reminders = job.reminders.filter((r) => r.type === "Day-before confirmation"); }
          break;
        }
        case "note": { const si = Number.isInteger(b.stage) ? b.stage : ci; if (job.stages[si]) job.stages[si].note = clean(b.note, 300); break; }
        case "remove-photo": { const s = job.stages[b.stage]; if (s) { s.photos = s.photos.filter((p) => p !== b.pid); await st.delete(`photo/${id}/${b.pid}`); } break; }
        case "edit": {
          for (const [k, n] of [["window", 60], ["notes", 800], ["crew", 80], ["truck", 60], ["from", 80], ["to", 80]]) if (b[k] !== undefined) job[k] = clean(b[k], n);
          if (b.phone !== undefined) job.customer.phone = clean(b.phone, 30);
          if (b.date !== undefined && isoDay(b.date)) {
            job.date = isoDay(b.date);
            const conf = job.reminders.find((r) => r.type === "Day-before confirmation");
            const fresh = bookingReminders(job.date)[0];
            if (conf && !conf.sent) conf.due = fresh.due; else if (!conf) job.reminders.unshift(fresh);
          }
          break;
        }
        case "link-sent": job.linkSent = now; break;
        case "review-asked": job.reviewAsked = now; break;
        case "reminder-sent": { const r = job.reminders[b.index]; if (r) r.sent = now; break; }
        default: return json(400, { error: "Unknown action" });
      }
      await save(st, job); return json(200, job);
    }
    return json(405, { error: "Method not allowed" });
  } catch (e) {
    console.error(e);
    return json(500, { error: "Server error" });
  }
};

export const config = { path: ["/api/jobs", "/api/jobs/*"] };
