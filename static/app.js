let income = 0, transactions = [], goals = [], chatHistory = [];
let pieInst = null, barInst = null;

const ICONS  = { housing:"🏠", food:"🍽️", transport:"🚗", entertainment:"🎬", health:"💊", savings:"💰", other:"📦" };
const COLORS = { housing:"#ff6b6b", food:"#f0a500", transport:"#58a6ff", entertainment:"#bc8cff", health:"#ff7eb3", savings:"#00ff88", other:"#8b949e" };
const TABS   = ["dashboard","expenses","goals","ai"];

async function init() {
  document.getElementById("tx-date").value = new Date().toISOString().slice(0,10);
  const [iR, tR, gR] = await Promise.all([fetch("/api/income"), fetch("/api/transactions"), fetch("/api/goals")]);
  income = (await iR.json()).income;
  transactions = await tR.json();
  goals = await gR.json();
  if (income) {
    document.getElementById("income-input").value = income;
    document.getElementById("income-display").textContent = "Current: $" + income.toLocaleString() + " / month";
  }
  renderAll();
}

function showTab(id) {
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".mobile-nav button").forEach(b => b.classList.remove("active"));
  document.getElementById("tab-" + id).classList.add("active");
  document.querySelectorAll(".nav-item")[TABS.indexOf(id)].classList.add("active");
  const mobBtn = document.getElementById("mob-" + id);
  if (mobBtn) mobBtn.classList.add("active");
  if (id === "dashboard") renderDashboard();
}

async function saveIncome() {
  const v = parseFloat(document.getElementById("income-input").value);
  if (isNaN(v) || v <= 0) { alert("Enter a valid income."); return; }
  income = v;
  await fetch("/api/income", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({amount:v}) });
  document.getElementById("income-display").textContent = "Saved! $" + v.toLocaleString() + " / month";
  renderAll();
}

async function addTransaction() {
  const amount = parseFloat(document.getElementById("tx-amount").value);
  if (isNaN(amount) || amount <= 0) { alert("Enter a valid amount."); return; }
  const tx = { type: document.getElementById("tx-type").value, category: document.getElementById("tx-cat").value, amount, note: document.getElementById("tx-note").value, date: document.getElementById("tx-date").value };
  await fetch("/api/transactions", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify(tx) });
  document.getElementById("tx-amount").value = "";
  document.getElementById("tx-note").value = "";
  const r = await fetch("/api/transactions");
  transactions = await r.json();
  renderAll();
}

async function deleteTransaction(id) {
  await fetch("/api/transactions/" + id, { method:"DELETE" });
  transactions = transactions.filter(t => t.id !== id);
  renderAll();
}

async function addGoal() {
  const name = document.getElementById("goal-name").value.trim();
  const target = parseFloat(document.getElementById("goal-target").value);
  const current = parseFloat(document.getElementById("goal-current").value || "0");
  const deadline = document.getElementById("goal-deadline").value;
  if (!name || isNaN(target) || !deadline) { alert("Fill in Name, Target and Deadline."); return; }
  await fetch("/api/goals", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({name,target,current,deadline}) });
  document.getElementById("add-goal-form").classList.add("hidden");
  document.getElementById("goal-name").value = "";
  document.getElementById("goal-target").value = "";
  document.getElementById("goal-current").value = "";
  document.getElementById("goal-deadline").value = "";
  const r = await fetch("/api/goals");
  goals = await r.json();
  renderGoals();
}

async function deleteGoal(id) {
  await fetch("/api/goals/" + id, { method:"DELETE" });
  goals = goals.filter(g => g.id !== id);
  renderGoals();
}

function getExp()    { return transactions.filter(t => t.type === "expense"); }
function totalExp()  { return getExp().reduce((s,t) => s + t.amount, 0); }
function balance()   { return income - totalExp(); }
function savRate()   { return income > 0 ? (balance()/income*100) : 0; }

function healthScore() {
  let s = 10;
  const housing = getExp().filter(t=>t.category==="housing").reduce((a,t)=>a+t.amount,0);
  const savings = getExp().filter(t=>t.category==="savings").reduce((a,t)=>a+t.amount,0);
  if (income > 0) {
    if (housing/income > 0.35) s -= 2; else if (housing/income > 0.30) s -= 1;
    if (savings/income < 0.10) s -= 3; else if (savings/income < 0.20) s -= 1;
  }
  if (balance() < 0) s -= 4; else if (balance() < income*0.05) s -= 2;
  return Math.max(1, Math.min(10, s));
}

function renderAll() { renderStatCards(); renderDashboard(); renderTransactions(); renderGoals(); }

function renderStatCards() {
  const bal = balance(), sr = savRate().toFixed(1), score = healthScore();
  const cards = [
    { icon:"💰", value:"$"+balance().toLocaleString(), label:"Balance",      color: bal>=0?"#00ff88":"#ff6b6b" },
    { icon:"📥", value:"$"+income.toLocaleString(),    label:"Income",       color:"#58a6ff" },
    { icon:"📤", value:"$"+totalExp().toLocaleString(),label:"Expenses",     color:"#ff6b6b" },
    { icon:"💾", value:sr+"%",                         label:"Savings Rate", color: parseFloat(sr)>=20?"#00ff88":"#f0a500" },
    { icon:"❤️", value:score+"/10",                    label:"Health Score", color: score>=7?"#00ff88":score>=5?"#f0a500":"#ff6b6b" },
  ];
  document.getElementById("stat-cards").innerHTML = cards.map(c => `
    <div class="stat-card">
      <div class="stat-icon">${c.icon}</div>
      <div class="stat-value" style="color:${c.color}">${c.value}</div>
      <div class="stat-label">${c.label}</div>
    </div>`).join("");
}

function renderDashboard() {
  renderStatCards();
  const byCat = {};
  getExp().forEach(t => { byCat[t.category] = (byCat[t.category]||0) + t.amount; });
  const cats = Object.keys(byCat), vals = cats.map(c => byCat[c]);

  if (pieInst) pieInst.destroy();
  const pCtx = document.getElementById("pieChart").getContext("2d");
  pieInst = new Chart(pCtx, {
    type:"doughnut",
    data:{ labels: cats, datasets:[{ data:vals, backgroundColor: cats.map(c=>COLORS[c]||"#888"), borderWidth:0 }] },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{display:false} } }
  });
  document.getElementById("pie-legend").innerHTML = cats.map(c => `
    <div class="pie-legend-item">
      <div class="pie-dot" style="background:${COLORS[c]||"#888"}"></div>
      ${ICONS[c]||"📦"} ${c}
    </div>`).join("");

  if (barInst) barInst.destroy();
  const bCtx = document.getElementById("barChart").getContext("2d");
  barInst = new Chart(bCtx, {
    type:"bar",
    data:{
      labels:["Income","Expenses","Balance"],
      datasets:[{ data:[income, totalExp(), Math.abs(balance())], backgroundColor:["#00ff88","#ff6b6b", balance()>=0?"#58a6ff":"#ff6b6b"], borderRadius:6, borderWidth:0 }]
    },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ x:{grid:{color:"rgba(255,255,255,0.05)"}, ticks:{color:"#8b949e"}}, y:{grid:{color:"rgba(255,255,255,0.05)"}, ticks:{color:"#8b949e", callback:v=>"$"+v.toLocaleString()}} } }
  });

  const rules = [
    { label:"Needs (housing, transport, health)", cats:["housing","transport","health"], limit:0.50 },
    { label:"Wants (food, entertainment, other)", cats:["food","entertainment","other"],  limit:0.30 },
    { label:"Savings",                            cats:["savings"],                      limit:0.20 },
  ];
  document.getElementById("budget-rules").innerHTML = rules.map(r => {
    const spent = getExp().filter(t=>r.cats.includes(t.category)).reduce((s,t)=>s+t.amount,0);
    const ratio = income > 0 ? spent/income : 0;
    const ok    = ratio <= r.limit;
    const fill  = Math.min(100, income>0 ? (spent/(income*r.limit)*100) : 0).toFixed(1);
    const col   = ok ? "#00ff88" : "#ff6b6b";
    return `<div class="rule">
      <div class="rule-header">
        <span>${r.label}</span>
        <span style="color:${col}">$${spent.toLocaleString()} / $${(income*r.limit).toFixed(0)} ${ok?"✓":"⚠"}</span>
      </div>
      <div class="bar-bg"><div class="bar-fill" style="width:${fill}%;background:${col}"></div></div>
    </div>`;
  }).join("");

  const recent = transactions.slice(0,5);
  document.getElementById("recent-list").innerHTML = recent.length ? recent.map(t => `
    <div class="tx-item">
      <span class="tx-icon">${ICONS[t.category]||"📦"}</span>
      <div class="tx-info">
        <div class="tx-name">${t.note||t.category}</div>
        <div class="tx-meta">${t.date}</div>
      </div>
      <span class="tx-amount" style="color:${t.type==="expense"?"#ff6b6b":"#00ff88"}">${t.type==="expense"?"−":"+"}$${t.amount.toLocaleString()}</span>
    </div>`).join("") : '<p style="color:#8b949e;font-size:14px">No transactions yet.</p>';
}

function renderTransactions() {
  const el = document.getElementById("tx-list");
  if (!transactions.length) { el.innerHTML = '<p style="color:#8b949e;font-size:14px;padding:1rem 0">No transactions yet.</p>'; return; }
  el.innerHTML = transactions.map(t => `
    <div class="tx-item">
      <span class="tx-icon">${ICONS[t.category]||"📦"}</span>
      <div class="tx-info">
        <div class="tx-name">${t.note||t.category}</div>
        <div class="tx-meta">${t.date} · <span class="tag" style="background:${COLORS[t.category]||"#888"}22;color:${COLORS[t.category]||"#888"}">${t.category}</span></div>
      </div>
      <span class="tx-amount" style="color:${t.type==="expense"?"#ff6b6b":"#00ff88"}">${t.type==="expense"?"−":"+"}$${t.amount.toLocaleString()}</span>
      <button class="tx-del" onclick="deleteTransaction(${t.id})">✕</button>
    </div>`).join("") +
    `<div class="tx-total">Total expenses: <strong style="color:#ff6b6b">$${totalExp().toLocaleString()}</strong></div>`;
}

function renderGoals() {
  const el = document.getElementById("goals-list");
  if (!goals.length) { el.innerHTML = '<div class="card"><p style="color:#8b949e;font-size:14px">No goals yet.</p></div>'; return; }
  el.innerHTML = goals.map(g => {
    const pct      = Math.min(100, g.target>0?(g.current/g.target*100):0).toFixed(1);
    const remaining= Math.max(0, g.target - g.current);
    const days     = Math.max(0, Math.round((new Date(g.deadline)-new Date())/86400000));
    const months   = days/30;
    const need     = months>0 ? remaining/months : remaining;
    const onTrack  = balance() >= need;
    return `<div class="card">
      <div class="goal-header">
        <div>
          <div class="goal-title">${g.name}</div>
          <div class="goal-sub">$${g.current.toLocaleString()} of $${g.target.toLocaleString()} · ${days} days left</div>
        </div>
        <span class="tag" style="background:${onTrack?"#00ff8820":"#ff6b6b20"};color:${onTrack?"#00ff88":"#ff6b6b"}">${onTrack?"✓ On Track":"⚠ Behind"}</span>
      </div>
      <div class="goal-bar-bg"><div class="goal-bar" style="width:${pct}%"></div></div>
      <div class="goal-footer"><span>${pct}% complete</span><span>Need $${need.toFixed(0)}/mo</span></div>
      ${!onTrack?`<div class="alert-box">💡 Need $${(need-balance()).toFixed(0)}/mo more. Consider cutting expenses.</div>`:""}
      <div style="text-align:right;margin-top:8px"><button class="tx-del" onclick="deleteGoal(${g.id})">✕ Remove</button></div>
    </div>`;
  }).join("");
}

function appendMsg(role, text) {
  document.getElementById("empty-placeholder")?.remove();
  const el  = document.getElementById("chat-messages");
  const div = document.createElement("div");
  div.className = "msg " + (role==="user"?"user":"bot");
  div.innerHTML = `<div class="msg-avatar">${role==="user"?"👤":"🤖"}</div><div class="msg-bubble">${text}</div>`;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

async function ask(msg) {
  showTab("ai");
  appendMsg("user", msg);
  document.getElementById("empty-placeholder")?.remove();
  const el = document.getElementById("chat-messages");
  const typing = document.createElement("div");
  typing.id = "typing"; typing.className = "typing"; typing.textContent = "🤖 Analyzing your finances…";
  el.appendChild(typing); el.scrollTop = el.scrollHeight;
  try {
    const res  = await fetch("/api/analyze", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({income, transactions, goals, history:chatHistory, message:msg}) });
    const data = await res.json();
    document.getElementById("typing")?.remove();
    chatHistory.push({role:"user",content:msg});
    chatHistory.push({role:"assistant",content:data.reply});
    appendMsg("bot", data.reply);
  } catch(e) {
    document.getElementById("typing")?.remove();
    appendMsg("bot", "⚠ Connection error. Is the server running?");
  }
}

async function sendChat() {
  const input = document.getElementById("chat-input");
  const msg   = input.value.trim();
  if (!msg) return;
  input.value = "";
  await ask(msg);
}

async function autoAnalyze() {
  if (!chatHistory.length) await ask("Analyze my spending patterns, give me a financial health score out of 10, and list my top 3 action items.");
}
document.querySelectorAll(".mobile-nav button").forEach((btn, i) => {
  btn.addEventListener("click", function() {
    document.querySelectorAll(".mobile-nav button").forEach(b => b.classList.remove("active"));
    this.classList.add("active");
  });
});

document.getElementById("mob-dashboard").classList.add("active");
init();