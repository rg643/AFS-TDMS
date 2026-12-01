/* TDMS web - document tabs and viewers, dashboard, users, activity, admin, profile */
"use strict";

/* ================================================================ document tabs ================================================================ */
function openDoc(d) {
  const doc = typeof d === "object" ? d : (S.docs.find(x => x.id === d) || { id: d, title: "Document " + d, type: "file" });
  if (!S.tabs.some(t => t.id === doc.id)) S.tabs.push({ id: doc.id, title: doc.title, type: doc.type });
  go("doc/" + doc.id);
}
function closeTab(id) {
  const i = S.tabs.findIndex(t => t.id === id); if (i < 0) return;
  S.tabs.splice(i, 1);
  if (S.route === "doc/" + id) go(S.tabs.length ? "doc/" + S.tabs[Math.min(i, S.tabs.length - 1)].id : "library"); else renderTabs();
}
function closeTabsFor(ids) { const set = new Set(ids); const was = S.route; S.tabs = S.tabs.filter(t => !set.has(t.id)); if (was.startsWith("doc/") && set.has(+was.slice(4))) go("library"); else renderTabs(); }
function refreshTabTitle(id, title) { const t = S.tabs.find(x => x.id === id); if (t) { t.title = title; renderTabs(); } }

async function renderViewer(root, id) {
  clear(root);
  root.appendChild(h("div", { class: "center muted" }, "Opening..."));
  let r, doc;
  try { [r, doc] = await Promise.all([api(`/api/docs/${id}/render`), api(`/api/docs/${id}`)]); }
  catch (e) { clear(root); root.appendChild(h("div", { class: "center" }, h("div", {}, h("h3", {}, "Cannot open this document"), h("p", { class: "muted" }, e.message), h("button", { class: "btn", onclick: () => closeTab(id) }, "Close tab")))); return; }
  doc = doc.doc;
  const tab = S.tabs.find(t => t.id === id); if (tab) { tab.title = doc.title; renderTabs(); }
  post(`/api/docs/${id}/open`).catch(() => { });
  const body = h("div", { class: "vbody" });
  const bar = h("div", { class: "vbar" }, h("h2", {}, doc.title), h("span", { class: "badge", style: { "--c": typeColor(doc.type) } }, doc.type_label), statusBadge(doc.status), h("span", { class: "spacer" }));
  const favBtn = h("button", { class: "btn", onclick: async () => { try { await post("/api/docs/fav", { ids: [id], on: !doc.fav }); doc.fav = !doc.fav; favBtn.textContent = doc.fav ? "\u2605 Favorite" : "\u2606 Favorite"; } catch (e) { toastErr(e); } } }, doc.fav ? "\u2605 Favorite" : "\u2606 Favorite");
  const side = commentsPanel(id), cBtn = iconBtn("comment", "Comments", () => side.toggle()); side.onCount = n => { cBtn.lastChild.textContent = n ? `Comments (${n})` : "Comments"; };
  add(bar, on("ui_openfile") ? iconBtn("open", "Open file", () => openFile(doc), "navy", false, openFileTip(doc)) : null, iconBtn("copy", "Copy link", () => copyLink(id)), cBtn, favBtn, h("button", { class: "btn", onclick: () => download(`/files/${id}/download`) }, "Download"), h("button", { class: "btn ghost", onclick: () => closeTab(id) }, "Close"));
  const exactable = [".docx", ".xlsx", ".xlsm", ".pptx"].includes(r.ext) && S.exactOk;
  if (exactable) {
    const eb = h("button", { class: "btn navy" }, "Exact view (PDF)"); let exact = false;
    eb.onclick = () => { exact = !exact; eb.textContent = exact ? "Simple view" : "Exact view (PDF)"; clear(body); if (exact) body.appendChild(h("iframe", { src: `/files/${id}/exact.pdf` })); else drawKind(body, r, id); };
    bar.insertBefore(eb, favBtn);
  }
  let note = null;
  if (doc.appr) {
    const pend = doc.appr === "pending", rejNote = `Rejected: ${doc.appr_note || "no reason given"}`;
    note = h("div", { class: "banner " + (pend ? "warn" : "bad"), style: { margin: 0 } }, svgIcon(pend ? "clock" : "warn", 18),
      h("span", { class: "grow" }, isAdmin() ? (pend ? `Added by ${doc.who}. Waiting for your approval - nobody else can see it yet.` : rejNote) : (pend ? "Waiting for admin approval. Only you and the admins can see this document for now." : rejNote)));
    if (isAdmin()) {
      note.appendChild(iconBtn("approve", "Approve", async () => { try { await post("/api/approvals/approve", { ids: [id] }); toast("Approved. It is now in the library.", "ok"); refreshCounts(); renderViewer(root, id); } catch (e) { toastErr(e); } }, "primary"));
      if (pend) note.appendChild(iconBtn("x", "Reject...", () => rejectDialog([id], () => { refreshCounts(); renderViewer(root, id); }), "dangerline"));
    }
  }
  clear(root); add(root, h("div", { class: "viewer" }, bar, note, h("div", { class: "vrow" }, body, side.el)));
  side.load();
  drawKind(body, r, id);
}
function drawKind(body, r, id) {
  clear(body);
  const k = r.kind;
  if (k === "pdf") {
    body.appendChild(h("iframe", { src: `/files/${id}/inline#view=FitH` }));
    body.appendChild(h("div", { class: "muted small", style: { position: "absolute" } }));
  } else if (k === "image") imageViewer(body, `/files/${id}/inline`);
  else if (k === "video") body.appendChild(h("video", { src: `/files/${id}/inline`, controls: true, autoplay: false, preload: "metadata" }));
  else if (k === "audio") body.appendChild(h("div", { class: "center" }, h("div", {}, h("h3", {}, r.title), h("audio", { src: `/files/${id}/inline`, controls: true }))));
  else if (k === "html") { const p = h("div", { class: "docpage" }); p.innerHTML = r.html; body.appendChild(p); sanitizeInto(p); }
  else if (k === "table") tableViewer(body, r, id);
  else if (k === "text") textEditor(body, r, id);
  else if (k === "link") body.appendChild(h("div", { class: "center" }, h("div", {}, h("h3", {}, "Web link"), h("p", { class: "url" }, r.url || "(no address found)"), h("div", {}, r.url ? h("a", { class: "btn primary big", href: r.url, target: "_blank", rel: "noopener noreferrer" }, "Open the link") : ""))));
  else body.appendChild(h("div", { class: "center" }, h("div", {}, h("h3", {}, k === "office" ? "This older Office format cannot be shown in the browser" : "No preview for this file type"), h("p", { class: "muted" }, r.note || "Download it to open it on your computer."),
    h("div", { class: "row", style: { justifyContent: "center" } }, h("button", { class: "btn primary big", onclick: () => download(`/files/${id}/download`) }, "Download"), S.exactOk && k === "office" ? h("a", { class: "btn navy big", href: `/files/${id}/exact.pdf`, target: "_blank" }, "View as PDF") : ""))));
}
/* the server already escapes document text; this removes anything executable as a second safety net */
function sanitizeInto(el) { $$("script,iframe,object,embed,link,style", el).forEach(n => n.remove()); $$("*", el).forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /^(javascript|data):/i.test(a.value)) n.removeAttribute(a.name); })); }

function imageViewer(body, src) {
  const box = h("div", { class: "imgv" }), img = h("img", { src, alt: "", draggable: "false" });
  let sc = 1, tx = 0, ty = 0, fitSc = 1;
  const apply = () => { img.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`; };
  const fit = () => { const w = box.clientWidth, hh = box.clientHeight, iw = img.naturalWidth || 1, ih = img.naturalHeight || 1; fitSc = Math.min(w / iw, hh / ih, 1); sc = fitSc; tx = (w - iw * sc) / 2; ty = (hh - ih * sc) / 2; apply(); };
  const zoomAt = (f, cx, cy) => { const ns = Math.max(0.05, Math.min(16, sc * f)); tx = cx - (cx - tx) * (ns / sc); ty = cy - (cy - ty) * (ns / sc); sc = ns; apply(); };
  const center = f => zoomAt(f, box.clientWidth / 2, box.clientHeight / 2);
  img.onload = fit;
  add(box, img, h("div", { class: "zb" }, h("button", { class: "btn sq", onclick: () => center(1.25) }, "+"), h("button", { class: "btn sq", onclick: () => center(0.8) }, "\u2212"), h("button", { class: "btn", onclick: fit }, "Fit"), h("button", { class: "btn", onclick: () => { sc = 1; tx = (box.clientWidth - img.naturalWidth) / 2; ty = (box.clientHeight - img.naturalHeight) / 2; apply(); } }, "100%")));
  box.addEventListener("wheel", e => { e.preventDefault(); const r = box.getBoundingClientRect(); zoomAt(Math.pow(1.0018, -e.deltaY * (e.ctrlKey ? 3 : 1)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const pts = new Map(); let d0 = 0;
  box.addEventListener("pointerdown", e => { if (e.target.closest(".zb")) return; box.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); box.style.cursor = "grabbing"; if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  box.addEventListener("pointermove", e => {
    if (!pts.has(e.pointerId)) return; const old = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { tx += e.clientX - old[0]; ty += e.clientY - old[1]; apply(); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()], d1 = Math.hypot(a[0] - b[0], a[1] - b[1]), r = box.getBoundingClientRect(); if (d0) zoomAt(d1 / d0, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); d0 = d1; }
  });
  const up = e => { pts.delete(e.pointerId); box.style.cursor = "grab"; d0 = 0; };
  box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  box.addEventListener("dblclick", () => { if (Math.abs(sc - fitSc) < 0.01) { sc = 1; tx = (box.clientWidth - img.naturalWidth) / 2; ty = (box.clientHeight - img.naturalHeight) / 2; apply(); } else fit(); });
  body.appendChild(box); body.style.overflow = "hidden";
}
function tableViewer(body, r, id) {
  let hdr = !!r.header, data = r.sheets[0].rows;
  const wrap = h("div", { style: { overflow: "auto", height: "100%" } }), holder = h("div", {});
  const draw = () => {
    clear(holder);
    if (!data.length) return holder.appendChild(h("div", { class: "empty" }, "This sheet is empty."));
    const w = Math.max(...data.map(r_ => r_.length)), head = h("tr", {}, h("th", { class: "rn" }, ""));
    const first = hdr ? data[0] : null;
    for (let c = 0; c < w; c++) head.appendChild(h("th", {}, first ? (first[c] ?? "") : colName(c)));
    const tb = h("tbody"), rows = hdr ? data.slice(1) : data;
    rows.forEach((row, i) => { const tr = h("tr", {}, h("td", { class: "rn" }, i + 1)); for (let c = 0; c < w; c++) tr.appendChild(h("td", {}, row[c] ?? "")); tb.appendChild(tr); });
    holder.appendChild(h("table", { class: "sheet" }, h("thead", {}, head), tb));
  };
  const bar = h("div", { class: "sheetbar" }, h("label", { class: "row small" }, h("input", { type: "checkbox", checked: hdr, onchange: e => { hdr = e.target.checked; draw(); } }), "First row is the header"),
    h("span", { class: "muted small" }, `${data.length} row(s)` + (data.length >= 3000 ? " (first 3000 shown)" : "")));
  if (r.names && r.names.length > 1) r.names.forEach(n => bar.appendChild(h("button", { class: "chip" + (n === r.sheet ? " on" : ""), onclick: async () => { try { const x = await api(`/api/docs/${id}/render?sheet=${encodeURIComponent(n)}`); r = x; data = x.sheets[0].rows; $$(".chip", bar).forEach(c => c.classList.toggle("on", c.textContent === n)); draw(); } catch (e) { toastErr(e); } } }, n)));
  bar.appendChild(h("button", { class: "btn", style: { marginLeft: "auto" }, onclick: () => { const q = s => '"' + String(s ?? "").replace(/"/g, '""') + '"'; downloadText((r.title || "sheet") + ".csv", "\ufeff" + data.map(x => x.map(q).join(",")).join("\r\n")); } }, "Save as CSV"));
  add(wrap, holder, bar); body.appendChild(wrap); draw();
}
function colName(i) { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function textEditor(body, r, id) {
  const ta = h("textarea", { class: "editor", spellcheck: "false", readonly: !r.editable }, r.text); ta.value = r.text;
  const save = async () => { try { await api(`/api/docs/${id}/text`, { method: "PUT", body: { text: ta.value } }); toast("Saved.", "ok"); } catch (e) { toastErr(e); } };
  ta.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (r.editable) save(); } });
  body.style.display = "flex"; body.style.flexDirection = "column";
  add(body, h("div", { class: "sheetbar", style: { position: "static", borderTop: 0, borderBottom: "1px solid var(--line)" } }, r.editable ? h("button", { class: "btn primary", onclick: save }, "Save  (Ctrl+S)") : h("span", { class: "muted small" }, "Read only - you did not add this document"), h("span", { class: "muted small" }, ta.value.length + " characters")), ta);
}

/* ================================================================ dashboard ================================================================ */
const TILE_ICONS = { uploads: "inbox", docs: "file", size: "db", folders: "folder", week: "calendar", mine: "user", fav: "star", versions: "layers", trash: "trash", users: "users", pending: "clock" };
const TILE_COLORS = { uploads: "#00897B", docs: "var(--red)", size: "#2E6DB4", folders: "#D4A017", week: "#1D8348", mine: "#8E44AD", fav: "#F2B01E", versions: "#0097A7", trash: "#E0713F", users: "#3F51B5", pending: "#F28C1E" };
let _dash = null;
async function renderDashboard(root) {
  clear(root);
  const wrap = h("div", {}); root.appendChild(wrap); _dash = wrap;
  wrap.appendChild(skeleton(6));
  let d; try { d = await api("/api/dashboard"); } catch (e) { return toastErr(e); }
  if (_dash !== wrap) return;
  clear(wrap);
  const chart = (name, hh, extra = "") => h("img", { class: "chartimg", dataset: { chart: name, h: hh, extra }, alt: "" });
  const docTable = (rows, cols2) => !rows.length ? h("div", { class: "muted small", style: { padding: "10px 4px" } }, "Nothing here yet.") :
    h("table", { class: "mini" }, h("tbody", {}, ...rows.map(x => h("tr", { class: x.late ? "late" : "", onclick: () => openDoc(x) }, h("td", {}, fileIcon(x.type, 18), x.title), ...cols2(x).map(c => h("td", { class: "muted" }, c))))));
  const feedBox = h("div", { class: "feed2" });
  S.renderFeed = () => { clear(feedBox); const evs = S.ev.items.slice(0, 8); if (!evs.length) feedBox.appendChild(h("div", { class: "muted", style: { padding: "14px 4px" } }, on("notif_enabled") ? "Nothing new yet. New documents and folders appear here." : "Notifications are switched off by your admin.")); evs.forEach(e => feedBox.appendChild(feedItem(e))); };
  S.renderFeed();
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  const hero = h("div", { class: "hero2" }, h("div", { class: "hero2-l" }, h("div", { class: "hero2-g" }, greet + ","), h("div", { class: "hero2-n" }, S.me.name), h("div", { class: "hero2-s" }, new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + "   \u00B7   ", roleBadge(S.me.role)),
    h("div", { class: "hero2-p" }, S.me.role === "viewer" ? "Browse, read and download the team's documents." : "Add documents, keep them organised and see what the team is working on.")),
    h("div", { class: "hero2-a" }, canWrite() ? h("button", { class: "btn primary big", onclick: () => uploadEntry(false) }, svgIcon("upload", 18), "Upload documents") : null, h("button", { class: "btn big hero-b", onclick: () => go("library") }, svgIcon("folder", 18), "Open the library"),
      isAdmin() && S.counts.pending_docs ? h("button", { class: "btn big hero-b", onclick: () => go("approvals") }, svgIcon("inbox", 18), `${S.counts.pending_docs} to approve`) : null, h("button", { class: "btn big hero-b", title: "Refresh", onclick: () => renderDashboard(root) }, svgIcon("refresh", 18))));
  add(wrap, hero,
    h("div", { class: "tiles" }, ...d.tiles.filter(t => !(isViewer() && (t.key === "trash" || t.key === "mine"))).map(t => h("div", { class: "card tile", style: { "--c": TILE_COLORS[t.key] || "var(--blue)" } },
      h("div", { class: "ti" }, svgIcon(TILE_ICONS[t.key] || "file", 22)), h("div", { class: "tb" }, h("div", { class: "l" }, t.label), h("div", { class: "v" }, String(t.value)),
        h("div", { class: "s" + (t.sub.startsWith("\u25B2") ? " up" : t.sub.startsWith("\u25BC") ? " down" : "") }, t.sub))))),
    on("notif_enabled") ? h("div", { class: "card", style: { marginBottom: "12px" } }, h("div", { class: "row" }, h("h3", { style: { margin: 0 } }, "What is new"), h("span", { class: "spacer" }), S.ev.unread ? h("button", { class: "btn ghost", onclick: () => markAllRead() }, "Mark all read") : null), feedBox) : null,
    h("div", { class: "grid3" }, h("div", { class: "card" }, h("h3", {}, "Recently opened by you"), docTable(d.opened, x => [x.cat])), h("div", { class: "card" }, h("h3", {}, "Your favorites"), docTable(d.favorites, x => [x.cat])),
      h("div", { class: "card" }, h("h3", {}, "Most opened"), docTable(d.most, x => [x.opens + "x"]))),
    h("div", { class: "grid2" }, h("div", { class: "card" }, h("h3", {}, "Uploads in the last 14 days"), chart("uploads", 190)),
      h("div", { class: "card" }, h("h3", {}, "Documents by type"), h("div", { class: "row", style: { alignItems: "center" } }, chart("types", 190, "square"), h("div", { class: "legend" }, ...d.types.map(t => h("div", {}, h("i", { style: { background: t.color } }), `${t.label}  (${t.n})`)))))),
    h("div", { class: "grid2" }, h("div", { class: "card" }, h("h3", {}, "Weekly trend (last 12 weeks)"), chart("trend", 190)), h("div", { class: "card" }, h("h3", {}, "Storage by file type"), chart("storage", 190))),
    h("div", { class: "grid2" }, h("div", { class: "card" }, h("h3", {}, "Top folders"), chart("folders", 190)), h("div", { class: "card" }, h("h3", {}, "Top contributors"), chart("people", 190))),
    h("div", { class: "grid2" }, h("div", { class: "card" }, h("h3", {}, "Recently added"), docTable(d.recent, x => [x.cat, x.who, fmtDate(x.created)])), h("div", { class: "card" }, h("h3", {}, "Largest files"), docTable(d.largest, x => [x.cat, fmtSize(x.size)]))),
    h("div", { class: "grid2" }, h("div", { class: "card" }, h("h3", {}, "Review due in the next 30 days"), docTable(d.review, x => [(x.late ? "overdue  " : "") + x.review, x.status])), h("div", { class: "card" }, h("h3", {}, "Documents by status"), chart("status", 190))),
    d.activity ? h("div", { class: "card" }, h("h3", {}, "Recent activity"), h("table", { class: "mini" }, h("tbody", {}, ...d.activity.map(a => h("tr", { style: { cursor: "default" } }, h("td", { class: "muted" }, fmtDate(a.ts)), h("td", {}, a.user), h("td", {}, a.action + "   " + a.detail)))))) : null);
  layoutCharts(wrap, d.stamp);
  $$(".tile .v", wrap).forEach(el => countUp(el, el.textContent));
}
function layoutCharts(wrap, stamp) {
  const draw = () => $$("img[data-chart]", wrap).forEach(img => {
    const box = img.parentElement, sq = img.dataset.extra === "square", hh = +img.dataset.h;
    const w = sq ? hh : Math.max(200, Math.floor(box.clientWidth || 400));
    const key = `${w}x${hh}-${theme()}`; if (img.dataset.key === key) return; img.dataset.key = key;
    img.src = `/chart/${img.dataset.chart}.png?w=${w}&h=${hh}&theme=${theme()}&t=${encodeURIComponent(JSON.stringify(stamp))}`;
    if (sq) { img.style.width = hh + "px"; }
  });
  requestAnimationFrame(draw);
  if (wrap._ro) wrap._ro.disconnect();
  wrap._ro = new ResizeObserver(debounce(draw, 200)); wrap._ro.observe(wrap);
}

/* ================================================================ users ================================================================ */
async function renderUsers(root) {
  clear(root);
  let r; try { r = await api("/api/users"); } catch (e) { return toastErr(e); }
  const pending = r.users.filter(u => u.pending).length;
  const act = (label, fn, cls = "") => h("button", { class: "btn " + cls, style: { marginRight: "4px" }, onclick: fn }, label);
  const run = (path, body, msg) => async () => { try { await post(path, body); toast(msg, "ok"); renderUsers(root); refreshBadges(); } catch (e) { toastErr(e); } };
  const rows = r.users.map(u => h("tr", {}, h("td", {}, avatar(u.id, 34, "&v=" + (u.has_photo ? 1 : 0))), h("td", {}, h("b", {}, u.name), h("div", { class: "muted small" }, u.email || u.username)), h("td", {}, "#" + (u.emp_id || "-")), h("td", {}, u.dept), h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, u.last_login ? fmtDate(u.last_login) : "never"),
    h("td", {}, roleBadge(u.role)),
    h("td", {}, u.pending ? h("span", { class: "badge", style: { "--c": "#F28C1E" } }, "WAITING") : u.active ? h("span", { class: "badge", style: { "--c": "#1D8348" } }, "ACTIVE") : h("span", { class: "badge", style: { "--c": "#90A4AE" } }, "DISABLED")),
    h("td", {}, u.pending ? [act("Approve...", () => approveDialog(u, () => { renderUsers(root); refreshBadges(); }), "primary"), act("Reject", async () => { if (await confirmDlg("Reject", `Reject the request from ${u.name}?`, "Reject", "danger")) run(`/api/users/${u.id}/reject`, {}, "Rejected.")(); })] :
      [act("Edit", () => profileDialog(u, () => renderUsers(root))), act("Activity", () => { S.activityUser = u.emp_id || u.name; go("activity"); }), act("Reset password", () => resetPassword(u)), u.id === S.me.id ? "" : act(u.active ? "Disable" : "Enable", run(`/api/users/${u.id}/toggle`, {}, "Done.")),
        u.id === S.me.id ? "" : act("Delete", async () => { if (await confirmDlg("Delete user", `Delete ${u.name}? Their documents stay in the library.`, "Delete", "danger")) run(`/api/users/${u.id}/delete`, {}, "Deleted.")(); })])));
  add(root, pageHead("Users", "People who can sign in, and what they can do", pending ? h("span", { class: "badge", style: { "--c": "#F28C1E" } }, pending + " waiting for approval") : "", iconBtn("plus", "Add user", () => addUserDialog(() => renderUsers(root)), "primary")),
    h("div", { class: "card flush" },
    h("div", { style: { overflow: "auto" } }, h("table", { class: "table2" }, h("thead", {}, h("tr", {}, ...["", "Name", "Employee ID", "Department", "Last sign-in", "Role", "Status", ""].map(x => h("th", {}, x)))), h("tbody", {}, ...rows)))));
}
function addUserDialog(done) {
  const f = { email: h("input", { class: "inp", placeholder: "name@company.com" }), name: h("input", { class: "inp" }), emp: h("input", { class: "inp" }), dept: h("input", { class: "inp" }), pw: h("input", { class: "inp", type: "password" }), role: select([["user", "User"], ["viewer", "Viewer (read only)"], ["admin", "Administrator"]], S.brand.default_role || "user") };
  dialog({ title: "Add user", width: 520, body: [field("EMAIL ID (used to sign in)", f.email), field("FULL NAME", f.name), h("div", { class: "form2" }, field("EMPLOYEE ID", f.emp), field("DEPARTMENT", f.dept)), h("div", { class: "form2" }, field("PASSWORD", f.pw, `At least ${S.brand.min_password} characters`), field("ROLE", f.role))],
    buttons: [{ text: "Cancel" }, { text: "Add user", kind: "primary", fn: async () => { await post("/api/users", { email: f.email.value, name: f.name.value, emp_id: f.emp.value, dept: f.dept.value, password: f.pw.value, role: f.role.value }); toast("User added.", "ok"); done(); } }] });
}
function resetPassword(u) {
  const pw = h("input", { class: "inp", type: "text", placeholder: "New password" });
  dialog({ title: `Reset password - ${u.name}`, width: 440, body: [field("NEW PASSWORD", pw, `At least ${S.brand.min_password} characters. Tell them to change it after signing in.`)], buttons: [{ text: "Cancel" }, { text: "Reset", kind: "primary", fn: async () => { await post(`/api/users/${u.id}/reset`, { password: pw.value }); toast("Password reset.", "ok"); } }] });
}

/* ================================================================ activity ================================================================ */
const KINDS = [["all", "All activity"], ["login", "Sign-ins"], ["upload", "Uploads and versions"], ["access", "Opened / downloaded"], ["delete", "Deleted / restored"], ["approval", "Approvals"], ["folder", "Folders"], ["account", "Accounts"], ["settings", "Settings"]];
const KIND_COLORS = { login: "#2E6DB4", upload: "#1D8348", access: "#8E44AD", delete: "#D32F2F", approval: "#00897B", folder: "#D4A017", account: "#3F51B5", settings: "#607D8B", other: "#90A4AE" };
async function renderActivity(root, tab = "audit") {
  clear(root);
  const tabs = pills([["audit", "Audit trail"], ["sessions", "Sign-in sessions"]], tab, v => renderActivity(root, v));
  if (tab === "sessions") return renderSessions(root, tabs);
  const q = h("input", { type: "search", placeholder: "Search anything...", oninput: debounce(load, 300) }), who = h("input", { class: "inp", placeholder: "Person, ID or email", value: S.activityUser || "", style: { width: "190px" }, oninput: debounce(load, 300) });
  const kind = select(KINDS, "all"), from = h("input", { class: "inp", type: "date", style: { width: "150px" }, onchange: load }), to = h("input", { class: "inp", type: "date", style: { width: "150px" }, onchange: load }), count = h("span", { class: "muted small" }), tb = h("tbody");
  kind.style.width = "200px"; kind.onchange = load; S.activityUser = "";
  let rows = [];
  async function load() {
    const p_ = new URLSearchParams({ q: q.value.trim(), user: who.value.trim(), kind: kind.value, from: from.value, to: to.value });
    try { rows = (await api("/api/admin/activity?" + p_)).rows; } catch (e) { return toastErr(e); }
    clear(tb);
    rows.forEach(r => tb.appendChild(h("tr", {}, h("td", { style: { whiteSpace: "nowrap" }, class: "muted" }, fmtDateTime(r.ts)),
      h("td", {}, h("span", { class: "row", style: { gap: "8px" } }, r.uid ? avatar(r.uid, 24) : null, h("span", {}, h("b", {}, r.name || r.user), r.emp_id ? h("span", { class: "muted small" }, "  #" + r.emp_id) : null))),
      h("td", {}, h("span", { class: "badge soft", style: { "--c": KIND_COLORS[r.kind] || KIND_COLORS.other } }, r.action)),
      h("td", { style: { maxWidth: "340px" } }, r.ref && r.doc_title ? h("a", { style: { cursor: "pointer" }, onclick: () => openDoc({ id: r.ref, title: r.doc_title, type: "file" }) }, r.doc_title) : h("span", { class: "muted" }, r.detail)),
      h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, r.ip || "-"), h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, r.device || "-"), h("td", { class: "muted small" }, r.sid ? h("code", {}, r.sid) : ""))));
    count.textContent = `${rows.length} entr${rows.length === 1 ? "y" : "ies"}` + (rows.length >= 2000 ? " (latest 2000 shown)" : "");
  }
  add(root, pageHead("Activity", "Who signed in, from where, and what they opened, added or changed", tabs, iconBtn("download", "Export CSV", () => { const c = s => '"' + String(s ?? "").replace(/"/g, '""') + '"'; downloadText("TDMS_audit_trail.csv", "\ufeff" + ["Time,Person,Employee ID,Action,Document,Detail,IP address,Device,Session", ...rows.map(r => [r.ts, r.name || r.user, r.emp_id, r.action, r.doc_title, r.detail, r.ip, r.device, r.sid].map(c).join(","))].join("\r\n")); })),
    h("div", { class: "card flush" }, h("div", { class: "filters" }, h("div", { class: "search" }, q), who, kind, h("span", { class: "muted small" }, "from"), from, h("span", { class: "muted small" }, "to"), to, h("span", { class: "spacer" }), count),
      h("div", { style: { overflow: "auto" } }, h("table", { class: "table2" }, h("thead", {}, h("tr", {}, ...["Time", "Person", "Action", "Document / detail", "IP address", "Device", "Session"].map(x => h("th", {}, x)))), tb))));
  load();
}
async function renderSessions(root, tabs) {
  let r; try { r = await api("/api/admin/sessions"); } catch (e) { return toastErr(e); }
  const online = r.sessions.filter(s => s.online).length;
  const rows = r.sessions.map(s => h("tr", {}, h("td", {}, h("span", { class: "row", style: { gap: "8px" } }, avatar(s.user_id, 28), h("span", {}, h("b", {}, s.name), s.emp_id ? h("span", { class: "muted small" }, "  #" + s.emp_id) : null))), h("td", {}, roleBadge(s.role || "user")),
    h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, s.ip || "-"), h("td", { class: "muted" }, s.device || "-"), h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, fmtDateTime(s.login_at)), h("td", { class: "muted", style: { whiteSpace: "nowrap" } }, s.online ? "now" : fmtDateTime(s.logout_at || s.last_seen)),
    h("td", {}, s.online ? h("span", { class: "badge", style: { "--c": "#1D8348" } }, s.current ? "YOU - ONLINE" : "ONLINE") : s.revoked ? h("span", { class: "badge", style: { "--c": "#D32F2F" } }, "ENDED BY ADMIN") : s.logout_at ? h("span", { class: "badge", style: { "--c": "#90A4AE" } }, "SIGNED OUT") : h("span", { class: "badge", style: { "--c": "#F28C1E" } }, "INACTIVE")),
    h("td", {}, s.online && !s.current ? h("button", { class: "btn dangerline", onclick: async () => { if (await confirmDlg("End session", `Sign ${s.name} out now?\\nThey must sign in again.`, "End session", "danger")) { try { await post(`/api/admin/sessions/${s.sid}/revoke`); toast("Session ended.", "ok"); renderActivity(root, "sessions"); } catch (e) { toastErr(e); } } } }, "End session") : "")));
  add(root, pageHead("Activity", `${online} online now  \u00B7  every sign-in with its address and device`, tabs, iconBtn("refresh", "Refresh", () => renderActivity(root, "sessions"))),
    h("div", { class: "card flush" }, h("div", { style: { overflow: "auto" } }, h("table", { class: "table2" }, h("thead", {}, h("tr", {}, ...["Person", "Role", "IP address", "Device", "Signed in", "Last active / signed out", "Status", ""].map(x => h("th", {}, x)))), h("tbody", {}, ...rows)))));
}

/* ================================================================ admin ================================================================ */
async function renderAdmin(root) {
  clear(root);
  let s, info; try { [s, info] = await Promise.all([api("/api/admin/settings"), api("/api/admin/info")]); } catch (e) { return toastErr(e); }
  const inp = (k, ph = "") => h("input", { class: "inp", value: s[k], placeholder: ph });
  const col = k => { const c = h("input", { type: "color", value: s[k] }), t = h("input", { class: "inp", value: s[k], style: { width: "110px" }, oninput: () => { if (/^#[0-9a-f]{6}$/i.test(t.value)) c.value = t.value; } }); c.oninput = () => { t.value = c.value; }; const w = h("div", { class: "coltile" }, c, t); w.get = () => t.value; return w; };
  const f = { app_name: inp("app_name"), short_name: inp("short_name"), company: inp("company"), subtitle: inp("subtitle"), tagline: inp("tagline"), brand_red: col("brand_red"), brand_blue: col("brand_blue"), brand_navy: col("brand_navy"),
    default_role: select([["user", "User - can add and edit"], ["viewer", "Viewer - read and download only"]], s.default_role || "user"), login_bg: select([["ocean", "Ocean"], ["midnight", "Midnight"], ["sunrise", "Sunrise"], ["slate", "Slate"]], s.login_bg), email_domain: inp("email_domain", "addverb.com"), min_password: inp("min_password"), max_mb: inp("max_mb", "0 = no limit"), idle_minutes: h("input", { class: "inp", value: s.idle_minutes || "60" }), trash_days: inp("trash_days") };
  const sw = (k, label) => { const c = h("input", { type: "checkbox", checked: s[k] === "1" }); c.get = () => (c.checked ? "1" : "0"); return [h("label", { class: "sw" }, c, label), c]; };
  const cUpl = h("input", { type: "checkbox", checked: s.upload_approval !== "0" });
  const [swSign, cSign] = sw("allow_signup", "Allow people to create their own account"), [swAppr, cAppr] = sw("require_approval", "New accounts must be approved by an admin");
  const fc = featureCards(s);
  const save = async () => {
    const body = {}; for (const [k, v] of Object.entries(f)) body[k] = v.get ? v.get() : v.value; body.allow_signup = cSign.get(); body.require_approval = cAppr.get(); body.upload_approval = cUpl.checked ? "1" : "0"; Object.assign(body, fc.collect());
    try { const r = await post("/api/admin/settings", body); applyBrand(r.brand); try { S.features = (await api("/api/me")).features; } catch (x) { /* ignore */ } renderShell(); toast("Settings saved.", "ok"); } catch (e) { toastErr(e); }
  };
  const logoIn = h("input", { type: "file", accept: "image/*", style: { display: "none" }, onchange: async () => { const fd = new FormData(); fd.append("file", logoIn.files[0]); try { await api("/api/admin/logo", { method: "POST", form: fd }); toast("Logo changed.", "ok"); S.logoBust = Date.now(); renderShell(); } catch (e) { toastErr(e); } } });
  add(root, pageHead("Admin", "Branding, rules and server"), h("div", { class: "grid2e" },
    h("div", { class: "card" }, h("h3", {}, "Branding"), field("APPLICATION NAME", f.app_name), h("div", { class: "form2" }, field("SHORT NAME", f.short_name), field("COMPANY", f.company)), field("SUBTITLE", f.subtitle), field("TAGLINE", f.tagline),
      h("div", { class: "form2" }, field("ACCENT COLOUR", f.brand_red), field("BLUE", f.brand_blue)), h("div", { class: "form2" }, field("NAVY (table headings)", f.brand_navy), field("LOGIN BACKGROUND", f.login_bg)),
      h("div", { class: "row", style: { marginTop: "14px" } }, h("button", { class: "btn", onclick: () => logoIn.click() }, "Change logo..."), h("button", { class: "btn ghost", onclick: async () => { await api("/api/admin/logo", { method: "DELETE" }); toast("Logo reset.", "ok"); S.logoBust = Date.now(); renderShell(); } }, "Use the default logo"), logoIn)),
    h("div", { class: "card" }, h("h3", {}, "Rules"), swSign, swAppr, h("label", { class: "sw" }, cUpl, "Documents added by users must be approved by an admin before others see them"), field("NEW ACCOUNTS START AS", f.default_role, "You can still choose the role when you approve an account."), field("ONLY THIS EMAIL DOMAIN CAN SIGN UP", f.email_domain, "Leave empty to allow any domain"), h("div", { class: "form2" }, field("MINIMUM PASSWORD LENGTH", f.min_password), field("MAX FILE SIZE (MB)", f.max_mb)), h("div", { class: "form2" }, field("KEEP DELETED DOCUMENTS (DAYS)", f.trash_days), field("SIGN OUT AFTER (MINUTES)", f.idle_minutes, "No activity for this long = signed out. 0 = never.")))),
    h("div", { class: "grid3 fgrid" }, ...fc.cards),
    h("div", { class: "row", style: { margin: "0 0 12px" } }, h("button", { class: "btn primary big", onclick: save }, "Save settings"), h("span", { class: "muted small" }, "One button saves everything on this page.")),
    h("div", { class: "grid2e" },
      h("div", { class: "card" }, h("h3", {}, "Share with your team"), h("p", { class: "muted" }, "Team members open one of these addresses in their browser (same network or VPN):"), ...info.urls.map(u => h("div", {}, h("span", { class: "url" }, u))), info.urls.length ? "" : h("div", { class: "muted" }, "No network address found."),
        h("p", { class: "muted small", style: { marginTop: "12px" } }, "From any other network (home, travelling, mobile data) start Start_Public_Link.bat or Start_Tailscale_Funnel.bat on the server and share the https link it shows - see README_WEB.txt.")),
      h("div", { class: "card" }, h("h3", {}, "Server"), h("table", { class: "mini" }, h("tbody", {}, ...[["Version", info.version], ["Python", info.python], ["Data folder", info.data], ["Disk free", info.disk_free], ["PDF thumbnails", info.pdf_thumbs ? "on" : "off (pip install pymupdf)"], ["Exact Office view", info.office ? "available (needs Microsoft Office)" : "only on a Windows server with Office"]].map(([a, b]) => h("tr", { style: { cursor: "default" } }, h("td", { class: "muted" }, a), h("td", {}, b))))),
        h("div", { class: "row", style: { marginTop: "12px" } }, h("button", { class: "btn", onclick: () => download("/api/admin/backup") }, "Download database backup")))),
    duplicateCard());
}

/* ================================================================ profile and settings ================================================================ */
function profileDialog(user, done) {
  const self = !user || user.id === S.me.id, u = user || S.me;
  const f = { name: h("input", { class: "inp", value: u.name }), email: h("input", { class: "inp", value: u.email }), emp: h("input", { class: "inp", value: u.emp_id, disabled: !isAdmin() }), dept: h("input", { class: "inp", value: u.dept }), des: h("input", { class: "inp", value: u.designation }), phone: h("input", { class: "inp", value: u.phone }),
    role: select([["user", "User"], ["viewer", "Viewer (read only)"], ["admin", "Administrator"]], u.role) };
  f.role.disabled = !isAdmin() || self;
  const photoIn = h("input", { type: "file", accept: "image/*", style: { display: "none" }, onchange: async () => { const fd = new FormData(); fd.append("file", photoIn.files[0]); try { await api(`/api/users/${u.id}/photo`, { method: "POST", form: fd }); toast("Photo saved.", "ok"); if (self) { await reloadMe(); } if (done) done(); } catch (e) { toastErr(e); } } });
  const save = async () => { const r = await post(`/api/users/${u.id}`, { name: f.name.value, email: f.email.value, emp_id: f.emp.value, dept: f.dept.value, designation: f.des.value, phone: f.phone.value, role: f.role.value }); if (self) { S.me = r.user; renderShell(); } toast("Profile saved.", "ok"); if (done) done(); };
  const prof = h("div", {}, h("div", { class: "row", style: { margin: "6px 0" } }, avatar(u.id, 64, "&v=" + Date.now()), h("button", { class: "btn", onclick: () => photoIn.click() }, "Change photo..."), h("button", { class: "btn ghost", onclick: async () => { await api(`/api/users/${u.id}/photo`, { method: "DELETE" }); if (self) await reloadMe(); if (done) done(); toast("Photo removed.", "ok"); } }, "Remove"), photoIn),
    field("FULL NAME", f.name), field("EMAIL ID", f.email), h("div", { class: "form2" }, field("EMPLOYEE ID", f.emp, isAdmin() ? "" : "Only an admin can change this"), field("DEPARTMENT", f.dept)), h("div", { class: "form2" }, field("DESIGNATION", f.des), field("PHONE", f.phone)), isAdmin() && !self ? field("ROLE", f.role) : "");
  if (!self) return dialog({ title: "Profile - " + u.name, width: 560, body: prof, buttons: [{ text: "Cancel" }, { text: "Save", kind: "primary", fn: save }] });
  const cur = h("input", { class: "inp", type: "password" }), n1 = h("input", { class: "inp", type: "password" }), n2 = h("input", { class: "inp", type: "password" });
  const q = select(S.questions, S.questions[0]), ans = h("input", { class: "inp" }), qpw = h("input", { class: "inp", type: "password" });
  const security = h("div", {}, h("h4", { style: { margin: "6px 0 0" } }, "Change password"), field("CURRENT PASSWORD", cur), h("div", { class: "form2" }, field("NEW PASSWORD", n1, `At least ${S.brand.min_password} characters`), field("REPEAT NEW PASSWORD", n2)),
    h("button", { class: "btn primary", style: { marginTop: "10px" }, onclick: async e => { try { if (n1.value !== n2.value) throw new Error("The two new passwords are not the same."); await post("/api/password", { current: cur.value, new: n1.value }); toast("Password changed.", "ok"); cur.value = n1.value = n2.value = ""; } catch (x) { toastErr(x); } } }, "Change password"),
    h("h4", { style: { margin: "22px 0 0" } }, "Security question (to recover a forgotten password)"), field("QUESTION", q), field("ANSWER", ans), field("YOUR PASSWORD", qpw),
    h("button", { class: "btn", style: { marginTop: "10px" }, onclick: async () => { try { await post("/api/question", { question: q.value, answer: ans.value, password: qpw.value }); S.me.has_question = true; toast("Security question saved.", "ok"); ans.value = qpw.value = ""; } catch (x) { toastErr(x); } } }, "Save question"));
  const themeP = pills([["light", "Light"], ["dark", "Dark"]], theme(), v => { applyTheme(v); savePrefs({ theme: v }); renderShell(); }), dfmt = select([["ISO", "2026-10-30 14:05"], ["DMY", "30-10-2026 14:05"], ["Long", "30 Oct 2026, 14:05"]], S.prefs.datefmt || "ISO");
  dfmt.onchange = () => { savePrefs({ datefmt: dfmt.value }); route(); };
  const cc = h("input", { type: "checkbox", checked: compact(), onchange: () => { savePrefs({ compact: cc.checked ? "1" : "0" }); route(); } });
  const colorsBox = h("div", { class: "form2" }, ...Object.entries(S.types).map(([k, t]) => { const i = h("input", { type: "color", value: typeColor(k), style: { width: "42px", height: "30px", border: "1px solid var(--line)", borderRadius: "6px", padding: "1px", background: "var(--input)" }, onchange: () => { savePrefs({ ["fc_" + k]: i.value }); } }); return h("label", { class: "row", style: { margin: "4px 0" } }, i, t.label); }));
  const prefs = h("div", {}, field("THEME", themeP), field("DATE FORMAT", dfmt), h("label", { class: "sw" }, cc, "Compact rows in the document list"), h("h4", { style: { margin: "18px 0 6px" } }, "File type colours"), colorsBox,
    h("button", { class: "btn ghost", style: { marginTop: "8px" }, onclick: async () => { const reset = {}; Object.keys(S.types).forEach(k => reset["fc_" + k] = ""); await savePrefs(reset); toast("Colours reset.", "ok"); route(); } }, "Reset colours"));
  const panes = { Profile: prof, Security: security, Preferences: prefs };
  const box = h("div", {}), tabs = pills(Object.keys(panes).map(k => [k, k]), "Profile", k => { clear(box); box.appendChild(panes[k]); });
  box.appendChild(prof);
  dialog({ title: "My profile and settings", width: 600, body: [h("div", { style: { marginBottom: "6px" } }, tabs), box], buttons: [{ text: "Close" }, { text: "Save profile", kind: "primary", fn: async () => { await save(); return true; } }] });
}
async function reloadMe() { const r = await api("/api/me"); S.me = r.user; S.prefs = r.prefs; renderShell(); }
function mustChangeDialog() {
  const cur = h("input", { class: "inp", type: "password", autocomplete: "current-password" }), n1 = h("input", { class: "inp", type: "password" }), n2 = h("input", { class: "inp", type: "password" });
  const d = dialog({ title: "Set a new password", width: 460, body: [h("p", { class: "muted" }, "This account still uses the starting password. Please choose your own password now."), field("CURRENT PASSWORD", cur), field("NEW PASSWORD", n1, `At least ${S.brand.min_password} characters`), field("REPEAT NEW PASSWORD", n2)],
    buttons: [{ text: "Later" }, { text: "Change password", kind: "primary", fn: async () => { if (n1.value !== n2.value) throw new Error("The two new passwords are not the same."); await post("/api/password", { current: cur.value, new: n1.value }); toast("Password changed.", "ok"); S.mustChange = false; } }] });
}

/* choose what the new person can do, then approve */
function approveDialog(u, done) {
  let role = S.brand.default_role || "user";
  const opts = [["viewer", "Viewer", "Can see, read and download documents. Cannot add, change or delete anything."], ["user", "User", "Can add documents (an administrator approves them first), create folders, and edit or delete their own."], ["admin", "Administrator", "Full control: users, folders, settings and all documents."]];
  const box = h("div", { class: "roleopts" });
  const draw = () => { clear(box); opts.forEach(([v, t, d]) => box.appendChild(h("label", { class: "roleopt" + (v === role ? " on" : ""), onclick: () => { role = v; draw(); } }, h("input", { type: "radio", name: "role", checked: v === role }), h("div", {}, h("div", { class: "row" }, h("b", {}, t), roleBadge(v)), h("div", { class: "muted small" }, d))))); };
  draw();
  dialog({ title: `Approve ${u.name}`, width: 520, body: [h("p", { class: "muted", style: { margin: "4px 0 10px" } }, [u.email || u.username, u.emp_id ? "#" + u.emp_id : "", u.dept].filter(Boolean).join("   \u00B7   ")), h("label", { class: "lbl" }, "What can this account do?"), box],
    buttons: [{ text: "Cancel" }, { text: "Approve", kind: "primary", fn: async () => { await post(`/api/users/${u.id}/approve`, { role }); toast(`${u.name} approved as ${role}.`, "ok"); done && done(); } }] });
}

/* ================================================================ approvals (admin) ================================================================ */
function rejectDialog(ids, done) {
  const why = h("textarea", { class: "inp", rows: 3, placeholder: "Why is it rejected? The person will see this." });
  dialog({ title: `Reject ${ids.length} document(s)`, width: 480, body: [field("REASON", why)], buttons: [{ text: "Cancel" }, { text: "Reject", kind: "danger", fn: async () => { await post("/api/approvals/reject", { ids, reason: why.value }); toast("Rejected. The person can see your reason.", "ok"); done && done(); } }] });
}
async function renderApprovals(root, state = "pending") {
  clear(root);
  let r; try { r = await api("/api/approvals?state=" + state); } catch (e) { return toastErr(e); }
  const docs = r.docs, sel = new Set(), again = () => { renderApprovals(root, state); refreshCounts(); };
  const bulkApprove = iconBtn("approve", "Approve selected", () => approve([...sel]), "primary", true), bulkReject = iconBtn("x", "Reject selected...", () => rejectDialog([...sel], again), "dangerline", true);
  const paint = () => { bulkApprove.disabled = bulkReject.disabled = !sel.size; if (state !== "pending") bulkReject.classList.add("hidden"); };
  async function approve(ids) { try { const x = await post("/api/approvals/approve", { ids }); toast(`${x.done} document(s) approved. They are now in the library.`, "ok"); again(); } catch (e) { toastErr(e); } }
  const rows = docs.map(d => {
    const cb = h("input", { type: "checkbox", onclick: e => { e.stopPropagation(); if (cb.checked) sel.add(d.id); else sel.delete(d.id); paint(); } });
    return h("tr", {}, h("td", { style: { width: "34px" } }, cb),
      h("td", {}, h("a", { class: "row", style: { cursor: "pointer", gap: "10px", textDecoration: "none", color: "var(--ink)" }, onclick: () => openDoc(d) }, fileIcon(d.type, 22), h("b", {}, d.title), h("span", { class: "muted small" }, d.type_label), d.duplicate_of ? h("span", { class: "badge", style: { "--c": "#F28C1E" }, title: `Same content as "${d.duplicate_of.title}" in ${d.duplicate_of.cat}` }, "DUPLICATE") : "")),
      h("td", {}, d.cat), h("td", {}, h("span", { class: "row" }, avatar(d.uploader_id, 24), d.who)), h("td", {}, fmtSize(d.size)), h("td", {}, fmtDate(d.created)),
      state === "rejected" ? h("td", { class: "muted" }, d.appr_note || "-") : null,
      h("td", { style: { whiteSpace: "nowrap" } }, h("button", { class: "btn", style: { marginRight: "4px" }, onclick: () => openDoc(d) }, "Open"), h("button", { class: "btn primary", style: { marginRight: "4px" }, onclick: () => approve([d.id]) }, "Approve"),
        state === "pending" ? h("button", { class: "btn dangerline", onclick: () => rejectDialog([d.id], again) }, "Reject...") : ""));
  });
  const all = h("input", { type: "checkbox", onclick: e => { sel.clear(); $$("tbody input[type=checkbox]", root).forEach((c, i) => { c.checked = e.target.checked; if (e.target.checked) sel.add(docs[i].id); }); paint(); } });
  const table = docs.length ? h("div", { style: { overflow: "auto" } }, h("table", { class: "table2" }, h("thead", {}, h("tr", {}, h("th", {}, all), ...["Document", "Folder", "Added by", "Size", "Added", state === "rejected" ? "Reason" : null, ""].filter(x => x !== null).map(x => h("th", {}, x)))), h("tbody", {}, ...rows))) :
    emptyState("approve", state === "pending" ? "Nothing is waiting for approval" : "No rejected documents", state === "pending" ? "When users add documents they appear here, and nobody else can see them until you approve." : "Rejected documents appear here. You can still approve one later.");
  add(root, pageHead("Approvals", "Documents added by users stay hidden until you approve them", pills([["pending", "Waiting"], ["rejected", "Rejected"]], state, v => renderApprovals(root, v)),
    state === "pending" && docs.length ? iconBtn("approve", "Approve all", async () => { if (await confirmDlg("Approve all", `Approve all ${docs.length} document(s)?`, "Approve all")) approve(docs.map(d => d.id)); }, "") : null, bulkApprove, bulkReject), h("div", { class: "card flush" }, table));
  paint();
}

/* ================================================================ comments, duplicates ================================================================ */
function commentsPanel(id) {
  const list = h("div", { class: "cm-list" }), ta = h("textarea", { class: "inp", rows: 3, placeholder: "Write a comment...  (Ctrl+Enter to post)" });
  const send = async () => { const t = ta.value.trim(); if (!t) return; try { await post(`/api/docs/${id}/comments`, { body: t }); ta.value = ""; await load(); } catch (e) { toastErr(e); } };
  ta.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") send(); });
  const ctl = { count: 0, onCount: null, toggle: () => el.classList.toggle("hidden"), load: () => load() };
  const el = h("div", { class: "card cm hidden" }, h("div", { class: "row" }, h("h3", { style: { margin: 0 } }, "Comments"), h("span", { class: "spacer" }), h("button", { class: "btn sq ghost", title: "Close", onclick: () => el.classList.add("hidden") }, svgIcon("x", 16))), list,
    canWrite() ? h("div", {}, ta, h("div", { class: "row", style: { marginTop: "8px", justifyContent: "flex-end" } }, h("button", { class: "btn primary", onclick: send }, "Post"))) : h("div", { class: "muted small" }, "Your account can read comments but not write them."));
  ctl.el = el;
  async function load() {
    let r; try { r = await api(`/api/docs/${id}/comments`); } catch (e) { return; }
    ctl.count = r.comments.length; if (ctl.onCount) ctl.onCount(ctl.count);
    clear(list);
    if (!r.comments.length) list.appendChild(h("div", { class: "muted small", style: { padding: "12px 0" } }, "No comments yet. Start the discussion."));
    r.comments.forEach(c => list.appendChild(h("div", { class: "cmt" }, avatar(c.user_id, 30), h("div", { class: "grow" },
      h("div", { class: "row" }, h("b", {}, c.name), h("span", { class: "muted small" }, fmtDate(c.created)),
        c.can_delete ? h("button", { class: "btn sq ghost", title: "Delete", style: { marginLeft: "auto", height: "26px", width: "26px" }, onclick: async () => { if (await confirmDlg("Delete comment", "Delete this comment?", "Delete", "danger")) { try { await api(`/api/comments/${c.id}`, { method: "DELETE" }); load(); } catch (e) { toastErr(e); } } } }, svgIcon("trash", 14)) : ""),
      h("div", { style: { whiteSpace: "pre-wrap", wordBreak: "break-word" } }, c.body)))));
  }
  return ctl;
}
function duplicateCard() {
  const out = h("div", { class: "muted small", style: { marginTop: "10px" } }, "Finds documents that are exactly the same file. Delete the extra copies to save space.");
  const btn = iconBtn("search", "Scan for duplicates", async () => {
    btn.disabled = true; clear(out); out.appendChild(h("span", { class: "muted" }, "Scanning..."));
    try {
      const r = await api("/api/admin/duplicates"); clear(out);
      if (!r.groups.length) return out.appendChild(h("div", { class: "row", style: { color: "#1D8348" } }, svgIcon("check", 18), "No duplicates found. Everything is unique."));
      out.appendChild(h("p", {}, h("b", {}, `${r.groups.length} group(s) of identical files`), `  -  ${fmtSize(r.wasted)} could be saved.`));
      r.groups.forEach(g => out.appendChild(h("div", { class: "dupgrp" }, h("div", { class: "muted small", style: { marginBottom: "4px" } }, `${g.docs.length} copies  \u00B7  ${fmtSize(g.size)} each`),
        ...g.docs.map(d => h("div", { class: "row dupitem" }, fileIcon(d.type, 18), h("a", { style: { cursor: "pointer" }, onclick: () => openDoc(d) }, d.title), h("span", { class: "muted small grow" }, `${d.cat}  \u00B7  ${d.who}  \u00B7  ${fmtDate(d.created)}`),
          h("button", { class: "btn dangerline", onclick: async e => { if (await confirmDlg("Move to Recycle bin", `Move "${d.title}" to the Recycle bin?\nYou can restore it from there.`, "Move to Recycle bin", "danger")) { try { await post("/api/docs/delete", { ids: [d.id] }); e.target.closest(".dupitem").remove(); toast("Moved to the Recycle bin.", "ok"); } catch (x) { toastErr(x); } } } }, "Delete"))))));
    } catch (e) { clear(out); toastErr(e); } finally { btn.disabled = false; }
  });
  return h("div", { class: "card", style: { marginTop: "12px" } }, h("h3", {}, "Duplicate files"), btn, out);
}

/* ================================================================ admin switches ================================================================ */
const FEATURE_GROUPS = [
  { title: "Notifications", sub: "What everybody sees when something new is added", icon: "bell", master: "notif_enabled", items: [
    ["notif_enabled", "switch", "Show what is new to everybody", "New documents and folders appear in the bell list and on the Dashboard."],
    ["notif_popup", "switch", "Pop-up message for each new item", "A small message in the top right corner."],
    ["notif_docs", "switch", "New documents"], ["notif_folders", "switch", "New folders"], ["notif_versions", "switch", "New versions of documents"],
    ["notif_role_admin", "switch", "Administrators receive them"], ["notif_role_user", "switch", "Users receive them"], ["notif_role_viewer", "switch", "Viewers receive them"],
    ["notif_own", "switch", "Also show people their own actions"], ["notif_retention", "number", "Keep the list for (days)", "0 = keep forever."]] },
  { title: "Add window (upload)", sub: "The window that opens when someone adds documents", icon: "upload", master: "ud_enabled", items: [
    ["ud_enabled", "switch", "Use the details window", "Off = files upload at once into the open folder."],
    ["ud_newfolder", "switch", "Allow creating a new folder inside it"], ["ud_version", "switch", "Version field"], ["ud_req_version", "switch", "Version is required"],
    ["ud_desc", "switch", "Description field"], ["ud_req_desc", "switch", "Description is required"], ["ud_tags", "switch", "Tags field"], ["ud_status", "switch", "Status field"],
    ["ud_review", "switch", "Review date field"], ["ud_comment", "switch", "Comment field", "The first comment on the document."], ["ud_default_version", "text", "Starting version text", "For example 1.0"],
    ["name_format", "select", "File name style", "Applied to every uploaded file name.", [["title", "Title Case - Wiring Manual V1"], ["upper", "UPPER CASE"], ["lower", "lower case"], ["sentence", "Sentence case"], ["none", "Keep as typed"]]],
    ["name_acronyms", "text", "Words that stay in capitals", "Separate with commas, like PLC, SOP, HMI."]] },
  { title: "Open file / SharePoint", sub: "The Open file button opens the document in another browser tab", icon: "open", items: [
    ["ui_openfile", "switch", "Show the Open file button", "In the top right corner of every document."],
    ["sp_base_url", "text", "SharePoint address of your library or folder", "Open the SharePoint folder where the files are saved in your browser and paste its address here. TDMS looks for each file as  <address> / <folder> / <file name>.", { wide: true }],
    ["sp_office_web", "switch", "Open Word, Excel and PowerPoint in the browser", "Office online instead of downloading the file."],
    ["sp_max_mb", "number", "Do not send files bigger than (MB)", "Power Automate takes about 100 MB. 0 = no limit."]] },
  { title: "Audit trail", sub: "What is recorded about who does what", icon: "shield", items: [
    ["log_ip", "switch", "Record the IP address", "Shown on the Activity page."], ["log_device", "switch", "Record the device and browser"], ["log_access", "switch", "Record who opens and downloads documents"],
    ["log_retention", "number", "Keep the log for (days)", "0 = keep forever."]] }
];
function featureCards(s) {
  const get = {};
  const cards = FEATURE_GROUPS.map(g => {
    const rows = [], els = {};
    g.items.forEach(([k, type, label, help, opts]) => {
      let ctl;
      if (type === "switch") { const c = h("input", { type: "checkbox", checked: s[k] === "1" }); ctl = h("label", { class: "tg" }, c, h("span", { class: "tgs" })); get[k] = () => c.checked ? "1" : "0"; els[k] = c; }
      else if (type === "select") { const sel = select(opts, s[k]); sel.style.width = "210px"; get[k] = () => sel.value; ctl = sel; }
      else { const i = h("input", { class: "inp", value: s[k] ?? "", style: { width: opts && opts.wide ? "100%" : type === "number" ? "100px" : "210px" } }); get[k] = () => i.value; ctl = i; }
      rows.push(h("div", { class: "frow" + (opts && opts.wide ? " wide" : "") }, h("div", { class: "grow" }, h("div", {}, label), help ? h("div", { class: "muted small" }, help) : null), ctl));
    });
    const dim = () => { const m = g.master && els[g.master]; rows.forEach((r, i) => { if (g.items[i][0] !== g.master) r.classList.toggle("dim", !!m && !m.checked); }); };
    if (g.master) els[g.master].addEventListener("change", dim);
    dim();
    return h("div", { class: "card" }, h("div", { class: "row", style: { marginBottom: "8px", alignItems: "flex-start" } }, h("span", { class: "fico" }, svgIcon(g.icon, 20)), h("div", {}, h("h3", { style: { margin: 0 } }, g.title), h("div", { class: "muted small" }, g.sub))), ...rows);
  });
  cards.splice(3, 0, sharePointCard());
  return { cards, collect: () => Object.fromEntries(Object.entries(get).map(([k, f]) => [k, f()])) };
}
/* SharePoint: how many documents have a copy there, send the missing ones, example link */
function sharePointCard() {
  const box = h("div", {}), timer = { t: null };
  const stat = (n, label, color) => h("div", { class: "spstat", style: { "--c": color } }, h("b", {}, String(n)), h("span", {}, label));
  async function load() {
    let r; try { r = await api("/api/admin/sharepoint"); } catch (e) { return; }
    if (!box.isConnected && timer.t) { clearInterval(timer.t); return; }
    clear(box);
    const c = r.counts, run = r.sync.running, pct = r.sync.total ? Math.round(100 * r.sync.done / r.sync.total) : 0;
    add(box, h("div", { class: "spstats" }, stat(c.ok, "on SharePoint", "#1D8348"), stat(c.none, "not sent yet", "#F28C1E"), stat(c.failed, "failed", "#D32F2F"), stat(c.toolarge, "too big", "#607D8B")),
      run ? h("div", { style: { margin: "10px 0" } }, h("div", { class: "prog" }, h("i", { style: { width: pct + "%" } })), h("div", { class: "muted small", style: { marginTop: "4px" } }, `Sending ${r.sync.done} of ${r.sync.total}   \u00B7   ${r.sync.current || ""}`)) :
        h("div", { class: "row", style: { margin: "10px 0", flexWrap: "wrap" } }, iconBtn("upload", "Send documents not on SharePoint yet", async () => { try { await post("/api/admin/sharepoint/sync", {}); toast("Sending started. You can leave this page.", "ok"); load(); startTimer(); } catch (e) { toastErr(e); } }, "", c.none === 0),
          iconBtn("refresh", "Retry the failed ones", async () => { try { await post("/api/admin/sharepoint/sync", { retry: true }); toast("Retrying.", "ok"); load(); startTimer(); } catch (e) { toastErr(e); } }, "", c.failed + c.toolarge === 0)),
      run ? h("button", { class: "btn dangerline", onclick: async () => { await post("/api/admin/sharepoint/stop"); toast("Stopping after the current file."); } }, "Stop") : null,
      !r.configured ? h("div", { class: "muted small" }, "Type the SharePoint address above and press Save settings, then the Open file button opens the SharePoint copy.") :
        h("div", { class: "muted small" }, "Example link (check that it opens the right file):", h("div", { class: "url", style: { wordBreak: "break-all" } }, r.example || "-"), r.example ? h("div", {}, h("a", { href: r.example, target: "_blank", rel: "noopener noreferrer" }, "Open the example")) : null),
      r.sync.skipped || r.sync.failed ? h("div", { class: "muted small", style: { marginTop: "6px" } }, `Last transfer: ${r.sync.ok} sent, ${r.sync.failed} failed, ${r.sync.skipped} too big.`) : null);
  }
  function startTimer() { clearInterval(timer.t); timer.t = setInterval(load, 2000); }
  load(); startTimer();
  return h("div", { class: "card" }, h("div", { class: "row", style: { marginBottom: "8px", alignItems: "flex-start" } }, h("span", { class: "fico" }, svgIcon("upload", 20)), h("div", {}, h("h3", { style: { margin: 0 } }, "SharePoint copies"), h("div", { class: "muted small" }, "Every document is copied to SharePoint when it is added or approved"))), box);
}
