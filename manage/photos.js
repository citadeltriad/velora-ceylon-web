import { html, $, fill, api, toast, stamp, plural } from "./lib.js";
import { S, can, nameOf } from "./store.js";

/* Phones take pictures of 5 to 10 MB. They are made small here, before sending, so a weak line and the database can take them.
   Drawing them again also drops the place where they were taken, which cameras write into the file. */
async function read(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* some browsers read more kinds as <img> */ }
  const img = new Image(), url = URL.createObjectURL(file); img.src = url;
  try { await img.decode(); return img; } catch { throw new Error(`“${file.name}” could not be read as a picture.`); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
/** The picture as base64 JPEG: at most `side` pixels long, and small enough to be under `most` characters. */
function shrink(pic, side, most) {
  const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height, c = document.createElement("canvas");
  for (let s = side; ; s *= .7) {
    const k = Math.min(1, s / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(pic, 0, 0, c.width, c.height);
    for (const q of [.76, .6, .45]) { const t = c.toDataURL("image/jpeg", q).split(",")[1]; if (t.length <= most) return t; }
  }
}

const saved = new Map(), sending = new Map(); // task id → its photos, and the ones still on their way
let refresh; export const onPhotos = f => { refresh = f; };

export async function drawPhotos(t) {
  if (t.photos || saved.has(t.id)) try { saved.set(t.id, await api("GET", `/tasks/${t.id}/photos`)); } catch (e) { return toast(e.message, true); }
  draw(t);
}
function draw(t) {
  const box = $("#panel .photos"); if (!box || $("#panel").dataset.id !== t.id) return;
  const list = saved.get(t.id) || [], wait = sending.get(t.id) || [];
  fill(box, html`<h3>Photos ${list.length > 0 && html`<span class="soft">${list.length}</span>`}</h3>
    ${list.length + wait.length > 0 && html`<ul class="shots">${list.map((p, i) => html`<li><button data-shot="${i}" aria-label="Open photo ${i + 1} of ${list.length}, by ${nameOf(p.user_id)}"><img src="api/photos/${p.id}/small" alt=""></button></li>`)}
    ${wait.map((x, i) => html`<li class="wait"><img src="${x.url}" alt="">${x.bad ? html`<button data-again="${i}">Not sent. Try again</button>` : html`<span>Sending…</span>`}</li>`)}</ul>`}
    <label class="btn small addshot">Add photos<input type="file" accept="image/*" multiple></label>${!S.own && html` <span class="soft">Only the team sees them.</span>`}`);
  $("input", box).addEventListener("change", e => { const l = sending.get(t.id) || []; sending.set(t.id, l); const add = [...e.target.files].map(file => ({ file, url: URL.createObjectURL(file) })); l.push(...add); send(t, add); });
  box.querySelectorAll("[data-again]").forEach(b => b.addEventListener("click", () => send(t, [wait[b.dataset.again]])));
  box.querySelectorAll("[data-shot]").forEach(b => b.addEventListener("click", () => view(t, +b.dataset.shot)));
}
/** One after another: a weak line copes better, and the order stays. */
async function send(t, items) {
  const l = sending.get(t.id), drop = x => { l.splice(l.indexOf(x), 1); URL.revokeObjectURL(x.url); };
  let ok = 0, lost = "";
  for (const x of items) x.bad = false;
  draw(t);
  for (const x of items) {
    try {
      const pic = await read(x.file), body = { large: shrink(pic, 1440, 400000), small: shrink(pic, 320, 50000) }; pic.close?.();
      await api("POST", `/tasks/${t.id}/photos`, body);
      ok++; drop(x); saved.set(t.id, await api("GET", `/tasks/${t.id}/photos`).catch(() => saved.get(t.id) || []));
    } catch (e) { lost = e.message; if (e.status === 0 || e.status >= 500) x.bad = true; else drop(x); } // only a bad line is worth another try
    draw(t);
  }
  if (ok) await refresh().catch(() => {});
  if (lost) toast(lost, true); else toast(plural(ok, "photo") + " added");
}

addEventListener("beforeunload", e => { if ([...sending.values()].some(l => l.some(x => !x.bad))) e.preventDefault(); }); // asks before leaving with photos half sent

/* ---- looking at one ---- */
const box = $("#photo");
let go = () => {};
function view(t, i) {
  const list = saved.get(t.id) || [], p = list[i]; if (!p) return box.close();
  go = n => view(t, (i + n + list.length) % list.length);
  fill(box, html`<img src="api/photos/${p.id}/large" alt="Photo ${i + 1} of ${list.length} for “${t.title}”" style="background-image:url(api/photos/${p.id}/small)">
    <div class="cap"><p>${nameOf(p.user_id)}, ${stamp(p.created_at)}</p>${list.length > 1 && html`<button class="btn small" data-go="-1" aria-label="Photo before">‹</button><span>${i + 1} of ${list.length}</span><button class="btn small" data-go="1" aria-label="Next photo">›</button>`}
    ${(p.user_id === S.me.id || can("manager")) && html`<button class="btn small" data-del>Delete</button>`}<button class="btn small" data-shut>Close</button></div>`);
  box.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { go(+b.dataset.go); $(`[data-go="${b.dataset.go}"]`, box)?.focus(); }));
  $("[data-shut]", box).addEventListener("click", () => box.close());
  $("[data-del]", box)?.addEventListener("click", async e => {
    if (e.target.dataset.sure !== "1") { e.target.dataset.sure = "1"; e.target.textContent = "Delete for good?"; return; }
    try { await api("DELETE", "/photos/" + p.id); saved.set(t.id, list.filter(x => x.id !== p.id)); box.close(); draw(t); await refresh(); toast("Photo deleted"); } catch (x) { toast(x.message, true); }
  });
  if (!box.open) box.showModal();
}
box.addEventListener("keydown", e => { if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); });
box.addEventListener("click", e => { if (e.target === box) box.close(); });
box.addEventListener("close", () => { go = () => {}; fill(box, ""); });
