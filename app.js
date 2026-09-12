// ---- Config ----
const COMMISSIONER_PASSWORD = "Ryan123";
const DEFAULT_FRIENDS = ["Max", "Jacob", "Dome", "Aidan", "Ryan"];
const DOC_PATH = { collection: "parlayLeague", doc: "season2026" };

// ---- Firebase init ----
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const leagueRef = db.collection(DOC_PATH.collection).doc(DOC_PATH.doc);

// ---- State ----
let league = null;
let activeWeek = 0;
let commissioner = sessionStorage.getItem("commissioner-unlocked") === "true";

// ---- Helpers ----
function emptyPick() { return { leg: "", result: "pending" }; }

function friendId(index) { return "f" + (index + 1); }

function defaultLeague() {
  const friends = DEFAULT_FRIENDS.map((name, i) => ({ id: friendId(i), name }));
  const picks = {};
  friends.forEach((f) => { picks[f.id] = emptyPick(); });
  const first = TNF_SCHEDULE[0];
  return {
    friends,
    weeks: [{
      id: "w1",
      label: "Week 1",
      scheduleIndex: 0,
      picks,
    }],
  };
}

function scheduleFor(week) {
  return TNF_SCHEDULE[week.scheduleIndex] || null;
}

// ---- Firestore sync ----
async function initLeague() {
  try {
    const snap = await leagueRef.get();
    if (!snap.exists) {
      const fresh = defaultLeague();
      await leagueRef.set(fresh);
    }
  } catch (e) {
    showError(true);
  }
  leagueRef.onSnapshot(
    (snap) => {
      showError(false);
      if (snap.exists) {
        league = snap.data();
        if (activeWeek > league.weeks.length - 1) activeWeek = league.weeks.length - 1;
        render();
      }
    },
    (err) => {
      showError(true);
    }
  );
}

async function persist(next) {
  league = next;
  render();
  try {
    await leagueRef.set(next);
    showError(false);
  } catch (e) {
    showError(true);
  }
}

function showError(isError) {
  document.getElementById("errorBanner").hidden = !isError;
}

// ---- Mutations ----
function updatePick(friendIdVal, field, value) {
  const next = JSON.parse(JSON.stringify(league));
  const w = next.weeks[activeWeek];
  if (!w.picks[friendIdVal]) w.picks[friendIdVal] = emptyPick();
  w.picks[friendIdVal][field] = value;
  persist(next);
}

function cycleResult(friendIdVal) {
  if (!commissioner) return;
  const order = ["pending", "hit", "miss"];
  const week = league.weeks[activeWeek];
  const current = (week.picks[friendIdVal] && week.picks[friendIdVal].result) || "pending";
  const nextResult = order[(order.indexOf(current) + 1) % order.length];
  updatePick(friendIdVal, "result", nextResult);
}

function addWeek() {
  if (!commissioner) return;
  const next = JSON.parse(JSON.stringify(league));
  const n = next.weeks.length + 1;
  const nextScheduleIndex = next.weeks.length; // sequential through TNF_SCHEDULE
  const picks = {};
  next.friends.forEach((f) => { picks[f.id] = emptyPick(); });
  next.weeks.push({
    id: "w" + n,
    label: "Week " + n,
    scheduleIndex: Math.min(nextScheduleIndex, TNF_SCHEDULE.length - 1),
    picks,
  });
  activeWeek = next.weeks.length - 1;
  persist(next);
}

function renameFriend(id, name) {
  if (!commissioner || !name) return;
  const next = JSON.parse(JSON.stringify(league));
  const f = next.friends.find((fr) => fr.id === id);
  if (f) f.name = name;
  persist(next);
}

// ---- Rendering ----
function computeStandings() {
  return league.friends
    .map((f) => {
      let hits = 0, misses = 0, pending = 0;
      league.weeks.forEach((w) => {
        const p = w.picks[f.id];
        if (!p) return;
        if (p.result === "hit") hits++;
        else if (p.result === "miss") misses++;
        else pending++;
      });
      return { ...f, hits, misses, pending };
    })
    .sort((a, b) => b.hits - a.hits || a.misses - b.misses);
}

function render() {
  if (!league) return;
  renderCommishBtn();
  renderStandings();
  renderWeekTabs();
  renderMatchup();
  renderSlips();
  renderFootnote();
}

function renderCommishBtn() {
  const btn = document.getElementById("commishBtn");
  btn.textContent = commissioner ? "Commissioner mode" : "View mode";
  btn.classList.toggle("active", commissioner);
  document.getElementById("addWeekBtn").hidden = !commissioner;
}

function renderStandings() {
  const el = document.getElementById("standings");
  const standings = computeStandings();
  el.innerHTML = "";
  standings.forEach((f, i) => {
    const row = document.createElement("div");
    row.className = "stand-row";

    const rank = document.createElement("div");
    rank.className = "rank";
    rank.textContent = i + 1;

    const mid = document.createElement("div");
    mid.style.flex = "1";
    mid.style.minWidth = "0";

    const nameRow = document.createElement("div");
    nameRow.className = "name-row";
    const nameSpan = document.createElement("span");
    nameSpan.className = "name";
    nameSpan.textContent = f.name;
    nameRow.appendChild(nameSpan);

    if (commissioner) {
      const pencil = document.createElement("span");
      pencil.className = "edit-icon";
      pencil.textContent = "✎";
      pencil.title = "Rename";
      pencil.onclick = () => {
        const newName = prompt("Rename " + f.name + " to:", f.name);
        if (newName && newName.trim()) renameFriend(f.id, newName.trim());
      };
      nameRow.appendChild(pencil);
    }

    const record = document.createElement("div");
    record.className = "record";
    record.textContent = f.hits + "-" + f.misses + (f.pending ? " · " + f.pending + " pending" : "");

    mid.appendChild(nameRow);
    mid.appendChild(record);

    const points = document.createElement("div");
    points.className = "points";
    points.textContent = f.hits;

    row.appendChild(rank);
    row.appendChild(mid);
    row.appendChild(points);
    el.appendChild(row);
  });
}

function renderWeekTabs() {
  const el = document.getElementById("weekTabs");
  el.innerHTML = "";
  league.weeks.forEach((w, i) => {
    const btn = document.createElement("button");
    btn.className = "week-tab" + (i === activeWeek ? " active" : "");
    btn.textContent = w.label;
    btn.onclick = () => { activeWeek = i; render(); };
    el.appendChild(btn);
  });
}

function renderMatchup() {
  const el = document.getElementById("matchupBanner");
  const week = league.weeks[activeWeek];
  const sched = scheduleFor(week);
  if (sched) {
    el.innerHTML = "<strong>" + sched.matchup + "</strong> &nbsp;·&nbsp; " + sched.date;
  } else {
    el.innerHTML = "";
  }
}

function renderSlips() {
  const el = document.getElementById("slips");
  document.getElementById("weekPanelHead").textContent = league.weeks[activeWeek].label + " · Picks";
  const week = league.weeks[activeWeek];
  el.innerHTML = "";
  league.friends.forEach((f, i) => {
    const pick = week.picks[f.id] || emptyPick();
    const row = document.createElement("div");
    row.className = "slip-row";

    const tab = document.createElement("div");
    tab.className = "slip-tab";
    tab.style.background =
      pick.result === "hit" ? "#3FA34D" : pick.result === "miss" ? "#C1443C" : "#7C8C81";

    const body = document.createElement("div");
    body.className = "slip-body";
    const nameDiv = document.createElement("div");
    nameDiv.className = "slip-name";
    nameDiv.textContent = f.name;

    const inputRow = document.createElement("div");
    inputRow.className = "slip-input-row";

    const input = document.createElement("input");
    input.className = "slip-input";
    input.placeholder = "Enter this week's leg…";
    input.value = pick.leg;
    input.onchange = (e) => updatePick(f.id, "leg", e.target.value);

    const saveBtn = document.createElement("button");
    saveBtn.className = "save-btn";
    saveBtn.textContent = "Save";
    saveBtn.onclick = () => {
      updatePick(f.id, "leg", input.value);
      saveBtn.textContent = "Saved ✓";
      setTimeout(() => { saveBtn.textContent = "Save"; }, 1200);
    };

    inputRow.appendChild(input);
    inputRow.appendChild(saveBtn);
    body.appendChild(nameDiv);
    body.appendChild(inputRow);

    const badge = document.createElement("button");
    const label = pick.result === "hit" ? "Hit" : pick.result === "miss" ? "Miss" : "Pending";
    badge.className = "result-badge " + pick.result + (commissioner ? " clickable" : "");
    badge.textContent = label;
    if (commissioner) badge.onclick = () => cycleResult(f.id);
    badge.title = commissioner ? "Tap to change result" : "";

    row.appendChild(tab);
    row.appendChild(body);
    row.appendChild(badge);
    el.appendChild(row);
  });
}

function renderFootnote() {
  document.getElementById("footnote").textContent = commissioner
    ? "Everyone can type in their own leg. Tap a result badge to cycle Pending → Hit → Miss."
    : "Enter your leg for the week above. Your commissioner marks results after the game.";
}

// ---- Commissioner login modal ----
const pwModal = document.getElementById("pwModal");
const pwInput = document.getElementById("pwInput");
const pwError = document.getElementById("pwError");

document.getElementById("commishBtn").onclick = () => {
  if (commissioner) {
    commissioner = false;
    sessionStorage.removeItem("commissioner-unlocked");
    render();
  } else {
    pwError.hidden = true;
    pwInput.value = "";
    pwModal.hidden = false;
    pwInput.focus();
  }
};

document.getElementById("pwCancel").onclick = () => { pwModal.hidden = true; };

document.getElementById("pwSubmit").onclick = submitPassword;
pwInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submitPassword(); });

document.getElementById("addWeekBtn").onclick = addWeek;

function submitPassword() {
  if (pwInput.value === COMMISSIONER_PASSWORD) {
    commissioner = true;
    sessionStorage.setItem("commissioner-unlocked", "true");
    pwModal.hidden = true;
    render();
  } else {
    pwError.hidden = false;
  }
}

// ---- Boot ----
initLeague();
