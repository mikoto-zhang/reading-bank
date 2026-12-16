(() => {
  const $ = id => document.getElementById(id);
  const make = (tag, cls, text) => {
    const el=document.createElement(tag);
    if (cls) el.className=cls;
    if (text !== undefined) el.textContent=String(text);
    return el;
  };
  const money = (n,c) => ({JPY:"JP¥",CNY:"CN¥",USD:"US$"}[c] || c+" ") +
    Number(n || 0).toLocaleString("en-US",{maximumFractionDigits:2});
  let account, editingMember=null, coverId=null, isbn="", coverTarget=null, toastTimer, lookupVersion=0;
  let chartCurrency="JPY", categoryCurrency="JPY", editingEntry=null, reflectionDraft={};
  let calendarDate=new Date(), selectedDay="", weekOffset=0;
  function toast(message) {
    $("toast").textContent=message;
    $("toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>$("toast").classList.remove("visible"),3000);
  }
  function safe(action) {
    try { action(); } catch (error) {
      const message=error.message || "保存失败，请检查浏览器存储空间。";
      if ($("bookDialog").open) $("bookStatus").textContent=message;
      else toast(message);
    }
  }
  const members = () => Bank.state.members;
  const person = id => members().find(m=>m.id===id);
  const readerNames = e => e.readerIds.map(id=>person(id)?.name || "").filter(Boolean).join("、");
  const entries = () => [...Bank.entriesFor(account)].sort((a,b)=>b.date.localeCompare(a.date));
  const readings = list => list.reduce((n,e)=>n+(account==="all" ? e.readerIds.length : 1),0);
  const formatDate = date => date.replace(/-/g,".");
  const totalsText = totals => Object.entries(totals).map(([c,n])=>money(n,c)).join(" · ") || "—";
  function metric(label,value) {
    const box=make("div","metric");
    box.append(make("span","",label),make("strong","",value));
    return box;
  }
  function fillAccount() {
    const select=$("accountSelect");
    select.replaceChildren();
    for (const m of members()) select.add(new Option(m.name,m.id));
    if (members().length>1) select.add(new Option("家庭合计","all"));
    select.value=account;
  }
  function showPage(page) {
    if (page !== "ledger" && location.hash === "#page-ledger") location.hash="";
    document.querySelectorAll(".page").forEach(el=>el.classList.toggle("active",el.id==="page-"+page));
    document.querySelectorAll(".nav-link").forEach(el=>{
      const active=el.dataset.page===(page==="ledger"?"home":page);
      el.classList.toggle("active",active);
      if (active) el.setAttribute("aria-current","page"); else el.removeAttribute("aria-current");
    });
    window.scrollTo(0,0);
  }
  function renderHome() {
    const list=entries(), month=Bank.day().slice(0,7), balances=Bank.totals(account);
    $("today").textContent=formatDate(Bank.day());
    const box=$("balances"); box.replaceChildren();
    for (const [c,n] of Object.entries(balances)) {
      const item=make("div","balance-item");
      item.append(make("strong","",money(n,c)),make("span","",Bank.currencies[c]+"知识储蓄"));
      box.append(item);
    }
    if (!box.childElementCount) box.append(make("div","balance-item","尚无储蓄记录"));
    const monthly=list.filter(e=>e.date.startsWith(month));
    $("monthMetrics").replaceChildren(metric("本月阅读次数",readings(monthly)),
      metric("累计阅读次数",readings(list)),metric("本月阅读书目",new Set(monthly.map(Bank.workKey)).size));
    $("monthSavings").textContent=totalsText(Bank.totals(account,month));
    const year=Bank.day().slice(0,4), yearCount=readings(list.filter(e=>e.date.startsWith(year)));
    const goal=account==="all" ? members().reduce((n,m)=>n+m.goal,0) : person(account).goal;
    $("goalText").textContent=yearCount+" / "+goal+" 次";
    $("goalProgress").value=Math.min(100,yearCount/goal*100);
    renderLedger(list);
  }
  function cancelRecord(e, afterDelete) {
    const readers=readerNames(e);
    if (!window.confirm("确认取消《"+e.title+"》在 "+formatDate(e.date)+" 的这条阅读记录？\n读者："+readers+"。记录及感想将删除，余额和统计会重新计算。")) return;
    safe(()=>{
      Bank.deleteEntry(e.id);
      if (afterDelete) afterDelete();
      render();
      toast("已取消这条阅读记录。");
    });
  }
  function cancelButton(e, afterDelete) {
    const button=make("button","text-button delete-button","取消记录");
    button.type="button";
    button.addEventListener("click",()=>cancelRecord(e,afterDelete));
    return button;
  }
  function showBookRecords(book) {
    const dialog=make("dialog","record-dialog"), heading=make("div","dialog-heading");
    const close=make("button","close","关闭"); close.type="button";
    close.addEventListener("click",()=>dialog.close());
    heading.append(make("h2","","《"+book.title+"》的阅读记录"),close);
    dialog.append(heading,make("p","muted","请选择需要取消的那一次阅读。"));
    for (const e of entries().filter(item=>Bank.workKey(item)===Bank.workKey(book))) {
      const row=make("div","entry ledger-row"), info=make("div");
      info.append(make("strong","",formatDate(e.date)),make("small","",readerNames(e)+" · "+money(e.price,e.currency)));
      row.append(info,cancelButton(e,()=>dialog.close()));
      dialog.append(row);
    }
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    document.body.append(dialog); dialog.showModal();
  }
  function showLedgerEntry(e) {
    const dialog=make("dialog","record-dialog"), heading=make("div","dialog-heading");
    const close=make("button","close","关闭"); close.type="button";
    close.addEventListener("click",()=>dialog.close());
    heading.append(make("h2","","阅读流水详情"),close);
    const detail=make("div","ledger-detail");
    detail.append(make("strong","",e.title),make("p","",formatDate(e.date)+" · "+(e.author || "作者未填写")),
      make("p","",money(e.price,e.currency)+" · "+readerNames(e)));
    const actions=make("div","ledger-actions");
    const edit=make("button","outline-button","编辑记录"); edit.type="button";
    edit.addEventListener("click",()=>{dialog.close(); openBook(e,true);});
    actions.append(edit,cancelButton(e,()=>dialog.close()));
    dialog.append(heading,detail,actions);
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    document.body.append(dialog); dialog.showModal();
  }
  function renderLedger(list) {
    const ledger=$("ledgerEntries"), credits=Bank.credits(account), byEntry=new Map(), running=new Map(), sums={};
    for (const c of credits) byEntry.set(c.entryId,(byEntry.get(c.entryId)||0)+Math.round(c.price*100));
    ledger.replaceChildren();
    const ordered=[...list].sort((a,b)=>a.date.localeCompare(b.date));
    for (const e of ordered) {
      const credit=byEntry.get(e.id)||0;
      sums[e.currency]=(sums[e.currency]||0)+credit;
      running.set(e.id,sums[e.currency]/100);
      const row=make("tr"), title=make("td"), link=make("button","ledger-book",""+e.title);
      link.type="button"; link.addEventListener("click",()=>showLedgerEntry(e)); title.append(link);
      const date=make("td","ledger-date",e.date.slice(5).replace("-","/"));
      date.title=e.date; date.setAttribute("aria-label",e.date);
      row.append(date,title,make("td","ledger-author",e.author||"—"),
        make("td","ledger-price",money(e.price,e.currency)),
        make("td","ledger-cumulative",money(running.get(e.id),e.currency)));
      ledger.append(row);
    }
    if (!list.length) {
      const row=make("tr"), cell=make("td","empty","还没有阅读记录，存入第一本书吧。");
      cell.colSpan=5; row.append(cell); ledger.append(row);
    }
    $("ledgerBalances").replaceChildren(...Object.entries(Bank.totals(account)).map(([currency,amount])=>{
      const balance=make("strong","ledger-balance",money(amount,currency));
      balance.setAttribute("aria-label",(Bank.currencies[currency]||currency)+"累计阅读财富 "+money(amount,currency));
      return balance;
    }));
    $("ledgerCount").textContent=String(readings(list));
  }
  function coverFor(e) {
    const placeholder=make("div","cover cover-placeholder",e.title);
    const id=Number(e.coverId);
    const isbn13=BookScanner.valid(e.isbn || "") ? e.isbn : "";
    if (!id && !isbn13) return placeholder;
    const img=make("img","cover");
    img.alt=e.title+" 封面"; img.loading="lazy";
    img.src=id ? "https://covers.openlibrary.org/b/id/"+id+"-M.jpg?default=false" :
      "https://covers.openlibrary.org/b/isbn/"+isbn13+"-M.jpg?default=false";
    img.addEventListener("error",()=>img.replaceWith(placeholder),{once:true});
    return img;
  }
  function renderShelf() {
    const q=$("shelfSearch").value.trim().toLowerCase(), seen=new Set(), grid=$("shelfGrid");
    grid.replaceChildren();
    for (const e of entries()) {
      const k=Bank.workKey(e);
      if (seen.has(k)) continue;
      seen.add(k);
      if (q && ![e.title,e.author,e.category].join(" ").toLowerCase().includes(q)) continue;
      const card=make("article","book-card");
      const repeat=make("button","outline-button","再次阅读");
      repeat.type="button"; repeat.addEventListener("click",()=>openBook(e));
      const findCover=make("button","text-button","查找封面");
      findCover.type="button"; findCover.addEventListener("click",()=>openCover(e));
      const records=make("button","text-button","查看 / 取消记录");
      records.type="button"; records.addEventListener("click",()=>showBookRecords(e));
      card.append(coverFor(e),make("h3","",e.title),make("small","",e.author+" · "+(e.category||"其他")),
        make("span","amount",money(e.price,e.currency)),repeat,findCover,records);
      grid.append(card);
    }
    if (!grid.childElementCount) grid.append(make("p","empty","没有找到书籍。"));
  }
  function renderChart() {
    const chart=$("growthChart"), select=$("chartCurrency");
    const codes=[...new Set(Bank.credits(account).map(c=>c.currency))];
    if (!codes.length) codes.push("JPY");
    if (!codes.includes(chartCurrency)) chartCurrency=codes[0];
    select.replaceChildren(...codes.map(c=>new Option(Bank.currencies[c] || c,c)));
    select.value=chartCurrency;
    const now=new Date(), points=[];
    for (let i=11;i>=0;i--) {
      const d=new Date(now.getFullYear(),now.getMonth()-i,1);
      const prefix=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
      const end=prefix+"-31";
      const value=Bank.credits(account).filter(c=>c.currency===chartCurrency && c.date<=end)
        .reduce((n,c)=>n+Math.round(c.price*100),0)/100;
      points.push({label:prefix.slice(2),value});
    }
    const max=Math.max(1,...points.map(p=>p.value));
    chart.replaceChildren();
    for (const p of points) {
      const col=make("div","chart-column"), track=make("div","bar-track"), bar=make("div","bar");
      bar.style.height=(p.value/max*100)+"%";
      col.title=p.label+" "+money(p.value,chartCurrency);
      col.setAttribute("aria-label",col.title);
      track.append(bar); col.append(track,make("span","",p.label)); chart.append(col);
    }
  }
  const milestones=[1,5,10,25,50,100];
  function renderStats() {
    const list=entries(), count=readings(list);
    $("allMetrics").replaceChildren(metric("累计阅读次数",count),
      metric("不同书目",new Set(list.map(Bank.workKey)).size),
      metric("阅读天数",new Set(list.map(e=>e.date)).size));
    renderChart();
    $("badges").replaceChildren(...milestones.map(n=>make("span","badge"+(count<n?" locked":""),(count>=n?"✓ ":"○ ")+n+" 次阅读")));
  }
  function renderFamily() {
    const list=$("members"); list.replaceChildren();
    for (const m of members()) {
      const count=Bank.entriesFor(m.id).filter(e=>e.date.startsWith(Bank.day().slice(0,4))).length;
      const card=make("div","member"), info=make("div");
      info.append(make("strong","",m.name),make("small","","今年 "+count+" / "+m.goal+" 次 · "+totalsText(Bank.totals(m.id))));
      const edit=make("button","outline-button","编辑"); edit.type="button";
      edit.addEventListener("click",()=>openMember(m));
      card.append(info,edit); list.append(card);
    }
  }
  const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const addDays = (d,n) => new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
  const monthKey = d => dateKey(d).slice(0,7);
  const sessions = () => Bank.state.sessions.filter(s=>account==="all" || s.readerId===account);
  const minutes = list => Math.round(list.reduce((n,s)=>n+s.elapsedMs,0)/60000*10)/10;
  function categoryRows(prefix, currency) {
    const lookup=new Map(Bank.state.entries.map(e=>[e.id,e])), values=new Map();
    for (const c of Bank.credits(account)) {
      if (!c.date.startsWith(prefix) || (currency && c.currency!==currency)) continue;
      const category=lookup.get(c.entryId)?.category || "其他";
      if (!values.has(category)) values.set(category,{});
      const totals=values.get(category);
      totals[c.currency]=(totals[c.currency]||0)+Math.round(c.price*100);
    }
    return [...values].map(([category,values])=>({category,totals:Object.fromEntries(
      Object.entries(values).map(([c,n])=>[c,n/100]))}));
  }
  function renderCategories() {
    const codes=[...new Set(Bank.credits(account).map(c=>c.currency))];
    if (!codes.length) codes.push("JPY");
    if (!codes.includes(categoryCurrency)) categoryCurrency=codes[0];
    $("categoryCurrency").replaceChildren(...codes.map(c=>new Option(Bank.currencies[c],c)));
    $("categoryCurrency").value=categoryCurrency;
    const rows=categoryRows("",categoryCurrency), max=Math.max(1,...rows.map(r=>r.totals[categoryCurrency]||0));
    const box=$("categoryReport"); box.replaceChildren();
    for (const r of rows) {
      const row=make("div","category-row"), line=make("div","summary-line"), track=make("div","category-track");
      const bar=make("div","category-bar");
      bar.style.width=((r.totals[categoryCurrency]||0)/max*100)+"%";
      line.append(make("span","",r.category),make("strong","",totalsText(r.totals)));
      track.append(bar); row.append(line,track); box.append(row);
    }
    if (!rows.length) box.append(make("p","empty","暂无分类入账。"));
  }
  function reportPrefix() {
    return $("reportType").value==="year" ? $("reportYear").value : $("reportMonth").value;
  }
  function renderReport() {
    const prefix=reportPrefix(), box=$("growthReport"); box.replaceChildren();
    if (!/^\d{4}(-\d{2})?$/.test(prefix)) { box.append(make("p","empty","请选择报告期间。")); return; }
    const list=entries().filter(e=>e.date.startsWith(prefix)), timed=sessions().filter(s=>s.date.startsWith(prefix));
    box.append(make("h3","",prefix+($("reportType").value==="year"?" 年度知识报告":" 月度结算单")),
      make("p","muted","账户 · "+(account==="all"?"家庭合计":person(account).name)),
      make("p","", "阅读 "+readings(list)+" 次 · "+new Set(list.map(Bank.workKey)).size+" 个书目 · "+
        minutes(timed)+" 分钟"),
      make("p","amount","新增知识储蓄 "+totalsText(Bank.totals(account,prefix))));
    const categories=categoryRows(prefix);
    if (categories.length) {
      box.append(make("h4","","分类入账"));
      for (const r of categories) box.append(make("p","",r.category+" · "+totalsText(r.totals)));
    }
    box.append(make("h4","","阅读记录"));
    for (const e of list) box.append(make("p","report-entry",formatDate(e.date)+" · "+e.title+" · "+readerNames(e)));
    if (!list.length) box.append(make("p","muted","此期间暂无读完记录。"));
  }
  function downloadReport() {
    const prefix=reportPrefix();
    if (!/^\d{4}(-\d{2})?$/.test(prefix)) { toast("请选择报告期间。"); return; }
    const doc=document.implementation.createHTMLDocument("知识银行成长报告");
    const meta=doc.createElement("meta"); meta.charset="utf-8"; doc.head.prepend(meta);
    const style=doc.createElement("style");
    style.textContent="body{font:16px/1.65 system-ui,sans-serif;max-width:720px;margin:36px auto;padding:0 16px;color:#26332e}h1,h3,h4,.amount{color:#28584b}.report-entry{border-bottom:1px solid #ddd;padding:5px 0}";
    doc.head.append(style);
    const title=doc.createElement("h1"); title.textContent="思齐的知识银行";
    doc.body.append(title,doc.importNode($("growthReport"),true));
    downloadFile(new Blob(["<!doctype html>"+doc.documentElement.outerHTML],{type:"text/html;charset=utf-8"}),
      "reading-report-"+prefix+".html");
  }
  function downloadFile(blob,name) {
    const url=URL.createObjectURL(blob), a=make("a");
    a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function renderCalendar() {
    const first=new Date(calendarDate.getFullYear(),calendarDate.getMonth(),1);
    const days=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
    const prefix=monthKey(first), grid=$("readingCalendar"), list=entries(), timed=sessions();
    $("calendarMonth").textContent=prefix;
    grid.replaceChildren();
    for (const name of ["日","一","二","三","四","五","六"]) grid.append(make("span","calendar-label",name));
    for (let i=0;i<first.getDay();i++) grid.append(make("span","calendar-blank"));
    for (let day=1;day<=days;day++) {
      const key=prefix+"-"+String(day).padStart(2,"0");
      const count=list.filter(e=>e.date===key).length+timed.filter(s=>s.date===key).length;
      const button=make("button","calendar-day"+(count?" has-reading":"")+(key===selectedDay?" selected":""));
      button.type="button"; button.append(make("span","",day));
      if (count) button.append(make("small","",count+" 条"));
      button.setAttribute("aria-label",key+"，"+count+" 条记录");
      button.addEventListener("click",()=>{selectedDay=key; renderCalendar();});
      grid.append(button);
    }
    const details=$("dayDetails"); details.replaceChildren();
    if (!selectedDay || !selectedDay.startsWith(prefix)) return;
    details.append(make("strong","",selectedDay));
    for (const e of list.filter(e=>e.date===selectedDay))
      details.append(make("p","entry",e.title+" · "+readerNames(e)));
    for (const s of timed.filter(s=>s.date===selectedDay))
      details.append(make("p","entry",s.title+" · "+(person(s.readerId)?.name||"")+" · "+minutes([s])+" 分钟"));
    if (details.childElementCount===1) details.append(make("p","muted","当天暂无记录。"));
  }
  function renderStickers() {
    const icons=["🌱","📖","⭐","🍀","🌙","🌻","🪶","🏅"], box=$("stickerAlbum");
    box.replaceChildren();
    const items=entries().map(e=>({id:e.id,title:e.title,date:e.date,detail:readerNames(e)}))
      .concat(sessions().map(s=>({id:s.id,title:s.title,date:s.date,
        detail:(person(s.readerId)?.name||"")+" · "+minutes([s])+" 分钟"})));
    for (const e of items) {
      const index=[...String(e.id)].reduce((n,c)=>n+c.charCodeAt(0),0)%icons.length;
      const card=make("div","sticker");
      card.append(make("span","sticker-icon",icons[index]),make("strong","",e.title),
        make("small","",formatDate(e.date)+" · "+e.detail));
      box.append(card);
    }
    if (!box.childElementCount) box.append(make("p","empty","完成阅读后即可点亮贴纸。"));
  }
  function renderWeekly() {
    const now=new Date(), start=addDays(now,-now.getDay()+1+(now.getDay()===0?-7:0)+weekOffset*7);
    const end=addDays(start,6), a=dateKey(start), b=dateKey(end), within=d=>d>=a && d<=b;
    const list=entries().filter(e=>within(e.date)), timed=sessions().filter(s=>within(s.date));
    $("weekRange").textContent=a+" 至 "+b+" · "+(account==="all"?"家庭合计":person(account).name);
    const box=$("weeklyReport"); box.replaceChildren();
    box.append(make("p","entry","阅读 "+readings(list)+" 次 · 计时 "+minutes(timed)+" 分钟"),
      make("p","entry","新增知识储蓄 "+totalsText(Object.fromEntries(Object.entries(Bank.totals(account))
        .map(([c])=>[c,Bank.credits(account).filter(x=>x.currency===c && within(x.date))
          .reduce((n,x)=>n+Math.round(x.price*100),0)/100]).filter(([,n])=>n>0)))));
    const categories=new Map();
    for (const e of list) categories.set(e.category||"其他",(categories.get(e.category||"其他")||0)+
      (account==="all"?e.readerIds.length:1));
    if (categories.size) box.append(make("p","entry","阅读主题 · "+[...categories].map(([c,n])=>c+" "+n+" 次").join(" · ")));
    if (account==="all") for (const m of members()) {
      const count=list.filter(e=>e.readerIds.includes(m.id)).length;
      const duration=minutes(timed.filter(s=>s.readerId===m.id));
      box.append(make("p","entry",m.name+" · "+count+" 次 · "+duration+" 分钟"));
    }
    for (const e of list) {
      const row=make("div","entry reflection-entry");
      row.append(make("strong","",e.title+" · "+readerNames(e)));
      for (const id of e.readerIds) {
        if (account!=="all" && account!==id) continue;
        const r=e.reflections?.[id];
        if (!r) continue;
        for (const [label,value] of [["感想",r.note],["喜欢的部分",r.favorite],["学到了什么",r.learned]])
          if (value) row.append(make("small","",person(id)?.name+" · "+label+"："+value));
      }
      box.append(row);
    }
  }
  function clockText(ms) {
    const seconds=Math.floor(ms/1000), h=Math.floor(seconds/3600), m=Math.floor(seconds/60)%60, s=seconds%60;
    return [h,m,s].map(n=>String(n).padStart(2,"0")).join(":");
  }
  function updateClock() {
    const timer=Bank.state.timer;
    $("timerDisplay").textContent=clockText(Bank.elapsed(timer));
  }
  function renderTimer() {
    const timer=Bank.state.timer, reader=$("timerReader"), old=reader.value;
    reader.replaceChildren(...members().map(m=>new Option(m.name,m.id)));
    reader.value=timer?.readerId || (members().some(m=>m.id===old)?old:(account==="all"?members()[0].id:account));
    if (timer) $("timerTitle").value=timer.title;
    reader.disabled=!!timer; $("timerTitle").disabled=!!timer;
    $("timerStart").disabled=!!timer?.startedAt;
    $("timerStart").textContent=timer?"继续计时":"开始计时";
    $("timerPause").disabled=!timer?.startedAt;
    $("timerSave").disabled=!timer;
    $("timerDiscard").disabled=!timer;
    updateClock();
    const history=$("timerHistory"); history.replaceChildren();
    const list=[...sessions()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
    for (const s of list) history.append(make("p","entry",s.title+" · "+formatDate(s.date)+" · "+
      (person(s.readerId)?.name||"")+" · "+minutes([s])+" 分钟"));
    if (!list.length) history.append(make("p","empty","暂无计时记录。"));
  }
  function startTimer() {
    const timer=Bank.state.timer;
    if (timer?.startedAt) return;
    if (timer) Bank.setTimer({...timer,startedAt:Date.now()});
    else {
      const title=$("timerTitle").value.trim();
      if (!title) { toast("请先填写书名或阅读内容。"); return; }
      Bank.setTimer({readerId:$("timerReader").value,title,date:Bank.day(),elapsedMs:0,startedAt:Date.now()});
    }
    renderTimer();
  }
  function pauseTimer() {
    const timer=Bank.state.timer;
    if (!timer?.startedAt) return;
    Bank.setTimer({...timer,elapsedMs:Bank.elapsed(timer),startedAt:null}); renderTimer();
  }
  function saveTimer() {
    const timer=Bank.state.timer;
    if (!timer) return;
    const elapsedMs=Bank.elapsed(timer);
    Bank.saveSession({readerId:timer.readerId,title:timer.title,date:timer.date,elapsedMs});
    $("timerTitle").value=""; render(); toast("阅读时长已保存。");
  }
  function renderGrowth() {
    renderCategories(); renderReport(); renderCalendar(); renderStickers(); renderWeekly(); renderTimer();
  }
  function render() { fillAccount(); renderHome(); renderShelf(); renderStats(); renderFamily(); renderGrowth(); }
  function stopCamera() {
    BookScanner.stop($("cameraVideo")); $("cameraBox").hidden=true;
  }
  function renderReflections() {
    const box=$("reflectionFields"); box.replaceChildren();
    const ids=[...$("readerChoices").querySelectorAll("input:checked")].map(i=>i.value);
    for (const id of ids) {
      if (!reflectionDraft[id]) reflectionDraft[id]={note:"",favorite:"",learned:""};
      const group=make("fieldset","reflection-group");
      group.append(make("legend","",person(id)?.name || "读者"));
      for (const [key,label,limit] of [["note","我的阅读感想",4000],["favorite","最喜欢哪一部分？为什么？",1000],
        ["learned","学到了什么，或还有什么问题？",1000]]) {
        const wrap=make("label","",label), input=make("textarea");
        input.maxLength=limit; input.rows=2; input.value=reflectionDraft[id][key] || "";
        input.addEventListener("input",()=>{reflectionDraft[id][key]=input.value;});
        wrap.append(input); group.append(wrap);
      }
      box.append(group);
    }
  }
  function openBook(previous, editing=false) {
    stopCamera(); $("bookForm").reset(); lookupVersion++;
    editingEntry=editing ? previous : null;
    reflectionDraft=Object.create(null);
    if (editing && previous?.reflections)
      for (const [id,r] of Object.entries(previous.reflections)) reflectionDraft[id]={...r};
    coverTarget=null; $("bookDialog").classList.remove("cover-mode");
    $("bookDialogTitle").textContent=editing?"编辑阅读记录":previous?"记录再次阅读":"存入一本书";
    $("bookForm").querySelector(".submit-button").textContent=editing?"保存修改":"确认记账";
    $("bookStatus").textContent="";
    $("bookForm").querySelector(".reflection-section").open=false;
    $("lookupResults").replaceChildren(); $("lookupStatus").textContent="可查询书名或 ISBN，也可直接填写。";
    $("bookDate").value=editing?previous.date:Bank.day();
    $("bookCategory").replaceChildren(...Bank.categories.map(c=>new Option(c,c)));
    coverId=previous?.coverId || null; isbn=previous?.isbn || "";
    if (previous) {
      $("bookTitle").value=previous.title; $("bookAuthor").value=previous.author;
      $("bookPrice").value=previous.price; $("bookCurrency").value=previous.currency;
      $("bookCategory").value=Bank.categories.includes(previous.category)?previous.category:"其他";
    }
    const choices=$("readerChoices"); choices.replaceChildren();
    const selected=account==="all"?members()[0].id:account;
    for (const m of members()) {
      const label=make("label","reader-choice"), check=make("input");
      check.type="checkbox"; check.value=m.id; check.checked=editing?previous.readerIds.includes(m.id):m.id===selected;
      label.append(check,document.createTextNode(m.name)); choices.append(label);
    }
    renderReflections();
    $("bookDialog").showModal();
  }
  function openCover(book) {
    openBook(book);
    coverTarget=Bank.workKey(book);
    $("bookDialog").classList.add("cover-mode");
    $("bookDialogTitle").textContent="查找书籍封面";
    $("lookupQuery").value=book.isbn || book.title;
    lookup();
  }
  function openMember(m) {
    editingMember=m?.id || null;
    $("memberTitle").textContent=m?"编辑家庭账户":"添加家庭成员";
    $("memberName").value=m?.name || "";
    $("memberGoal").value=m?.goal || 50;
    $("memberDialog").showModal();
  }
  async function lookup() {
    const q=$("lookupQuery").value.trim();
    if (!q) { $("lookupStatus").textContent="请输入书名或 ISBN。"; return; }
    const version=++lookupVersion, query=q.replace(/[\s-]/g,"");
    const params=new URLSearchParams({limit:"6",fields:"title,author_name,isbn,cover_i"});
    if (/^\d{10}(\d|X)$/i.test(query) || /^\d{13}$/.test(query)) params.set("isbn",query);
    else params.set("title",q);
    $("lookupStatus").textContent="正在查询 Open Library…"; $("lookupResults").replaceChildren();
    try {
      const response=await fetch("https://openlibrary.org/search.json?"+params,{signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw new Error();
      const data=await response.json();
      if (version!==lookupVersion) return;
      const results=(data.docs || []).filter(d=>d.title && (!coverTarget || Number(d.cover_i)>0)).slice(0,6);
      $("lookupStatus").textContent=results.length?"选择一本书后请核对作者和定价。":"未找到结果，可手动填写。";
      for (const d of results) {
        const b=make("button","outline-button",d.title+" · "+(d.author_name || []).join("、"));
        b.type="button";
        b.addEventListener("click",()=>{
          if (coverTarget) {
            safe(()=>{
              Bank.setCover(coverTarget,Number(d.cover_i),(d.isbn || []).find(BookScanner.valid)||"");
              $("bookDialog").close(); render(); toast("封面已更新。");
            });
            return;
          }
          $("bookTitle").value=d.title; $("bookAuthor").value=(d.author_name || []).join("、");
          coverId=Number(d.cover_i)||null;
          isbn=BookScanner.valid(query)?query:((d.isbn || []).find(BookScanner.valid)||"");
          $("lookupResults").replaceChildren(); $("lookupStatus").textContent="已填入书籍信息，请确认定价。";
        });
        $("lookupResults").append(b);
      }
    } catch (_) {
      if (version===lookupVersion) $("lookupStatus").textContent="查询失败，请检查网络或手动填写。";
    }
  }
  try { Bank.init(); } catch (error) {
    document.querySelector("main").replaceChildren(make("p","empty","无法读取本机账本。请保留浏览器数据并检查存储。"));
    return;
  }
  account=members()[0].id;
  $("accountSelect").addEventListener("change",e=>{
    account=e.target.value;
    if (!Bank.state.timer) { $("timerReader").replaceChildren(); $("timerReader").value=""; }
    render();
    if (!Bank.state.timer && account!=="all") $("timerReader").value=account;
  });
  document.querySelectorAll(".nav-link").forEach(b=>b.addEventListener("click",()=>showPage(b.dataset.page)));
  function syncLedgerLocation() {
    if (location.hash === "#page-ledger") showPage("ledger");
    else if ($("page-ledger").classList.contains("active")) showPage("home");
  }
  window.addEventListener("hashchange",syncLedgerLocation);
  $("ledgerBack").addEventListener("click",()=>showPage("home"));
  $("ledgerScan").addEventListener("click",()=>{openBook(); $("scanButton").click();});
  $("addHome").addEventListener("click",()=>openBook());
  $("addShelf").addEventListener("click",()=>openBook());
  $("addMember").addEventListener("click",()=>openMember());
  $("shelfSearch").addEventListener("input",renderShelf);
  $("chartCurrency").addEventListener("change",e=>{chartCurrency=e.target.value; renderChart();});
  $("categoryCurrency").addEventListener("change",e=>{categoryCurrency=e.target.value; renderCategories();});
  $("reportMonth").value=monthKey(new Date());
  $("reportYear").value=String(new Date().getFullYear());
  $("reportType").addEventListener("change",()=>{
    const yearly=$("reportType").value==="year";
    $("reportMonth").hidden=yearly; $("reportYear").hidden=!yearly; renderReport();
  });
  $("reportMonth").addEventListener("input",renderReport);
  $("reportYear").addEventListener("input",renderReport);
  $("downloadReport").addEventListener("click",downloadReport);
  function shiftMonth(n) {
    calendarDate=new Date(calendarDate.getFullYear(),calendarDate.getMonth()+n,1);
    selectedDay=""; renderCalendar();
  }
  $("prevMonth").addEventListener("click",()=>shiftMonth(-1));
  $("nextMonth").addEventListener("click",()=>shiftMonth(1));
  $("prevWeek").addEventListener("click",()=>{weekOffset--; renderWeekly();});
  $("nextWeek").addEventListener("click",()=>{weekOffset++; renderWeekly();});
  $("timerStart").addEventListener("click",()=>safe(startTimer));
  $("timerPause").addEventListener("click",()=>safe(pauseTimer));
  $("timerSave").addEventListener("click",()=>safe(saveTimer));
  $("timerDiscard").addEventListener("click",()=>safe(()=>{
    if (Bank.state.timer && confirm("放弃本次尚未保存的计时？")) {
      Bank.setTimer(null); $("timerTitle").value=""; renderTimer();
    }
  }));
  setInterval(updateClock,500);
  document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
  $("bookDialog").addEventListener("close",()=>{stopCamera(); lookupVersion++; coverTarget=null; $("bookDialog").classList.remove("cover-mode");});
  $("lookupButton").addEventListener("click",lookup);
  $("lookupQuery").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault(); lookup();}});
  $("scanButton").addEventListener("click",async ()=>{
    $("cameraBox").hidden=false;
    $("lookupStatus").textContent="请将条码水平放在镜头前。";
    try {
      await BookScanner.start($("cameraVideo"),code=>{
        $("cameraBox").hidden=true; $("lookupQuery").value=code; isbn=code; lookup();
      });
    } catch (e) { stopCamera(); $("lookupStatus").textContent=e.message || "无法使用摄像头，请手动输入 ISBN。"; }
  });
  $("stopCamera").addEventListener("click",stopCamera);
  $("bookForm").addEventListener("submit",e=>{
    e.preventDefault(); safe(()=>{
      const readerIds=[...$("readerChoices").querySelectorAll("input:checked")].map(i=>i.value);
      if (!readerIds.length) { $("bookStatus").textContent="请至少选择一位读者。"; return; }
      const reflections=Object.fromEntries(readerIds.map(id=>[id,reflectionDraft[id] || {}]));
      Bank.addEntry({title:$("bookTitle").value.trim(),author:$("bookAuthor").value.trim(),
        date:$("bookDate").value,category:$("bookCategory").value,price:Number($("bookPrice").value),
        currency:$("bookCurrency").value,readerIds,coverId,isbn,reflections,source:editingEntry?.source||"manual"},
        editingEntry?.id || null);
      $("bookDialog").close(); render(); showPage("home"); toast(editingEntry?"记录已更新。":"已存入阅读记录。");
    });
  });
  $("readerChoices").addEventListener("change",renderReflections);
  $("memberForm").addEventListener("submit",e=>{
    e.preventDefault(); safe(()=>{
      Bank.saveMember($("memberName").value,Number($("memberGoal").value),editingMember);
      $("memberDialog").close(); render(); toast("账户已保存。");
    });
  });
  $("exportData").addEventListener("click",()=>{
    const blob=new Blob([JSON.stringify(Bank.exportData(),null,2)],{type:"application/json"});
    downloadFile(blob,"reading-bank-"+Bank.day()+".json");
  });
  $("importData").addEventListener("click",()=>$("backupFile").click());
  $("backupFile").addEventListener("change",async e=>{
    const file=e.target.files[0]; if (!file) return;
    try {
      if (file.size>10*1024*1024) throw new Error("备份文件超过 10 MB。");
      const data=JSON.parse(await file.text());
      if (!data || data.version!==2 || !Array.isArray(data.entries) || !Array.isArray(data.members))
        throw new Error("请选择有效的知识银行 JSON 备份。");
      if (confirm("备份包含 "+data.members.length+" 个账户、"+data.entries.length+
        " 条阅读记录。恢复会替换当前账本，请先下载当前备份。确认恢复？")) {
        Bank.restore(data);
        account=members()[0].id; $("timerTitle").value="";
        render(); toast("备份已恢复。");
      }
    } catch (error) { toast(error.message || "备份恢复失败。"); }
    finally { e.target.value=""; }
  });
  render();
  syncLedgerLocation();
  const welcomeScreen=$("welcomeScreen");
  let welcomeClosed=false;
  const closeWelcome=()=>{
    if(welcomeClosed)return;
    welcomeClosed=true;
    welcomeScreen.classList.add("welcome-hidden");
    $("skipWelcome").disabled=true;
    setTimeout(()=>welcomeScreen.remove(),260);
  };
  $("skipWelcome").addEventListener("click",closeWelcome);
  setTimeout(closeWelcome,1500);
  if ("serviceWorker" in navigator && (location.protocol==="https:" || location.hostname==="localhost" || location.hostname==="127.0.0.1"))
    navigator.serviceWorker.register("./service-worker.js",{updateViaCache:"none"}).catch(e=>console.warn("离线服务注册失败",e));
})();
