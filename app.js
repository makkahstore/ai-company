/* شركة التسويق الذكية: the manager's console.
   Data lives in Supabase; the AI employees run in the "run-task" edge function. */

const SUPABASE_URL = "https://dfrgjutwgfnpnsccgvhh.supabase.co";
const SUPABASE_KEY = "sb_publishable_z014uS5wP5hla-KLNrjp8A_u6rocewf"; // publishable: safe in the browser

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const S = {
  employees: [], tasks: [], recurring: [], knowledge: [], company: null,
  view: "office", filter: "all", officeMode: "3d",
  drawer: null,          // {type:"task"|"employee", id}
  signature: "", timer: null, signup: false,
};

const DEPTS = [
  ["execution", "قاعة التنفيذ والتشغيل"],
  ["data", "غرفة البيانات والنمو والتقنية"],
  ["leadership", "الإدارة والتخطيط الاستراتيجي"],
  ["support", "الأدوار المساندة"],
];
const STATUS = {
  proposed: "مقترحة", waiting: "مستني دوره", queued: "في الطابور", running: "قيد التنفيذ",
  review: "بانتظار مراجعتك", done: "معتمدة", failed: "فشلت",
};
const TITLES = {
  office: "المكتب", review: "بانتظار مراجعتك", tasks: "كل المهام",
  recurring: "المهام المتكررة", knowledge: "ذاكرة الشركة", company: "بيانات الشركة",
};
const KINDS = {
  brand: "الهوية والعلامة", products: "المنتجات والأسعار", winning: "شغل ناجح سابق",
  note: "ملاحظات وتعليمات", approved: "تسليم معتمد",
};
// ready-made production lines: who works on the request, in order
const LINES = [
  ["بوست سوشيال كامل", ["content", "designer", "dm_manager"]],
  ["إعلان ممول", ["media_buyer", "content", "designer"]],
  ["فيديو Reel", ["content", "video_editor", "social"]],
  ["مقال SEO", ["seo", "content", "dm_manager"]],
];
const usd = (x) => "$" + Number(x ?? 0).toFixed(2);
const DAYS = { 1: "الاثنين", 2: "الثلاثاء", 3: "الأربعاء", 4: "الخميس", 5: "الجمعة", 6: "السبت", 7: "الأحد" };
const MODELS = [
  ["claude-opus-5-6", "Claude Opus 5.6: الأعلى جودة (الافتراضي)"],
  ["claude-sonnet-5-6", "Claude Sonnet 5.6: أسرع وأقل تكلفة"],
  ["claude-haiku-5-5", "Claude Haiku 5.5: الأرخص، للمهام البسيطة"],
  ["claude-fable-5-2", "Claude Fable 5.2: الأقوى والأغلى، للاستراتيجية الصعبة"],
];
const role = (e) => `${e.title_ar} · ${e.title_en}`; // job title in both languages
const EFFORTS = [["low", "سريع"], ["medium", "متوازن"], ["high", "عميق: أبطأ وأغلى"]];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const emp = (id) => S.employees.find((e) => e.id === id);
const fmtDate = (d) => d ? new Date(d).toLocaleDateString("ar-EG", { day: "numeric", month: "short" }) : "";
const fmtDateTime = (d) => d ? new Date(d).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
const md = (text) => DOMPurify.sanitize(marked.parse(text ?? "", { gfm: true, breaks: false }));
const avatar = (e, cls = "") => `<span class="avatar ${cls}" style="background:${esc(e.color)}">${esc(e.name[0])}</span>`;

try { if (localStorage.getItem("officeMode") === "2d") S.officeMode = "2d"; } catch { /* private mode */ }

let toastTimer;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3200);
}
function fail(error, what) {
  console.error(what, error);
  toast(`${what}: ${error?.message ?? "خطأ غير متوقع"}`);
}

/* ================= auth ================= */

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  await onSession(session);
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT") setTimeout(() => onSession(session), 0);
  });
}

async function onSession(session) {
  // Supabase re-announces the same sign-in when the tab regains focus; don't redraw for that
  const userId = session?.user?.id ?? null;
  if (userId && userId === S.userId) return;
  S.userId = userId;
  clearTimeout(S.timer);
  if (!session) { window.Office3D?.unmount(); return show("auth"); }
  const { data: owner } = await sb.from("owners").select("user_id").maybeSingle();
  if (!owner) return show("denied");
  show("app");
  const { data: employees, error } = await sb.from("employees").select("*").eq("active", true).order("sort");
  if (error) return fail(error, "تعذر تحميل الموظفين");
  S.employees = employees;
  route();
  await refresh(true);
}

function show(which) {
  for (const id of ["auth", "denied", "app"]) $(id).hidden = id !== which;
}

$("auth-toggle").addEventListener("click", () => {
  S.signup = !S.signup;
  $("auth-submit").textContent = S.signup ? "إنشاء الحساب" : "دخول";
  $("auth-toggle").textContent = S.signup ? "عندي حساب، سجل دخولي" : "أول مرة؟ أنشئ حساب المدير";
  $("auth-password").autocomplete = S.signup ? "new-password" : "current-password";
  $("auth-msg").textContent = "";
});

$("auth-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const msg = $("auth-msg"), btn = $("auth-submit");
  const email = $("auth-email").value.trim(), password = $("auth-password").value;
  msg.className = "form-msg"; msg.textContent = ""; btn.disabled = true;
  try {
    if (S.signup) {
      const { data, error } = await sb.auth.signUp({
        email, password, options: { emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw error;
      if (!data.session) {
        msg.className = "form-msg ok";
        msg.textContent = "تم إنشاء الحساب. افتح رابط التأكيد اللي وصلك على البريد، وبعدها ارجع هنا وسجل الدخول.";
      }
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
  } catch (error) {
    const known = {
      "Invalid login credentials": "البريد أو كلمة المرور غير صحيحة.",
      "Email not confirmed": "لازم تأكد البريد الأول من الرابط اللي وصلك.",
      "User already registered": "الحساب موجود بالفعل، سجل الدخول.",
    };
    msg.textContent = known[error.message] ?? error.message;
  } finally {
    btn.disabled = false;
  }
});

/* ================= data ================= */

async function refresh(force = false) {
  clearTimeout(S.timer);
  const [tasks, recurring, company] = await Promise.all([
    sb.from("tasks").select("*").order("created_at", { ascending: false }).limit(400),
    sb.from("recurring_tasks").select("*").order("created_at"),
    sb.from("company_profile").select("*").eq("id", 1).single(),
  ]);
  if (tasks.error) { fail(tasks.error, "تعذر تحميل المهام"); }
  else {
    S.tasks = tasks.data;
    S.recurring = recurring.data ?? S.recurring;
    S.company = company.data ?? S.company;
    const signature = JSON.stringify([
      S.tasks.map((t) => [t.id, t.status, t.completed_at]),
      S.recurring.map((r) => [r.id, r.active, r.title, r.frequency, r.hour, r.day_of_week, r.day_of_month]),
    ]);
    if (force || signature !== S.signature) {
      const before = S.signature;
      S.signature = signature;
      // don't redraw a form the manager is typing in
      if (force || S.view !== "company") render();
      if (before && S.drawer) renderDrawer();
    }
    renderChrome();
  }
  const busy = S.tasks.some((t) => t.status === "queued" || t.status === "running");
  S.timer = setTimeout(() => refresh(), busy ? 4000 : 30000);
}

async function runNow(taskId) {
  // the scheduler would pick it up within a minute; this just starts it immediately
  const { error } = await sb.functions.invoke("run-task", { body: { task_id: taskId } });
  if (error) console.warn("run-task", error);
}

/* ================= shell ================= */

function route() {
  const view = location.hash.slice(1);
  S.view = TITLES[view] ? view : "office";
  if (S.view === "review") S.filter = "review";
  else if (S.view === "tasks" && S.filter === "review") S.filter = "all";
  render();
  renderChrome();
}
addEventListener("hashchange", route);

function renderChrome() {
  $("view-title").textContent = TITLES[S.view];
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === S.view));
  const review = S.tasks.filter((t) => t.status === "review").length;
  $("badge-review").hidden = review === 0;
  $("badge-review").textContent = review;
  const working = S.tasks.filter((t) => t.status === "running" || t.status === "queued").length;
  $("working-note").hidden = working === 0;
  $("working-note").textContent = `${working} ${working === 1 ? "مهمة" : "مهام"} قيد التنفيذ`;
  if (S.company?.name) {
    $("company-name").textContent = S.company.name;
    document.title = `${S.company.name} | شركة التسويق الذكية`;
  }
}

function render() {
  const main = $("main");
  if (S.view !== "office" || S.officeMode !== "3d") window.Office3D?.unmount();
  if (S.view === "office") renderOffice(main);
  else if (S.view === "recurring") main.innerHTML = viewRecurring();
  else if (S.view === "company") { main.innerHTML = viewCompany(); loadUsage(); }
  else if (S.view === "knowledge") { main.innerHTML = viewKnowledge(); loadKnowledge(); }
  else main.innerHTML = viewTasks();
}

/* ================= office ================= */

function deskState(e) {
  const mine = S.tasks.filter((t) => t.employee_id === e.id);
  const running = mine.find((t) => t.status === "running");
  const review = mine.filter((t) => t.status === "review");
  const queued = mine.filter((t) => t.status === "queued");
  if (running) return ["working", `شغل جاري: ${running.title}`];
  if (review.length) return ["review", review.length === 1 ? `سلّم: ${review[0].title}` : `${review.length} تسليمات بانتظارك`];
  if (queued.length) return ["queued", `في الطابور: ${queued[0].title}`];
  return ["idle", "متاح للتكليف"];
}

function viewOffice() {
  const rooms = DEPTS.map(([dept, label]) => {
    const desks = S.employees.filter((e) => e.department === dept).map((e) => {
      const [state, text] = deskState(e);
      const open = S.tasks.filter((t) => t.employee_id === e.id && !["done", "proposed"].includes(t.status)).length;
      return `
        <button class="desk" data-action="open-employee" data-id="${esc(e.id)}" data-state="${state}">
          <span class="desk-top"><span class="screen"></span><span class="desk-count">${open ? `${open} مفتوحة` : ""}</span></span>
          <span class="desk-body">
            <span class="who">${avatar(e)}<span><strong>${esc(e.name)}</strong><span>${esc(e.title_ar)}</span><span class="en" dir="ltr">${esc(e.title_en)}</span></span></span>
            <span class="state">${esc(text)}</span>
          </span>
        </button>`;
    }).join("");
    return `<section class="room" data-dept="${dept}"><span class="room-plate">${label}</span><div class="desks">${desks}</div></section>`;
  }).join("");
  return `<div class="floor">${rooms}</div>`;
}

function officeBar() {
  const is3d = S.officeMode === "3d";
  return `
    <div class="legend">
      <span><i style="background:var(--working)"></i>شغال على تاسك</span>
      <span><i style="background:var(--review)"></i>سلّم وبانتظار مراجعتك</span>
      <span><i style="background:#a8a294"></i>متاح</span>
      ${is3d ? "" : "<span>اضغط على أي مكتب لتشوف الموظف وتكلفه.</span>"}
      <span class="mode-switch">
        <button class="chip ${is3d ? "active" : ""}" data-action="office-mode" data-id="3d">ماكيت 3D</button>
        <button class="chip ${is3d ? "" : "active"}" data-action="office-mode" data-id="2d">مخطط 2D</button>
      </span>
    </div>`;
}

const officeStates = () => Object.fromEntries(S.employees.map((e) => [e.id, deskState(e)]));

function renderOffice(main) {
  if (S.officeMode !== "3d") { main.innerHTML = officeBar() + viewOffice(); return; }
  if (!window.Office3D) { // the 3D module is still loading
    main.innerHTML = officeBar() + `<div class="stage3d"><p class="stage-msg">جاري تحميل المجسم...</p></div>`;
    addEventListener("office3d-ready", () => S.view === "office" && render(), { once: true });
    return;
  }
  // build the scene once; later refreshes only update who is doing what
  if (!Office3D.mounted() || !$("stage3d")) {
    main.innerHTML = officeBar() + `<div class="stage3d" id="stage3d"></div>`;
    if (!Office3D.mount($("stage3d"), S.employees, (id) => openDrawer("employee", id))) {
      S.officeMode = "2d";
      toast("المتصفح ده مش بيدعم العرض 3D، فتم التحويل للمخطط 2D.");
      return renderOffice(main);
    }
  }
  Office3D.update(officeStates());
}

/* ================= tasks ================= */

function taskRow(t) {
  const e = emp(t.employee_id);
  const sub = [e ? `${e.name}، ${role(e)}` : "", fmtDateTime(t.created_at), t.recurring_id ? "متكررة" : "", t.kind === "plan" ? "توزيع على الفريق" : "", t.pipeline_id ? `خط إنتاج، خطوة ${t.step}` : ""]
    .filter(Boolean).join(" · ");
  return `
    <button class="item" data-action="open-task" data-id="${t.id}">
      ${e ? avatar(e) : ""}
      <span class="item-main"><strong>${esc(t.title)}</strong><span>${esc(sub)}</span></span>
      <span class="pill ${t.status}">${STATUS[t.status]}</span>
    </button>`;
}

function viewTasks() {
  const counts = {};
  for (const t of S.tasks) counts[t.status] = (counts[t.status] ?? 0) + 1;
  const chips = S.view === "review" ? "" : `<div class="chips">${
    [["all", "الكل"], ...Object.entries(STATUS)].map(([key, label]) =>
      `<button class="chip ${S.filter === key ? "active" : ""}" data-action="filter" data-id="${key}">${label}${key !== "all" && counts[key] ? ` (${counts[key]})` : ""}</button>`).join("")
  }</div>`;
  const rows = S.tasks.filter((t) => S.filter === "all" || t.status === S.filter);
  if (!rows.length) {
    return chips + (S.view === "review"
      ? `<div class="empty"><strong>مفيش تسليمات بانتظارك</strong>لما موظف يخلص تاسك هيظهر هنا عشان تراجعه وتعتمده.</div>`
      : `<div class="empty"><strong>مفيش مهام هنا</strong>ابدأ بتكليف جديد من الزر اللي فوق.</div>`);
  }
  return chips + `<div class="list">${rows.map(taskRow).join("")}</div>`;
}

/* ================= recurring ================= */

function describeSchedule(r) {
  const time = `الساعة ${r.hour}:00`;
  if (r.frequency === "daily") return `كل يوم ${time}`;
  if (r.frequency === "weekly") return `كل أسبوع يوم ${DAYS[r.day_of_week]} ${time}`;
  return `يوم ${r.day_of_month} من كل شهر ${time}`;
}

function viewRecurring() {
  const paused = S.company && !S.company.scheduler_enabled
    ? `<div class="error-box" style="margin-bottom:14px">المجدول التلقائي متوقف من صفحة بيانات الشركة، فالمهام المتكررة مش هتتنفذ لحد ما تشغله.</div>` : "";
  const rows = S.recurring.map((r) => {
    const e = emp(r.employee_id);
    return `
      <div class="item rec">
        <label class="switch" title="تشغيل / إيقاف"><input type="checkbox" data-action="toggle-recurring" data-id="${r.id}" ${r.active ? "checked" : ""} aria-label="تفعيل ${esc(r.title)}"><i></i></label>
        <span class="item-main"><strong>${esc(r.title)}</strong><span>${esc(e ? e.name + "، " + role(e) : "")} · ${describeSchedule(r)}</span></span>
        <span class="actions">
          <button class="btn sm" data-action="edit-recurring" data-id="${r.id}">تعديل</button>
          <button class="btn sm danger" data-action="delete-recurring" data-id="${r.id}">حذف</button>
        </span>
      </div>`;
  }).join("");
  return `
    ${paused}
    <p class="muted" style="margin-bottom:14px">المهام المفعّلة بتتنفذ لوحدها في ميعادها حتى لو الموقع مقفول، والتسليم بيستناك في المراجعة. كل تنفيذ بيستهلك من رصيد Claude API.</p>
    <div class="actions" style="margin-bottom:14px"><button class="btn" data-action="new-recurring">+ مهمة متكررة جديدة</button></div>
    ${rows ? `<div class="list">${rows}</div>` : `<div class="empty"><strong>مفيش مهام متكررة</strong>أضف مهمة يومية أو أسبوعية أو شهرية.</div>`}`;
}

/* ================= company memory ================= */

function viewKnowledge() {
  return `
    <p class="muted" style="margin-bottom:14px">كل اللي تحفظه هنا بيقراه كل موظف قبل أي تاسك: دليل الهوية، المنتجات والأسعار، أحسن إعلاناتك، وأي تعليمات ثابتة. كل ما الذاكرة تكبر، كل تاسك بيستهلك توكنز أكتر، فوقّف المراجع اللي مش محتاجها.</p>
    <div class="actions" style="margin-bottom:14px"><button class="btn primary" data-action="new-knowledge">+ أضف مرجع</button></div>
    <div id="kb-list"><p class="muted">جاري التحميل...</p></div>`;
}

function knowledgeList() {
  if (!S.knowledge.length) return `<div class="empty"><strong>الذاكرة فاضية</strong>ابدأ بدليل الهوية وقائمة المنتجات والأسعار، واحفظ أي تسليم يعجبك كمرجع من صفحة التاسك.</div>`;
  const total = S.knowledge.filter((k) => k.active).reduce((s, k) => s + k.content.length, 0);
  return `<p class="muted small" style="margin-bottom:8px">المفعّل حاليا: ${S.knowledge.filter((k) => k.active).length} مراجع، حوالي ${total.toLocaleString("en-US")} حرف.${total > 48000 ? " ده أكبر من اللي الموظف بيقراه في التاسك الواحد (48,000 حرف)، فالأقدم ممكن ما يتقراش." : ""}</p>
    <div class="list">${S.knowledge.map((k) => `
      <div class="item rec">
        <label class="switch" title="تشغيل / إيقاف"><input type="checkbox" data-action="toggle-knowledge" data-id="${k.id}" ${k.active ? "checked" : ""} aria-label="تفعيل ${esc(k.title)}"><i></i></label>
        <span class="item-main"><strong>${esc(k.title)}</strong><span>${KINDS[k.kind] ?? ""} · ${k.content.length.toLocaleString("en-US")} حرف · ${fmtDate(k.created_at)}</span></span>
        <span class="actions">
          <button class="btn sm" data-action="edit-knowledge" data-id="${k.id}">فتح وتعديل</button>
          <button class="btn sm danger" data-action="delete-knowledge" data-id="${k.id}">حذف</button>
        </span>
      </div>`).join("")}</div>`;
}

async function loadKnowledge() {
  const { data, error } = await sb.from("knowledge").select("*").order("created_at", { ascending: false });
  if (error) return fail(error, "تعذر تحميل الذاكرة");
  S.knowledge = data;
  if ($("kb-list")) $("kb-list").innerHTML = knowledgeList();
}

function modalKnowledge(id) {
  const k = S.knowledge.find((x) => x.id === id) ?? { kind: "brand" };
  openModal(`
    <h3>${id ? "تعديل مرجع" : "مرجع جديد في ذاكرة الشركة"}</h3>
    <form class="form" id="knowledge-form" data-id="${id ?? ""}">
      <div class="row">
        <label>العنوان<input id="k-title" required maxlength="160" value="${esc(k.title)}" placeholder="مثال: دليل الهوية البصرية"></label>
        <label>النوع<select id="k-kind">${Object.entries(KINDS).map(([v, l]) => `<option value="${v}" ${k.kind === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      <label>المحتوى <span class="hint">الصق النص هنا، أو اختار ملف نصي (txt أو md أو csv)</span>
        <textarea id="k-content" rows="11" required>${esc(k.content)}</textarea></label>
      <input type="file" id="k-file" accept=".txt,.md,.csv,.json,text/plain">
      <p id="knowledge-msg" class="form-msg" role="status"></p>
      <div class="actions"><button class="btn primary" type="submit">حفظ</button><button class="btn" type="button" data-action="close-modal">إلغاء</button></div>
    </form>`);
  $("k-file").addEventListener("change", async (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    if (file.size > 300000) { $("knowledge-msg").textContent = "الملف كبير. الحد 300 كيلوبايت من النص."; return; }
    $("k-content").value = await file.text();
    if (!$("k-title").value) $("k-title").value = file.name.replace(/\.[^.]+$/, "");
  });
}

async function submitKnowledge(ev) {
  ev.preventDefault();
  const id = ev.target.dataset.id;
  const row = { title: $("k-title").value.trim(), kind: $("k-kind").value, content: $("k-content").value.trim(), updated_at: new Date().toISOString() };
  if (!row.content) return;
  const { error } = id ? await sb.from("knowledge").update(row).eq("id", id) : await sb.from("knowledge").insert(row);
  if (error) { $("knowledge-msg").textContent = error.message; return; }
  closeModal();
  toast("تم الحفظ. الموظفين هيقروه من التاسك الجاي.");
  if (S.view === "knowledge") await loadKnowledge();
}

/* ================= company ================= */

function viewCompany() {
  const c = S.company ?? {};
  const field = (id, label, hint, rows = 2) => `
    <label>${label}${hint ? ` <span class="hint">${hint}</span>` : ""}
      <textarea id="c-${id}" rows="${rows}">${esc(c[id])}</textarea></label>`;
  return `
    <form class="panel form" id="company-form">
      <div><h3>بيانات الشركة</h3>
      <p class="muted">كل موظف بيقرأ البيانات دي قبل ما ينفذ أي تاسك. كل ما كانت أدق، الشغل هيطلع أقرب للي انت عايزه.</p></div>
      <div class="row">
        <label>اسم الشركة / العلامة<input id="c-name" value="${esc(c.name)}"></label>
        <label>المجال<input id="c-industry" value="${esc(c.industry)}" placeholder="مثال: متجر إلكتروني لمستحضرات التجميل"></label>
      </div>
      ${field("description", "نبذة عن الشركة", "", 3)}
      ${field("products", "المنتجات / الخدمات والأسعار", "")}
      ${field("audience", "الجمهور المستهدف", "السن، الاهتمامات، المشاكل اللي بتحلها لهم")}
      <div class="row">
        <label>الأسواق<input id="c-markets" value="${esc(c.markets)}" placeholder="مصر، السعودية..."></label>
        <label>نبرة الصوت<input id="c-tone" value="${esc(c.tone)}" placeholder="ودودة بالعامية المصرية..."></label>
      </div>
      ${field("competitors", "المنافسون", "")}
      ${field("goals", "الأهداف الحالية", "مثال: 200 طلب شهريا بتكلفة أقل من 80 جنيه للطلب")}

      <div><h3 style="margin-top:8px">إعدادات التشغيل</h3></div>
      <div class="row">
        <label>نموذج الذكاء الاصطناعي
          <select id="c-model">${MODELS.map(([v, l]) => `<option value="${v}" ${c.model === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>مستوى التفكير
          <select id="c-effort">
            ${[["low", "سريع"], ["medium", "متوازن (الافتراضي)"], ["high", "عميق: أبطأ وأغلى"]].map(([v, l]) => `<option value="${v}" ${c.effort === v ? "selected" : ""}>${l}</option>`).join("")}
          </select></label>
        <label>المنطقة الزمنية<input id="c-timezone" value="${esc(c.timezone)}" dir="ltr"></label>
      </div>
      <div class="row">
        <label>سقف المصاريف الشهري بالدولار <span class="hint">سيبه فاضي لو مش عايز سقف</span><input type="number" id="c-monthly_budget_usd" min="0" step="0.5" value="${c.monthly_budget_usd ?? ""}" dir="ltr"></label>
        <label>سقف المصاريف اليومي بالدولار <span class="hint">سيبه فاضي لو مش عايز سقف</span><input type="number" id="c-daily_budget_usd" min="0" step="0.5" value="${c.daily_budget_usd ?? ""}" dir="ltr"></label>
      </div>
      <p class="muted small">لما المصروف التقديري يوصل للسقف، أي تاسك جديد بيقف ويظهرلك السبب، ومفيش حاجة بتتنفذ لحد ما ترفع السقف أو تبدأ فترة جديدة.</p>
      <label class="check"><input type="checkbox" id="c-scheduler_enabled" ${c.scheduler_enabled ? "checked" : ""}> تشغيل المهام المتكررة تلقائيا في مواعيدها</label>
      <label class="check"><input type="checkbox" id="c-web_search_enabled" ${c.web_search_enabled !== false ? "checked" : ""}> السماح للموظفين بالبحث على الإنترنت <span class="hint">للموظفين المفعّل عندهم البحث. تكلفته حوالي 0.01 دولار لكل عملية بحث، بحد أقصى 5 في المهمة.</span></label>
      <p id="company-msg" class="form-msg" role="status"></p>
      <div class="actions"><button class="btn primary" type="submit">حفظ</button></div>
    </form>
    <div class="panel">
      <h3>المصاريف</h3>
      <p class="muted">تكلفة تقديرية محسوبة من التوكنز وعمليات البحث والصور. الفاتورة الفعلية في حسابك على Claude Console وعند مزوّد الصور.</p>
      <div class="stats" id="usage"><span class="muted">جاري الحساب...</span></div>
    </div>`;
}

async function loadUsage() {
  const [spend, rows] = await Promise.all([
    sb.rpc("spend_summary"),
    sb.from("deliverables").select("cost_usd,created_at,tasks(employee_id)"),
  ]);
  const box = $("usage");
  if (!box) return;
  if (spend.error || rows.error) { box.innerHTML = `<span class="muted">تعذر تحميل المصاريف.</span>`; return; }
  const { today, month } = spend.data?.[0] ?? { today: 0, month: 0 };
  const c = S.company ?? {}, data = rows.data;
  const total = data.reduce((s, d) => s + Number(d.cost_usd), 0);
  const limit = (cap) => (cap == null ? "" : ` من ${usd(cap)}`);
  const bar = (spent, cap) => cap == null ? "" : `<div class="bar ${Number(spent) >= Number(cap) ? "over" : ""}"><i style="width:${Math.min(100, Number(cap) ? spent / cap * 100 : 100)}%"></i></div>`;
  // this month, per employee
  const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
  const by = {};
  for (const d of data) {
    if (new Date(d.created_at) < start) continue;
    const id = d.tasks?.employee_id; if (!id) continue;
    by[id] = by[id] ?? { cost: 0, n: 0 }; by[id].cost += Number(d.cost_usd); by[id].n++;
  }
  const people = Object.entries(by).sort((x, y) => y[1].cost - x[1].cost).map(([id, v]) => {
    const e = emp(id);
    return e ? `<div class="item rec">${avatar(e)}<span class="item-main"><strong>${esc(e.name)}</strong><span>${esc(role(e))} · ${v.n} تسليم</span></span><strong dir="ltr">${usd(v.cost)}</strong></div>` : "";
  }).join("");
  box.innerHTML = `
    <div><strong dir="ltr">${usd(today)}</strong><span>النهارده${limit(c.daily_budget_usd)}</span>${bar(today, c.daily_budget_usd)}</div>
    <div><strong dir="ltr">${usd(month)}</strong><span>الشهر ده${limit(c.monthly_budget_usd)}</span>${bar(month, c.monthly_budget_usd)}</div>
    <div><strong dir="ltr">${usd(total)}</strong><span>من البداية، في ${data.length} تسليم</span></div>`;
  box.insertAdjacentHTML("afterend", `<div id="usage-people">${people ? `<span class="section-label">مصروف كل موظف الشهر ده</span><div class="list">${people}</div>` : ""}</div>`);
}

async function saveCompany(ev) {
  ev.preventDefault();
  const v = (id) => $(`c-${id}`).value.trim();
  const patch = { updated_at: new Date().toISOString(), scheduler_enabled: $("c-scheduler_enabled").checked, web_search_enabled: $("c-web_search_enabled").checked };
  for (const k of ["name", "industry", "description", "products", "audience", "markets", "tone", "competitors", "goals", "model", "effort"]) patch[k] = v(k);
  patch.timezone = v("timezone") || "Africa/Cairo";
  for (const k of ["monthly_budget_usd", "daily_budget_usd"]) patch[k] = v(k) === "" ? null : Math.max(0, Number(v(k)) || 0);
  const msg = $("company-msg");
  try { new Intl.DateTimeFormat("en", { timeZone: patch.timezone }); }
  catch { msg.className = "form-msg"; msg.textContent = "المنطقة الزمنية غير صحيحة. مثال: Africa/Cairo"; return; }
  const { data, error } = await sb.from("company_profile").update(patch).eq("id", 1).select().single();
  if (error) { msg.className = "form-msg"; msg.textContent = error.message; return; }
  S.company = data;
  msg.className = "form-msg ok"; msg.textContent = "تم الحفظ.";
  renderChrome();
  $("usage-people")?.remove(); loadUsage();
}

/* ================= drawers ================= */

function openDrawer(type, id) { S.drawer = { type, id }; $("drawer-wrap").hidden = false; renderDrawer(); }
function closeDrawer() { S.drawer = null; $("drawer-wrap").hidden = true; }

async function renderDrawer() {
  if (!S.drawer) return;
  if (S.drawer.type === "employee") return renderEmployee(S.drawer.id);
  return renderTask(S.drawer.id);
}

function renderEmployee(id) {
  const e = emp(id);
  if (!e) return closeDrawer();
  const mine = S.tasks.filter((t) => t.employee_id === id).slice(0, 12);
  $("drawer").innerHTML = `
    <div class="head">
      <div class="who">${avatar(e, "lg")}<span><strong style="font-size:19px">${esc(e.name)}</strong><span>${esc(e.title_ar)} · ${esc(e.title_en)}</span></span></div>
      <button class="x" data-action="close-drawer" aria-label="إغلاق">×</button>
    </div>
    <p>${esc(e.specialty)}</p>
    <div class="actions">
      <button class="btn primary" data-action="new-task" data-id="${esc(e.id)}">كلّف ${esc(e.name)} بمهمة</button>
      <button class="btn" data-action="new-recurring" data-id="${esc(e.id)}">مهمة متكررة</button>
    </div>
    <span class="section-label">إعدادات شغله</span>
    <div class="form emp-settings">
      <div class="row">
        <label>النموذج
          <select data-emp-setting="model" data-id="${esc(e.id)}"><option value="">افتراضي الشركة</option>${MODELS.map(([v, l]) => `<option value="${v}" ${e.model === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>مستوى التفكير
          <select data-emp-setting="effort" data-id="${esc(e.id)}"><option value="">افتراضي الشركة</option>${EFFORTS.map(([v, l]) => `<option value="${v}" ${e.effort === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      </div>
      <label class="check"><input type="checkbox" data-emp-setting="web_search" data-id="${esc(e.id)}" ${e.web_search ? "checked" : ""}> يبحث على الإنترنت وقت الشغل ويذكر مصادره</label>
      <label class="check"><input type="checkbox" data-emp-setting="image_gen" data-id="${esc(e.id)}" ${e.image_gen ? "checked" : ""}> يولّد صورا فعلية مع التسليم <span class="hint">محتاج مفتاح OpenAI أو Gemini، وكل صورة لها تكلفة عند المزوّد.</span></label>
    </div>
    ${e.playbook ? `<span class="section-label">معاييره المهنية</span>
    <ul class="plain">${e.playbook.split("\n").map((l) => l.replace(/^-\s*/, "").trim()).filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
    <span class="section-label">المسؤوليات</span>
    <ul class="plain">${e.responsibilities.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    ${e.tools.length ? `<span class="section-label">الأدوات</span><div class="tags">${e.tools.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
    <span class="section-label">مؤشرات الأداء (KPIs)</span>
    <div class="tags">${e.kpis.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</div>
    <span class="section-label">آخر المهام</span>
    ${mine.length ? `<div class="list">${mine.map(taskRow).join("")}</div>` : `<p class="muted">لسه ما اتكلفش بأي مهمة.</p>`}`;
}

async function renderTask(id) {
  const t = S.tasks.find((x) => x.id === id);
  if (!t) return closeDrawer();
  const e = emp(t.employee_id);
  const [{ data: versions }, { data: notes }] = await Promise.all([
    sb.from("deliverables").select("*").eq("task_id", id).order("version", { ascending: false }),
    sb.from("task_feedback").select("*").eq("task_id", id).order("created_at"),
  ]);
  if (S.drawer?.id !== id) return; // the manager moved on while this loaded
  const latest = versions?.[0];
  const children = S.tasks.filter((c) => c.parent_id === id);
  const proposed = children.filter((c) => c.status === "proposed");

  let body = "";
  if (t.status === "queued" || t.status === "running") {
    body = `<div class="working-box"><span class="spinner"></span><span>${esc(e?.name ?? "الموظف")} ${t.status === "running" ? "شغال على المهمة دلوقتي. ممكن تاخد من دقيقة لخمس دقايق." : "هيبدأ في المهمة خلال لحظات."}</span></div>`;
  } else if (t.status === "failed") {
    body = `<div class="error-box"><strong>المهمة ما اتنفذتش.</strong><br>${esc(t.error ?? "")}</div>`;
  } else if (t.status === "proposed") {
    body = `<p class="muted">مهمة مقترحة من خطة التوزيع. اعتمدها عشان تتنفذ.</p>`;
  } else if (t.status === "waiting") {
    body = `<p class="muted">${esc(e?.name ?? "الموظف")} مستني الزميل اللي قبله في خط الإنتاج يخلص، وهيبدأ لوحده.</p>`;
  }
  const cost = (versions ?? []).reduce((s, v) => s + Number(v.cost_usd ?? 0), 0);
  const steps = t.pipeline_id ? S.tasks.filter((x) => x.pipeline_id === t.pipeline_id).sort((x, y) => x.step - y.step) : [];
  const chain = steps.length ? `
    <span class="section-label">خط الإنتاج (${steps.length} خطوات)</span>
    <div class="list chain">${steps.map((s) => s.id === t.id ? `<div class="item here">${taskRow(s).replace(/^\s*<button class="item"[^>]*>/, "").replace(/<\/button>\s*$/, "")}</div>` : taskRow(s)).join("")}</div>` : "";
  const keep = latest ? `<button class="btn" data-action="save-memory" data-id="${t.id}">احفظه في ذاكرة الشركة</button>` : "";
  const doc = latest ? `
    <div class="meta"><span class="section-label">التسليم${versions.length > 1 ? `، النسخة ${latest.version}` : ""}</span><span>${fmtDateTime(latest.created_at)}</span>
      ${cost ? `<span title="تكلفة تقديرية لكل نسخ المهمة">التكلفة: <b dir="ltr">${usd(cost)}</b></span>` : ""}
      <button class="btn sm" data-action="copy" data-id="${t.id}">نسخ</button></div>
    <div class="doc" id="doc">${md(latest.content)}</div>` : "";

  const kids = children.length ? `
    <span class="section-label">تكليفات الفريق من هذه الخطة</span>
    ${proposed.length ? `<div class="actions"><button class="btn primary" data-action="approve-children" data-id="${t.id}">اعتمد التوزيع وشغّل ${proposed.length} مهام</button></div>` : ""}
    <div class="list">${children.map(taskRow).join("")}</div>` : "";

  const history = notes?.length ? `
    <span class="section-label">ملاحظاتك السابقة</span>
    <ul class="plain">${notes.map((n) => `<li>${esc(n.body)}</li>`).join("")}</ul>` : "";

  let actions = "";
  if (t.status === "review") {
    actions = `
      <div class="actions">
        <button class="btn primary" data-action="approve" data-id="${t.id}">✓ اعتماد</button>
        ${keep}
        <button class="btn danger" data-action="delete-task" data-id="${t.id}">حذف</button>
      </div>
      <label>عايز تعديل؟ اكتب ملاحظتك و${esc(e?.name ?? "الموظف")} هيسلّم نسخة جديدة
        <textarea id="revise-text" placeholder="مثال: خلي النبرة أخف، وزوّد 3 أفكار ريلز"></textarea></label>
      <div class="actions"><button class="btn" data-action="revise" data-id="${t.id}">اطلب تعديل</button></div>`;
  } else if (t.status === "failed") {
    actions = `<div class="actions"><button class="btn primary" data-action="retry" data-id="${t.id}">أعد المحاولة</button><button class="btn danger" data-action="delete-task" data-id="${t.id}">حذف</button></div>`;
  } else if (t.status === "proposed") {
    actions = `<div class="actions"><button class="btn primary" data-action="retry" data-id="${t.id}">اعتمد ونفّذ</button><button class="btn danger" data-action="delete-task" data-id="${t.id}">حذف</button></div>`;
  } else if (t.status === "done") {
    actions = `<div class="actions"><button class="btn" data-action="reopen" data-id="${t.id}">أعد فتحها للمراجعة</button>${keep}<button class="btn danger" data-action="delete-task" data-id="${t.id}">حذف</button></div>`;
  } else {
    actions = `<div class="actions"><button class="btn danger" data-action="delete-task" data-id="${t.id}">إلغاء وحذف</button></div>`;
  }

  $("drawer").innerHTML = `
    <div class="head"><h3>${esc(t.title)}</h3><button class="x" data-action="close-drawer" aria-label="إغلاق">×</button></div>
    <div class="meta">
      <span class="pill ${t.status}">${STATUS[t.status]}</span>
      ${e ? `<span>${esc(e.name)}، ${esc(role(e))}</span>` : ""}
      <span>${fmtDateTime(t.created_at)}</span>
      ${t.due_date ? `<span>التسليم: ${fmtDate(t.due_date)}</span>` : ""}
      ${t.priority === "high" ? `<span style="color:var(--failed)">أولوية عالية</span>` : ""}
    </div>
    ${t.brief ? `<div class="brief">${esc(t.brief)}</div>` : ""}
    ${body}${doc}${kids}${chain}${history}${actions}`;
  S.drawer.content = latest?.content ?? "";
}

/* ================= modals ================= */

function openModal(html) { $("modal").innerHTML = html; $("modal-wrap").hidden = false; $("modal").querySelector("input,select,textarea")?.focus(); }
function closeModal() { $("modal-wrap").hidden = true; $("modal").innerHTML = ""; }

const employeeOptions = (selected) => DEPTS.map(([dept, label]) =>
  `<optgroup label="${label}">${S.employees.filter((e) => e.department === dept).map((e) =>
    `<option value="${esc(e.id)}" ${e.id === selected ? "selected" : ""}>${esc(e.name)}، ${esc(e.title_ar)} (${esc(e.title_en)})</option>`).join("")}</optgroup>`).join("");

function modalNewTask(employeeId) {
  openModal(`
    <h3>تكليف جديد</h3>
    <form class="form" id="task-form">
      <label>الموظف<select id="t-employee" required>${employeeOptions(employeeId)}</select></label>
      <div id="t-templates" class="templates" hidden></div>
      <label>عنوان المهمة<input id="t-title" required maxlength="200" placeholder="مثال: خطة محتوى شهر يناير لإنستجرام"></label>
      <label>التفاصيل <span class="hint">اكتب المطلوب بالظبط، وأي أرقام أو بيانات عندك الصقها هنا</span>
        <textarea id="t-brief" rows="5"></textarea></label>
      <div class="row">
        <label>الأولوية<select id="t-priority"><option value="normal">عادية</option><option value="high">عالية</option><option value="low">منخفضة</option></select></label>
        <label>موعد التسليم <span class="hint">اختياري</span><input type="date" id="t-due"></label>
      </div>
      <label class="check" id="t-plan-wrap" hidden><input type="checkbox" id="t-plan"> هدف كبير: خليه يحط الخطة ويوزّع الشغل على الفريق</label>
      <p id="task-msg" class="form-msg" role="status"></p>
      <div class="actions"><button class="btn primary" type="submit">كلّف ونفّذ الآن</button><button class="btn" type="button" data-action="close-modal">إلغاء</button></div>
    </form>`);
  const sync = () => {
    const can = !!emp($("t-employee").value)?.can_delegate;
    $("t-plan-wrap").hidden = !can;
    if (!can) $("t-plan").checked = false;
    const templates = emp($("t-employee").value)?.task_templates ?? [];
    $("t-templates").hidden = !templates.length;
    $("t-templates").innerHTML = templates.length
      ? `<span class="hint">مهام جاهزة، اضغط واحدة وعدّل عليها:</span>` + templates.map((t, i) => `<button type="button" class="chip" data-action="use-template" data-id="${i}">${esc(t.title)}</button>`).join("")
      : "";
  };
  $("t-employee").addEventListener("change", sync); sync();
}

async function submitTask(ev) {
  ev.preventDefault();
  const btn = ev.target.querySelector("button[type=submit]");
  btn.disabled = true;
  const { data, error } = await sb.from("tasks").insert({
    employee_id: $("t-employee").value,
    title: $("t-title").value.trim(),
    brief: $("t-brief").value.trim(),
    priority: $("t-priority").value,
    due_date: $("t-due").value || null,
    kind: $("t-plan").checked ? "plan" : "work",
  }).select().single();
  if (error) { btn.disabled = false; $("task-msg").textContent = error.message; return; }
  closeModal();
  toast(`تم تكليف ${emp(data.employee_id)?.name ?? "الموظف"}، وبدأ الشغل.`);
  runNow(data.id);
  await refresh(true);
}

const P = { steps: [] };

function pipelineSteps() {
  return P.steps.map((id, i) => `
    <div class="pstep"><b>${i + 1}</b>
      <select data-pstep="${i}" aria-label="موظف الخطوة ${i + 1}">${employeeOptions(id)}</select>
      <button type="button" class="btn sm" data-action="pipeline-remove" data-id="${i}" ${P.steps.length <= 2 ? "disabled" : ""} aria-label="حذف الخطوة">×</button>
    </div>`).join("") + (P.steps.length < 6 ? `<button type="button" class="btn sm" data-action="pipeline-add">+ خطوة</button>` : "");
}

function modalPipeline() {
  P.steps = LINES[0][1].filter(emp);
  openModal(`
    <h3>خط إنتاج جديد</h3>
    <p class="muted small">طلب واحد يمشي على أكتر من موظف بالترتيب. كل واحد بيبني على شغل اللي قبله، والتسليم النهائي بس هو اللي بيوصلك للمراجعة.</p>
    <form class="form" id="pipeline-form">
      <div class="templates"><span class="hint">خطوط جاهزة:</span>${LINES.map(([label], i) => `<button type="button" class="chip" data-action="pipeline-preset" data-id="${i}">${label}</button>`).join("")}</div>
      <label>عنوان الطلب<input id="p-title" required maxlength="160" placeholder="مثال: بوست إطلاق المنتج الجديد"></label>
      <label>التفاصيل <span class="hint">اكتب المطلوب مرة واحدة، وكل موظف هياخد منه اللي يخص دوره</span>
        <textarea id="p-brief" rows="4" required></textarea></label>
      <span class="section-label">الخطوات بالترتيب</span>
      <div id="p-steps">${pipelineSteps()}</div>
      <p class="muted small">كل خطوة تسليم مستقل بتكلفته، فخط من 3 خطوات بيكلف تقريبا 3 مهام.</p>
      <p id="pipeline-msg" class="form-msg" role="status"></p>
      <div class="actions"><button class="btn primary" type="submit">شغّل الخط</button><button class="btn" type="button" data-action="close-modal">إلغاء</button></div>
    </form>`);
  $("p-title").focus();
}

async function submitPipeline(ev) {
  ev.preventDefault();
  const title = $("p-title").value.trim(), brief = $("p-brief").value.trim(), n = P.steps.length;
  if (n < 2) return;
  const btn = ev.target.querySelector("button[type=submit]");
  btn.disabled = true;
  const pipeline = crypto.randomUUID(), ids = P.steps.map(() => crypto.randomUUID());
  const rows = P.steps.map((employee_id, i) => ({
    id: ids[i], employee_id, title: `${title} · ${i + 1}/${n}`, brief,
    status: i ? "waiting" : "queued", pipeline_id: pipeline, step: i + 1, depends_on: i ? ids[i - 1] : null,
  }));
  const { error } = await sb.from("tasks").insert(rows);
  if (error) { btn.disabled = false; $("pipeline-msg").textContent = error.message; return; }
  closeModal();
  toast(`الخط اشتغل: ${P.steps.map((id) => emp(id)?.name).join(" ← ")}`);
  runNow(ids[0]);
  await refresh(true);
}

function modalRecurring(recurringId, employeeId) {
  const r = S.recurring.find((x) => x.id === recurringId) ?? { frequency: "daily", hour: 9, day_of_week: 7, day_of_month: 1, employee_id: employeeId };
  openModal(`
    <h3>${recurringId ? "تعديل مهمة متكررة" : "مهمة متكررة جديدة"}</h3>
    <form class="form" id="recurring-form" data-id="${recurringId ?? ""}">
      <label>الموظف<select id="r-employee" required>${employeeOptions(r.employee_id)}</select></label>
      <label>عنوان المهمة<input id="r-title" required maxlength="200" value="${esc(r.title)}"></label>
      <label>التفاصيل<textarea id="r-brief" rows="4">${esc(r.brief)}</textarea></label>
      <div class="row">
        <label>التكرار<select id="r-frequency">
          ${[["daily", "يومي"], ["weekly", "أسبوعي"], ["monthly", "شهري"]].map(([v, l]) => `<option value="${v}" ${r.frequency === v ? "selected" : ""}>${l}</option>`).join("")}
        </select></label>
        <label id="r-dow-wrap">اليوم<select id="r-dow">${Object.entries(DAYS).map(([v, l]) => `<option value="${v}" ${+v === (r.day_of_week ?? 7) ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label id="r-dom-wrap">يوم الشهر<input type="number" id="r-dom" min="1" max="28" value="${r.day_of_month ?? 1}"></label>
        <label>الساعة<select id="r-hour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === r.hour ? "selected" : ""}>${h}:00</option>`).join("")}</select></label>
      </div>
      <p id="recurring-msg" class="form-msg" role="status"></p>
      <div class="actions"><button class="btn primary" type="submit">حفظ وتفعيل</button><button class="btn" type="button" data-action="close-modal">إلغاء</button></div>
    </form>`);
  const sync = () => {
    const f = $("r-frequency").value;
    $("r-dow-wrap").hidden = f !== "weekly";
    $("r-dom-wrap").hidden = f !== "monthly";
  };
  $("r-frequency").addEventListener("change", sync); sync();
}

async function submitRecurring(ev) {
  ev.preventDefault();
  const id = ev.target.dataset.id, frequency = $("r-frequency").value;
  const dom = Math.min(28, Math.max(1, +$("r-dom").value || 1));
  const row = {
    employee_id: $("r-employee").value, title: $("r-title").value.trim(), brief: $("r-brief").value.trim(),
    frequency, hour: +$("r-hour").value, active: true,
    day_of_week: frequency === "weekly" ? +$("r-dow").value : null,
    day_of_month: frequency === "monthly" ? dom : null,
  };
  const { error } = id
    ? await sb.from("recurring_tasks").update(row).eq("id", id)
    : await sb.from("recurring_tasks").insert(row);
  if (error) { $("recurring-msg").textContent = error.message; return; }
  closeModal();
  toast("تم الحفظ. المهمة هتتنفذ في ميعادها تلقائيا.");
  await refresh(true);
}

/* ================= actions ================= */

const ACTIONS = {
  logout: () => sb.auth.signOut(),
  "close-drawer": closeDrawer,
  "close-modal": closeModal,
  "new-task": (id) => modalNewTask(id),
  "new-recurring": (id) => modalRecurring(null, id),
  "edit-recurring": (id) => modalRecurring(id),
  "open-employee": (id) => openDrawer("employee", id),
  "open-task": (id) => openDrawer("task", id),
  filter: (id) => { S.filter = id; render(); },
  "new-pipeline": modalPipeline,
  "pipeline-preset": (i) => { P.steps = LINES[Number(i)][1].filter(emp); $("p-steps").innerHTML = pipelineSteps(); },
  "pipeline-add": () => { P.steps.push(P.steps.at(-1) ?? S.employees[0].id); $("p-steps").innerHTML = pipelineSteps(); },
  "pipeline-remove": (i) => { P.steps.splice(Number(i), 1); $("p-steps").innerHTML = pipelineSteps(); },
  "new-knowledge": () => modalKnowledge(),
  "edit-knowledge": (id) => modalKnowledge(id),
  async "delete-knowledge"(id) {
    if (!confirm("حذف المرجع ده من ذاكرة الشركة نهائيا؟")) return;
    const { error } = await sb.from("knowledge").delete().eq("id", id);
    if (error) return fail(error, "تعذر الحذف");
    await loadKnowledge();
  },
  async "save-memory"(id) {
    const t = S.tasks.find((x) => x.id === id);
    if (!t || !S.drawer?.content) return;
    const { error } = await sb.from("knowledge").insert({ title: t.title, kind: "approved", content: S.drawer.content, source_task_id: id });
    if (error) return fail(error, "تعذر الحفظ في الذاكرة");
    toast("اتحفظ في ذاكرة الشركة، والفريق هيستفيد منه في الشغل الجاي.");
  },
  "use-template": (i) => {
    const t = emp($("t-employee")?.value)?.task_templates?.[Number(i)];
    if (!t) return;
    $("t-title").value = t.title; $("t-brief").value = t.brief; $("t-brief").focus();
  },
  "office-mode": (id) => {
    S.officeMode = id === "2d" ? "2d" : "3d";
    try { localStorage.setItem("officeMode", S.officeMode); } catch { /* private mode */ }
    render();
  },

  async approve(id) {
    const { error } = await sb.from("tasks").update({ status: "done" }).eq("id", id);
    if (error) return fail(error, "تعذر الاعتماد");
    toast("تم الاعتماد.");
    closeDrawer();
    await refresh(true);
  },
  async reopen(id) {
    const { error } = await sb.from("tasks").update({ status: "review" }).eq("id", id);
    if (error) return fail(error, "تعذر إعادة الفتح");
    await refresh(true);
  },
  async revise(id) {
    const text = $("revise-text").value.trim();
    if (!text) return toast("اكتب ملاحظتك الأول.");
    const note = await sb.from("task_feedback").insert({ task_id: id, body: text });
    if (note.error) return fail(note.error, "تعذر حفظ الملاحظة");
    const { error } = await sb.from("tasks").update({ status: "queued", error: null }).eq("id", id);
    if (error) return fail(error, "تعذر طلب التعديل");
    toast("تم إرسال الملاحظة، وبدأ التعديل.");
    runNow(id);
    await refresh(true);
  },
  async retry(id) {
    const { error } = await sb.from("tasks").update({ status: "queued", error: null, attempts: 0 }).eq("id", id);
    if (error) return fail(error, "تعذر التشغيل");
    runNow(id);
    await refresh(true);
  },
  async "approve-children"(id) {
    const kids = S.tasks.filter((c) => c.parent_id === id && c.status === "proposed");
    const { error } = await sb.from("tasks").update({ status: "queued" }).eq("parent_id", id).eq("status", "proposed");
    if (error) return fail(error, "تعذر اعتماد التوزيع");
    toast(`تم توزيع ${kids.length} مهام على الفريق.`);
    kids.forEach((k) => runNow(k.id));
    await refresh(true);
  },
  async "delete-task"(id) {
    const t = S.tasks.find((x) => x.id === id);
    const line = t?.pipeline_id ? S.tasks.filter((x) => x.pipeline_id === t.pipeline_id).length : 0;
    if (!confirm(line > 1 ? `المهمة دي جزء من خط إنتاج. حذف الخط كله (${line} خطوات) وتسليماته نهائيا؟` : "حذف المهمة وكل تسليماتها نهائيا؟")) return;
    const { error } = line > 1
      ? await sb.from("tasks").delete().eq("pipeline_id", t.pipeline_id)
      : await sb.from("tasks").delete().eq("id", id);
    if (error) return fail(error, "تعذر الحذف");
    closeDrawer();
    await refresh(true);
  },
  async "delete-recurring"(id) {
    if (!confirm("حذف المهمة المتكررة؟ المهام اللي اتنفذت قبل كده هتفضل موجودة.")) return;
    const { error } = await sb.from("recurring_tasks").delete().eq("id", id);
    if (error) return fail(error, "تعذر الحذف");
    await refresh(true);
  },
  async copy() {
    try { await navigator.clipboard.writeText(S.drawer?.content ?? ""); toast("تم النسخ."); }
    catch { toast("تعذر النسخ، حدد النص وانسخه يدويا."); }
  },
};

document.addEventListener("click", (ev) => {
  const el = ev.target.closest("[data-action]");
  if (!el || el.matches("input")) return;
  ev.preventDefault();
  ACTIONS[el.dataset.action]?.(el.dataset.id);
});

// an employee's own model, effort and web search are saved as soon as they change
document.addEventListener("change", async (ev) => {
  const key = ev.target.dataset.empSetting;
  if (!key) return;
  const e = emp(ev.target.dataset.id);
  const value = ev.target.type === "checkbox" ? ev.target.checked : ev.target.value || null;
  const { error } = await sb.from("employees").update({ [key]: value }).eq("id", ev.target.dataset.id);
  if (error) return toast("تعذر الحفظ: " + error.message);
  if (e) e[key] = value;
  toast(`تم حفظ إعدادات ${e?.name ?? "الموظف"}.`);
});

document.addEventListener("change", async (ev) => {
  if (ev.target.dataset.pstep !== undefined) { P.steps[Number(ev.target.dataset.pstep)] = ev.target.value; return; }
  if (ev.target.dataset.action !== "toggle-knowledge") return;
  const { error } = await sb.from("knowledge").update({ active: ev.target.checked }).eq("id", ev.target.dataset.id);
  if (error) { ev.target.checked = !ev.target.checked; return fail(error, "تعذر التغيير"); }
  await loadKnowledge();
});

document.addEventListener("change", async (ev) => {
  if (ev.target.dataset.action !== "toggle-recurring") return;
  const { error } = await sb.from("recurring_tasks").update({ active: ev.target.checked }).eq("id", ev.target.dataset.id);
  if (error) { ev.target.checked = !ev.target.checked; return fail(error, "تعذر التغيير"); }
  toast(ev.target.checked ? "تم التفعيل." : "تم الإيقاف.");
  await refresh();
});

document.addEventListener("submit", (ev) => {
  if (ev.target.id === "task-form") submitTask(ev);
  else if (ev.target.id === "recurring-form") submitRecurring(ev);
  else if (ev.target.id === "company-form") saveCompany(ev);
  else if (ev.target.id === "knowledge-form") submitKnowledge(ev);
  else if (ev.target.id === "pipeline-form") submitPipeline(ev);
});

document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  if (!$("modal-wrap").hidden) closeModal();
  else if (!$("drawer-wrap").hidden) closeDrawer();
});

boot();
