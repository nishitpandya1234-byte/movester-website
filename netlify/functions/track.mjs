/*
 * Movester move tracker, public customer view (no PIN; the job id in the link is the secret).
 *   GET /api/track/:id               the customer-safe view of the move (+ review link)
 *   GET /api/track/:id/photo/:pid    a stage photo
 */
import { store, json, publicView, getSettings } from "../lib/jobs-core.mjs";

export default async (req) => {
  if (req.method !== "GET") return json(405, { error: "GET only" });
  const [id, sub, pid] = new URL(req.url).pathname.replace(/^\/api\/track\/?/, "").split("/").filter(Boolean);
  if (!id || !/^[\w-]{10,40}$/.test(id)) return json(404, { error: "Not found" });
  const st = store();

  if (sub === "photo") {
    if (!pid || !/^[\w-]{4,40}$/.test(pid)) return json(404, { error: "Not found" });
    const r = await st.getWithMetadata(`photo/${id}/${pid}`, { type: "arrayBuffer" });
    if (!r) return json(404, { error: "Not found" });
    return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "private, max-age=86400" } });
  }

  const job = await st.get(`job/${id}`, { type: "json" });
  if (!job) return json(404, { error: "Not found" });
  const s = await getSettings(st);
  return json(200, { ...publicView(job), reviewUrl: s.reviewUrl });
};

export const config = { path: ["/api/track/*"] };
