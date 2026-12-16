/* 本机阅读账本。保留旧版存储，首次运行时复制到新格式。 */
const Bank = (() => {
  const key = "siqiKnowledgeBank.v2";
  const legacyKey = "siqiKnowledgeBank";
  const categories = ["文学", "科学", "历史", "艺术", "社会", "语言", " 其他".trim()];
  const currencies = { JPY: "日元", CNY: "人民币", USD: "美元" };
  const seed = [];
  let state;
  const clone = value => JSON.parse(JSON.stringify(value));
  const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const day = () => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  };
  const normalize = s => String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
  const workKey = b => normalize(b.title) + "|" + normalize(b.author);
  function init() {
    const stored = localStorage.getItem(key);
    if (stored !== null) {
      const parsed = JSON.parse(stored);
      if (parsed.version !== 2 || !Array.isArray(parsed.members) || !parsed.members.length || !Array.isArray(parsed.entries))
        throw new Error("本机账本格式异常，请先保留浏览器数据。");
      parsed.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
      parsed.timer = parsed.timer || null;
      state = parsed;
      return;
    }
    const member = { id: "reader-siqi", name: "思齐", goal: 50 };
    const raw = localStorage.getItem(legacyKey);
    const old = raw === null ? seed.map(([title,author,price,currency,date,category],i) =>
      ({ id: "book-" + String(i+1).padStart(3,"0"), title,author,price,currency,date,category })) : JSON.parse(raw);
    if (!Array.isArray(old)) throw new Error("旧版书目格式异常，请先保留浏览器数据。");
    const entries = old.filter(b => b && typeof b.title === "string").map(b => ({
      ...b, id: b.id || uid(), title: b.title, author: b.author || "",
      date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : day(),
      price: Math.max(0, Number(b.price) || 0), currency: currencies[b.currency] ? b.currency : "JPY",
      category: b.category || "其他", readerIds: [member.id]
    }));
    const next = { version: 2, members: [member], entries, sessions: [], timer: null };
    localStorage.setItem(key, JSON.stringify(next));
    state = next;
  }
  function update(change) {
    const next = clone(state);
    change(next);
    localStorage.setItem(key, JSON.stringify(next));
    state = next;
  }
  function validateBook(book) {
    if (!book.title.trim() || !book.author.trim() || !book.readerIds.length ||
        !Number.isFinite(book.price) || book.price < 0 || !currencies[book.currency] ||
        !/^\d{4}-\d{2}-\d{2}$/.test(book.date)) throw new Error("请检查书籍信息。");
  }
  function addEntry(book, editId = null) {
    validateBook(book);
    update(s => {
      const ids = book.readerIds.filter(id => s.members.some(m => m.id === id));
      if (!ids.length) throw new Error("请选择读者。");
      const existing = editId && s.entries.find(e => e.id === editId);
      if (editId && !existing) throw new Error("找不到要编辑的记录。");
      const entry = { ...book, id: existing ? existing.id : uid(), readerIds: [...new Set(ids)] };
      if (existing) Object.assign(existing, entry);
      else s.entries.push(entry);
    });
  }
  function deleteEntry(id) {
    update(s => {
      const index = s.entries.findIndex(e => e.id === id);
      if (index < 0) throw new Error("找不到要取消的记录。");
      s.entries.splice(index, 1);
    });
  }
  function setTimer(timer) { update(s => { s.timer = timer; }); }
  function saveSession(session) {
    update(s => {
      if (!s.members.some(m => m.id === session.readerId) || !Number.isFinite(session.elapsedMs) || session.elapsedMs < 1000)
        throw new Error("请先记录至少一秒的阅读时间。");
      s.sessions.push({ ...session, id: uid() });
      s.timer = null;
    });
  }
  function elapsed(timer, now = Date.now()) {
    return timer ? Math.max(0, timer.elapsedMs + (timer.startedAt ? Math.max(0,now-timer.startedAt) : 0)) : 0;
  }
  function restore(input) {
    if (!input || input.version !== 2 || !Array.isArray(input.members) || !input.members.length ||
        !Array.isArray(input.entries) || input.members.length > 100 || input.entries.length > 50000)
      throw new Error("备份格式不正确。");
    const text = (v, max = 200) => typeof v === "string" ? v.slice(0,max) : "";
    const date = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
    const members = input.members.map(m => {
      if (!m || !text(m.id,100) || !text(m.name,30).trim() || !Number.isInteger(m.goal) || m.goal < 1 || m.goal > 9999)
        throw new Error("备份中的家庭账户无效。");
      return { id:text(m.id,100), name:text(m.name,30), goal:m.goal };
    });
    const ids = new Set(members.map(m=>m.id));
    if (ids.size !== members.length || ids.has("all")) throw new Error("备份中的账户编号重复。");
    const entries = input.entries.map(e => {
      if (!e || !text(e.id,100) || !text(e.title).trim() || !date(e.date) ||
          !Number.isFinite(e.price) || e.price < 0 || !Object.hasOwn(currencies,e.currency) ||
          !Array.isArray(e.readerIds) || !e.readerIds.length || e.readerIds.some(id=>!ids.has(id)))
        throw new Error("备份中的阅读记录无效。");
      const reflections = {};
      for (const id of e.readerIds) {
        const r = e.reflections && Object.prototype.hasOwnProperty.call(e.reflections,id) ? e.reflections[id] : null;
        if (r) Object.defineProperty(reflections,id,{value:{note:text(r.note,4000),favorite:text(r.favorite,1000),
          learned:text(r.learned,1000)}, enumerable:true, configurable:true});
      }
      return {id:text(e.id,100),title:text(e.title),author:text(e.author,120),date:e.date,price:e.price,
        currency:e.currency,category:categories.includes(e.category)?e.category:"其他",
        readerIds:[...new Set(e.readerIds)],reflections,coverId:Number.isInteger(e.coverId)&&e.coverId>0?e.coverId:null,
        isbn:text(e.isbn,20),source:text(e.source,40)};
    });
    if (new Set(entries.map(e=>e.id)).size !== entries.length) throw new Error("备份中的记录编号重复。");
    const rawSessions = input.sessions || [];
    if (!Array.isArray(rawSessions) || rawSessions.length > 100000) throw new Error("备份中的计时记录无效。");
    const sessions = rawSessions.map(s => {
      if (!s || !ids.has(s.readerId) || !date(s.date) || !Number.isFinite(s.elapsedMs) || s.elapsedMs < 1000)
        throw new Error("备份中的计时记录无效。");
      return {id:text(s.id,100)||uid(),readerId:s.readerId,title:text(s.title),date:s.date,elapsedMs:s.elapsedMs};
    });
    let timer = null;
    if (input.timer) {
      const t = input.timer;
      if (!ids.has(t.readerId) || !date(t.date) || !Number.isFinite(t.elapsedMs) || t.elapsedMs < 0)
        throw new Error("备份中的计时器无效。");
      if (t.startedAt != null && (!Number.isFinite(t.startedAt) || t.startedAt < 0))
        throw new Error("备份中的计时器无效。");
      timer = {readerId:t.readerId,title:text(t.title),date:t.date,elapsedMs:elapsed(t),startedAt:null};
    }
    const next = {version:2,members,entries,sessions,timer};
    localStorage.setItem(key, JSON.stringify(next));
    state = next;
  }
  function saveMember(name, goal, id) {
    if (!name.trim() || !Number.isInteger(goal) || goal < 1 || goal > 9999) throw new Error("请检查账户信息。");
    update(s => {
      const existing = s.members.find(m => m.id === id);
      if (existing) Object.assign(existing, { name: name.trim(), goal });
      else s.members.push({ id: uid(), name: name.trim(), goal });
    });
  }
  function setCover(work, coverId, isbn) {
    update(s => {
      for (const e of s.entries) if (workKey(e) === work) {
        if (Number.isInteger(coverId) && coverId > 0) e.coverId=coverId;
        if (isbn) e.isbn=isbn;
      }
    });
  }
  function entriesFor(id) {
    return state.entries.filter(e => id === "all" || e.readerIds.includes(id));
  }
  // 每位读者对同一书名和作者只记一次额度。重读仍保留阅读记录。
  function credits(id) {
    const seen = new Set(), result = [];
    const ordered = [...state.entries].sort((a,b) => a.date.localeCompare(b.date));
    for (const e of ordered) for (const reader of e.readerIds) {
      if (id !== "all" && reader !== id) continue;
      const k = reader + "|" + workKey(e);
      if (!seen.has(k)) {
        seen.add(k);
        result.push({ entryId: e.id, date: e.date, currency: e.currency, price: e.price, reader });
      }
    }
    return result;
  }
  function totals(id, prefix = "") {
    const cents = {};
    for (const c of credits(id)) if (c.date.startsWith(prefix))
      cents[c.currency] = (cents[c.currency] || 0) + Math.round(c.price * 100);
    return Object.fromEntries(Object.entries(cents).map(([k,v]) => [k,v/100]));
  }
  return { init, day, uid, categories, currencies, workKey, addEntry, deleteEntry, saveMember, setCover, entriesFor,
    setTimer, saveSession, elapsed, restore,
    credits, totals, get state() { return state; }, exportData: () => {
      const result=clone(state);
      if (result.timer) { result.timer.elapsedMs=elapsed(result.timer); result.timer.startedAt=null; }
      return result;
    } };
})();
