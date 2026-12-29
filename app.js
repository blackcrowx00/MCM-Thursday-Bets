// ---- Config ----
const COMMISSIONER_PASSWORD = "Ryan123";
const DEFAULT_FRIENDS = ["Max", "Jacob", "Dome", "Aidan", "Ryan"];
const DOC_PATH = { collection: "parlayLeague", doc: "season2026" };

// ---- Firebase init ----
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const leagueRef = db.collection(DOC_PATH.collection).doc(DOC_PATH.doc);

// ---- State ----
let league = null;          // last copy we got from the database
let activeWeek = null;      // index into league.weeks; null until the first load
let catchUp = false;        // commissioner's all-weeks screen
let commissioner = sessionStorage.getItem("commissioner-unlocked") === "true";

const SAVE_TIMEOUT_MS = 12000;
const RECONNECT_MS = 15000;
const HOUR = 60 * 60 * 1000;

// Edits that aren't in the database yet, keyed "weekId/friendId":
// { leg?, result?, state: "dirty" | "saving" | "failed", again, error }
const drafts = new Map();
const savedKeys = new Set(); // picks saved during this visit, for the "Saved" message

// ---- Helpers ----
function emptyPick() { return { leg: "", result: "pending" }; }

function friendId(index) { return "f" + (index + 1); }

function keyFor(weekId, fId) { return weekId + "/" + fId; }

function newWeek(index, friends) {
  const picks = {};
  friends.forEach((f) => { picks[f.id] = emptyPick(); });
  return { id: "w" + (index + 1), label: "Week " + (index + 1), scheduleIndex: index, picks };
}

function defaultLeague() {
  const friends = DEFAULT_FRIENDS.map((name, i) => ({ id: friendId(i), name }));
  return { friends, weeks: [newWeek(0, friends)] };
}

function scheduleFor(week) {
  return TNF_SCHEDULE[week.scheduleIndex] || null;
}

function isLocked(week) {
  const sched = scheduleFor(week);
  return !!sched && Date.now() >= Date.parse(sched.kickoff);
}

// The game we're on: a week stays current until two days after its kickoff.
function currentScheduleIndex() {
  const i = TNF_SCHEDULE.findIndex((g) => Date.now() < Date.parse(g.kickoff) + 48 * HOUR);
  return i === -1 ? TNF_SCHEDULE.length - 1 : i;
}

function currentWeekIndex() {
  const current = currentScheduleIndex();
  const i = league.weeks.findIndex((w) => w.scheduleIndex >= current);
  return i === -1 ? league.weeks.length - 1 : i;
}

// ---- Firestore sync ----
function connect() {
  leagueRef.onSnapshot(
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.exists) {
        // An empty answer while offline doesn't mean there's no league.
        if (snap.metadata.fromCache) showError("Can't reach the league's records. Check your connection.");
        else createLeague();
        return;
      }
      showError(snap.metadata.fromCache ? "Connection lost. New picks won't save until you're back online." : "");
      league = snap.data();
      if (activeWeek === null) activeWeek = currentWeekIndex();
      if (activeWeek > league.weeks.length - 1) activeWeek = league.weeks.length - 1;
      settleDrafts();
      render();
    },
    (err) => {
      // A failed listener never recovers by itself, so start a new one.
      showError(errorText(err));
      setTimeout(connect, RECONNECT_MS);
    }
  );
}

function createLeague() {
  db.runTransaction(async (tx) => {
    const snap = await tx.get(leagueRef);
    if (!snap.exists) tx.set(leagueRef, defaultLeague());
  }).catch((e) => showError(errorText(e)));
}

function errorText(e) {
  return e && e.code === "permission-denied"
    ? "The league database is refusing access, so nothing can load or save. The commissioner needs to check the Firebase rules."
    : "Can't reach the league's records. Check your connection.";
}

function showError(message) {
  const el = document.getElementById("errorBanner");
  el.textContent = message;
  el.hidden = !message;
}

// Saves run one at a time. Each one re-reads the newest copy from the database and
// changes only its own piece, so two people saving together can't erase each other.
let saveQueue = Promise.resolve();
function commit(change) {
  const run = saveQueue.then(() => runCommit(change));
  saveQueue = run.catch(() => {});
  return run;
}

async function runCommit(change) {
  let cancelled = false;
  let timer;
  const work = db.runTransaction(async (tx) => {
    const snap = await tx.get(leagueRef);
    if (cancelled) throw new Error("timed out");
    if (!snap.exists) throw new Error("no league");
    const data = snap.data();
    change(data);
    tx.update(leagueRef, { friends: data.friends, weeks: data.weeks });
  });
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { cancelled = true; reject(new Error("timed out")); }, SAVE_TIMEOUT_MS);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
  change(league); // show it now; the live update follows
}

// ---- Saving picks ----
function savedPick(weekId, fId) {
  const week = league.weeks.find((w) => w.id === weekId);
  return (week && week.picks[fId]) || emptyPick();
}

function editPick(weekId, fId, field, value) {
  const key = keyFor(weekId, fId);
  const d = drafts.get(key) || { state: "dirty" };
  d[field] = value;
  if (d.state !== "saving") {
    d.state = "dirty";
    if (matchesSaved(d, savedPick(weekId, fId))) { drafts.delete(key); updateRows(); return; }
  }
  drafts.set(key, d);
  savedKeys.delete(key);
  updateRows();
}

function matchesSaved(d, pick) {
  return (d.leg === undefined || d.leg === pick.leg) &&
         (d.result === undefined || d.result === pick.result);
}

async function savePick(weekId, fId) {
  const key = keyFor(weekId, fId);
  const d = drafts.get(key);
  if (!d) return;
  if (d.state === "saving") { d.again = true; return; }

  const week = league.weeks.find((w) => w.id === weekId);
  if (!commissioner && week && isLocked(week)) {
    d.state = "failed";
    d.error = "NOT saved. Tap Save to try again."; // updateRows shows the lock message instead while locked
    updateRows();
    return;
  }

  d.state = "saving";
  d.again = false;
  updateRows();
  const sent = { leg: d.leg, result: d.result };
  try {
    await commit((data) => {
      const w = data.weeks.find((x) => x.id === weekId);
      if (!w) throw new Error("week is gone");
      const pick = w.picks[fId] || (w.picks[fId] = emptyPick());
      if (sent.leg !== undefined) pick.leg = sent.leg;
      if (sent.result !== undefined) pick.result = sent.result;
    });
    // Keep anything typed while the save was running.
    if (d.leg === sent.leg) delete d.leg;
    if (d.result === sent.result) delete d.result;
    if (d.leg === undefined && d.result === undefined) {
      drafts.delete(key);
      savedKeys.add(key);
    } else {
      d.state = "dirty";
      if (d.again) savePick(weekId, fId);
    }
  } catch (e) {
    d.state = "failed";
    d.error = "NOT saved. Tap Save to try again.";
    settleDrafts();
    if (e && e.code === "permission-denied") showError(errorText(e));
  }
  render();
}

// A save can time out here and still reach the database. If it did, say so.
function settleDrafts() {
  drafts.forEach((d, key) => {
    if (d.state !== "failed") return;
    const [weekId, fId] = key.split("/");
    if (matchesSaved(d, savedPick(weekId, fId))) {
      drafts.delete(key);
      savedKeys.add(key);
    }
  });
}

function cycleResult(weekId, fId) {
  if (!commissioner) return;
  const order = ["pending", "hit", "miss"];
  const current = shownPick(weekId, fId).result;
  editPick(weekId, fId, "result", order[(order.indexOf(current) + 1) % order.length]);
  savePick(weekId, fId);
}

window.addEventListener("beforeunload", (e) => {
  if (drafts.size) { e.preventDefault(); e.returnValue = ""; }
});

// ---- Commissioner actions ----
async function growWeeks(count) {
  const target = Math.min(count, TNF_SCHEDULE.length);
  if (league.weeks.length >= target) return true;
  try {
    await commit((data) => {
      while (data.weeks.length < target) data.weeks.push(newWeek(data.weeks.length, data.friends));
    });
    return true;
  } catch (e) {
    alert("The new week was NOT saved. Check your connection and try again.");
    return false;
  }
}

async function addWeek() {
  if (!commissioner || !league) return;
  const index = league.weeks.length;
  if (await growWeeks(index + 1)) {
    activeWeek = Math.min(index, league.weeks.length - 1);
    catchUp = false;
  }
  render();
}

async function toggleCatchUp() {
  if (!commissioner || !league) return;
  if (catchUp) catchUp = false;
  else if (await growWeeks(currentScheduleIndex() + 1)) catchUp = true;
  if (!catchUp) activeWeek = currentWeekIndex();
  render();
}

async function renameFriend(id, name) {
  if (!commissioner || !name) return;
  try {
    await commit((data) => {
      const f = data.friends.find((fr) => fr.id === id);
      if (f) f.name = name;
    });
  } catch (e) {
    alert("The new name was NOT saved. Check your connection and try again.");
  }
  render();
}

function downloadBackup() {
  if (!commissioner || !league) return;
  // Spreadsheets run cells that start with = + - @ as formulas; the apostrophe stops that.
  const cell = (v) => '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
  const rows = [["Week", "Date", "Matchup", "Name", "Pick", "Result"]];
  league.weeks.forEach((w) => {
    const sched = scheduleFor(w) || { date: "", matchup: "" };
    league.friends.forEach((f) => {
      const p = w.picks[f.id] || emptyPick();
      rows.push([w.label, sched.date, sched.matchup, f.name, p.leg, p.result]);
    });
  });
  const csv = "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = "thursday-night-ledger-" + new Date().toLocaleDateString("en-CA") + ".csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// ---- Rendering ----
function computeStandings() {
  return league.friends
    .map((f) => {
      let hits = 0, misses = 0, pending = 0, streak = 0;
      league.weeks.forEach((w) => {
        const p = w.picks[f.id];
        if (!p) return;
        if (p.result === "hit") { hits++; streak++; }
        else if (p.result === "miss") { misses++; streak = 0; }
        else if (p.leg) pending++;
      });
      return { ...f, hits, misses, pending, streak };
    })
    .sort((a, b) => b.hits - a.hits || a.misses - b.misses);
}

function parlayHit(week) {
  return league.friends.every((f) => week.picks[f.id] && week.picks[f.id].result === "hit");
}

function render() {
  if (!commissioner) catchUp = false;
  renderCommishBtn();
  if (!league) return;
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
  document.getElementById("commishTools").hidden = !commissioner || !league;
  if (!league) return;
  document.getElementById("addWeekBtn").hidden = catchUp || league.weeks.length >= TNF_SCHEDULE.length;
  document.getElementById("catchUpBtn").textContent = catchUp ? "Done catching up" : "Catch up";
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderStandings() {
  const box = document.getElementById("standings");
  box.innerHTML = "";
  computeStandings().forEach((f, i) => {
    const row = el("div", "stand-row");
    const mid = el("div");
    mid.style.flex = "1";
    mid.style.minWidth = "0";

    const nameRow = el("div", "name-row");
    nameRow.appendChild(el("span", "name", f.name));
    if (commissioner) {
      const pencil = el("span", "edit-icon", "✎");
      pencil.title = "Rename";
      pencil.onclick = () => {
        const newName = prompt("Rename " + f.name + " to:", f.name);
        if (newName && newName.trim()) renameFriend(f.id, newName.trim());
      };
      nameRow.appendChild(pencil);
    }

    const record = el("div", "record", f.hits + "-" + f.misses + (f.pending ? " · " + f.pending + " pending" : ""));
    if (f.streak >= 2) record.appendChild(el("span", "streak", " · 🔥 " + f.streak + " in a row"));

    mid.append(nameRow, record);
    row.append(el("div", "rank", i + 1), mid, el("div", "points", f.hits));
    box.appendChild(row);
  });
}

let scrolledTab = null;
function renderWeekTabs() {
  const box = document.getElementById("weekTabs");
  box.hidden = catchUp;
  const scroll = box.scrollLeft;
  box.innerHTML = "";
  league.weeks.forEach((w, i) => {
    const btn = el("button", "week-tab" + (i === activeWeek ? " active" : ""), w.label + (parlayHit(w) ? " 🎉" : ""));
    btn.onclick = () => { activeWeek = i; render(); };
    box.appendChild(btn);
  });
  box.scrollLeft = scroll;
  if (!catchUp && scrolledTab !== activeWeek) {
    const tab = box.children[activeWeek];
    box.scrollLeft = tab.offsetLeft - box.offsetLeft - (box.clientWidth - tab.offsetWidth) / 2;
    scrolledTab = activeWeek;
  }
}

function renderMatchup() {
  const box = document.getElementById("matchupBanner");
  const week = league.weeks[activeWeek];
  const sched = scheduleFor(week);
  box.hidden = catchUp || !sched;
  if (sched) box.innerHTML = "<strong>" + sched.matchup + "</strong> &nbsp;·&nbsp; " + sched.date;
  document.getElementById("parlayHit").hidden = catchUp || !parlayHit(week);
}

// Pick rows are built once and then updated in place, so a live update
// from someone else can't wipe what you're typing.
let rows = [];
let builtFor = "";

function renderSlips() {
  const weeks = catchUp ? league.weeks : [league.weeks[activeWeek]];
  document.getElementById("weekPanelHead").textContent = catchUp ? "Catch up · All weeks" : weeks[0].label + " · Picks";
  const signature = JSON.stringify([catchUp, weeks.map((w) => w.id), league.friends.map((f) => f.id)]);
  if (signature !== builtFor) {
    builtFor = signature;
    rows = [];
    const box = document.getElementById("slips");
    box.innerHTML = "";
    weeks.forEach((w) => {
      let parent = box;
      if (catchUp) {
        parent = el("details", "catch-week");
        parent.open = weekProgress(w) < league.friends.length;
        const sched = scheduleFor(w);
        const summary = el("summary", "", w.label + (sched ? " · " + sched.matchup + " · " + sched.date : "") + " ");
        summary.appendChild(el("span", "catch-progress"));
        parent.appendChild(summary);
        box.appendChild(parent);
      }
      league.friends.forEach((f) => {
        const row = buildRow(w.id, f.id);
        rows.push(row);
        parent.appendChild(row.root);
      });
    });
  }
  updateRows();
  if (catchUp) {
    document.querySelectorAll(".catch-progress").forEach((node, i) => {
      node.textContent = "(" + weekProgress(league.weeks[i]) + " of " + league.friends.length + " done)";
    });
  }
}

function weekProgress(week) {
  return league.friends.filter((f) => {
    const p = week.picks[f.id];
    return p && p.leg && p.result !== "pending";
  }).length;
}

function buildRow(weekId, fId) {
  const row = {
    weekId, fId,
    root: el("div", "slip-row"),
    tab: el("div", "slip-tab"),
    name: el("div", "slip-name"),
    badge: el("button"),
    input: el("input", "slip-input"),
    saveBtn: el("button", "save-btn", "Save"),
    status: el("div", "save-status"),
  };
  row.input.oninput = () => editPick(weekId, fId, "leg", row.input.value);
  row.input.onchange = () => savePick(weekId, fId);
  row.saveBtn.onclick = () => savePick(weekId, fId);
  row.badge.onclick = () => cycleResult(weekId, fId);
  row.status.setAttribute("role", "status");

  const top = el("div", "slip-top");
  top.append(row.name, row.badge);
  const inputRow = el("div", "slip-input-row");
  inputRow.append(row.input, row.saveBtn);
  const body = el("div", "slip-body");
  body.append(top, inputRow, row.status);
  row.root.append(row.tab, body);
  return row;
}

// What to show for a pick: unsaved edits on top of the saved copy.
function shownPick(weekId, fId) {
  const saved = savedPick(weekId, fId);
  const d = drafts.get(keyFor(weekId, fId)) || {};
  return {
    leg: d.leg !== undefined ? d.leg : saved.leg,
    result: d.result !== undefined ? d.result : saved.result,
  };
}

function updateRows() {
  rows.forEach((row) => {
    const week = league.weeks.find((w) => w.id === row.weekId);
    const friend = league.friends.find((f) => f.id === row.fId);
    if (!week || !friend) return;
    const pick = shownPick(row.weekId, row.fId);
    const key = keyFor(row.weekId, row.fId);
    const d = drafts.get(key);
    const locked = !commissioner && isLocked(week);

    row.name.textContent = friend.name;
    row.tab.style.background =
      pick.result === "hit" ? "#3FA34D" : pick.result === "miss" ? "#C1443C" : "#7C8C81";

    if (row.input.value !== pick.leg) row.input.value = pick.leg;
    row.input.readOnly = locked;
    row.input.placeholder = locked ? "No pick entered" : "Type your leg…";
    row.input.setAttribute("aria-label", friend.name + ", " + week.label + " pick");
    row.saveBtn.hidden = locked;

    row.badge.className = "result-badge " + pick.result + (commissioner ? " clickable" : "");
    row.badge.textContent = pick.result === "hit" ? "Hit" : pick.result === "miss" ? "Miss" : "Pending";
    row.badge.title = commissioner ? "Tap to change result" : "";
    row.badge.disabled = !commissioner;

    let state = "", text = "";
    if (d) {
      state = locked && d.state !== "saving" ? "failed" : d.state;
      text = d.state === "saving" ? "Saving…" : locked ? "✗ NOT saved. Picks locked at kickoff." : d.state === "failed" ? "✗ " + d.error : "Not saved yet. Tap Save.";
    } else if (savedKeys.has(key)) {
      state = "saved";
      text = "✓ Saved";
    }
    row.status.className = "save-status " + state;
    if (row.status.textContent !== text) row.status.textContent = text;
  });
}

function renderFootnote() {
  const week = league.weeks[activeWeek];
  document.getElementById("footnote").textContent = commissioner
    ? "Tap a result badge to cycle Pending → Hit → Miss. You can still edit picks after kickoff."
    : isLocked(week)
      ? "🔒 Picks for this week locked at kickoff. Ask your commissioner to fix a mistake."
      : "Enter your leg for the week above. Picks lock at kickoff. Your commissioner marks results after the game.";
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
document.getElementById("catchUpBtn").onclick = toggleCatchUp;
document.getElementById("backupBtn").onclick = downloadBackup;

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
connect();
setInterval(render, 30000); // so picks lock at kickoff without a refresh
