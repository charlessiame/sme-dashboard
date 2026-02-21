// ===== Firebase (CDN, modular v9) =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  where,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

// ===== Your Firebase config (KEEP SAME) =====
const firebaseConfig = {
  apiKey: "AIzaSyBD4KGyhWcqi0q0w8NhmC81AncVqRg3erE",
  authDomain: "sme-dashboard-zambia.firebaseapp.com",
  projectId: "sme-dashboard-zambia",
  storageBucket: "sme-dashboard-zambia.firebasestorage.app",
  messagingSenderId: "59746780866",
  appId: "1:59746780866:web:9ad31029667548e7471d5b",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ===== Helpers =====
const $ = (id) => document.getElementById(id);
const fmtZMW = (n) => {
  const x = Number(n || 0);
  return "ZMW " + x.toLocaleString(undefined, { maximumFractionDigits: 0 });
};
const now = () => new Date();
const monthKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

// ===== UI refs =====
const appStatus = $("appStatus");
const authCard = $("authCard");
const dashboard = $("dashboard");
const authMsg = $("authMsg");
const entryMsg = $("entryMsg");
const loanApplyMsg = $("loanApplyMsg");

const loginBtn = $("loginBtn");
const signupBtn = $("signupBtn");
const logoutBtn = $("logoutBtn");

const adminLink = $("adminLink");

// dashboard values
const monthIncomeEl = $("monthIncome");
const monthExpensesEl = $("monthExpenses");
const netCashflowEl = $("netCashflow");
const loanScoreEl = $("loanScore");
const eligibilityBadge = $("eligibilityBadge");
const eligibilityReason = $("eligibilityReason");

const healthScoreEl = $("healthScore");
const healthNotesEl = $("healthNotes");
const monthsCoveredEl = $("monthsCovered");
const entriesCountEl = $("entriesCount");

const entriesPill = $("entriesPill");
const entriesTable = $("entriesTable");

// inputs
const emailEl = $("email");
const passwordEl = $("password");

const entryTypeEl = $("entryType");
const entryAmountEl = $("entryAmount");
const entryCategoryEl = $("entryCategory");
const entryNoteEl = $("entryNote");

const addEntryBtn = $("addEntryBtn");
const refreshBtn = $("refreshBtn");

const loanAmountEl = $("loanAmount");
const loanPurposeEl = $("loanPurpose");
const applyLoanBtn = $("applyLoanBtn");
const latestLoanStatusEl = $("latestLoanStatus");

// ===== State =====
let currentUser = null;
let cachedEntries = []; // last 200 entries
let isAdmin = false;

// ===== Admin check (Firestore-based) =====
// Admin is TRUE if: /admins/{uid} exists with {enabled:true}
async function checkAdmin(uid) {
  try {
    const ref = doc(db, "admins", uid);
    const snap = await getDoc(ref);
    return snap.exists() && snap.data()?.enabled === true;
  } catch (e) {
    return false;
  }
}

// ===== Auth actions =====
loginBtn.onclick = async () => {
  authMsg.textContent = "";
  try {
    await signInWithEmailAndPassword(
      auth,
      emailEl.value.trim(),
      passwordEl.value
    );
    authMsg.textContent = "Logged in ✅";
  } catch (e) {
    authMsg.textContent = e?.message || "Login failed";
  }
};

signupBtn.onclick = async () => {
  authMsg.textContent = "";
  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      emailEl.value.trim(),
      passwordEl.value
    );
    // create user profile doc
    await setDoc(
      doc(db, "users", cred.user.uid),
      {
        email: cred.user.email,
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
    authMsg.textContent = "Account created ✅";
  } catch (e) {
    authMsg.textContent = e?.message || "Sign up failed";
  }
};

logoutBtn.onclick = async () => {
  await signOut(auth);
};

// Admin panel link
adminLink.onclick = () => {
  window.location.href = "./admin.html";
};

// ===== Data: Entries =====
async function addEntry() {
  entryMsg.textContent = "";
  const amount = Number(entryAmountEl.value);
  const type = entryTypeEl.value;
  const category = entryCategoryEl.value.trim();
  const note = entryNoteEl.value.trim();

  if (!amount || amount <= 0)
    return (entryMsg.textContent = "Enter a valid amount");
  if (!category) return (entryMsg.textContent = "Enter a category");

  try {
    await addDoc(collection(db, "users", currentUser.uid, "entries"), {
      type,
      amount,
      category,
      note,
      createdAt: serverTimestamp(),
      month: monthKey(now()),
    });

    entryAmountEl.value = "";
    entryCategoryEl.value = "";
    entryNoteEl.value = "";

    entryMsg.textContent = "Saved ✅";
    await refreshAll();
  } catch (e) {
    entryMsg.textContent = e?.message || "Failed to save";
  }
}

addEntryBtn.onclick = addEntry;
refreshBtn.onclick = refreshAll;

// Load up to 200 most recent entries
async function loadEntries() {
  const q = query(
    collection(db, "users", currentUser.uid, "entries"),
    orderBy("createdAt", "desc"),
    limit(200)
  );
  const snap = await getDocs(q);
  const rows = [];
  snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
  cachedEntries = rows;
  return rows;
}

function renderEntries(entries) {
  entriesPill.textContent = entries.length;
  entriesCountEl.textContent = entries.length;

  entriesTable.innerHTML = "";
  for (const e of entries) {
    const dt = e.createdAt?.toDate ? e.createdAt.toDate() : null;
    const dateStr = dt ? dt.toLocaleDateString() : "—";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${dateStr}</td>
      <td>${e.type === "income" ? "Income" : "Expense"}</td>
      <td>${escapeHtml(e.category || "")}</td>
      <td>${fmtZMW(e.amount)}</td>
      <td>${escapeHtml(e.note || "")}</td>
    `;
    entriesTable.appendChild(tr);
  }
}

function escapeHtml(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// ===== Calculations (Cashflow + Health + Loan Score) =====
function computeMonthlyTotals(entries) {
  const mk = monthKey(now());
  let income = 0;
  let expenses = 0;

  for (const e of entries) {
    if (e.month !== mk) continue;
    const amt = Number(e.amount || 0);
    if (e.type === "income") income += amt;
    else expenses += amt;
  }
  return { income, expenses, net: income - expenses };
}

function computeCoverage(entries) {
  // monthsCovered from entry.month values
  const set = new Set();
  for (const e of entries) if (e.month) set.add(e.month);
  return set.size;
}

function computeHealthScore({ income, expenses, net }, entries, monthsCovered) {
  // Health pillars:
  // 1) profitability (0-35)
  // 2) margin (0-25)
  // 3) consistency (0-20)
  // 4) activity (0-20)

  const safeIncome = Math.max(0, income);
  const safeExpenses = Math.max(0, expenses);
  const margin = safeIncome > 0 ? net / safeIncome : 0;

  let profitPts = 0;
  if (net <= 0) profitPts = 5;
  else if (net < 2000) profitPts = 15;
  else if (net < 10000) profitPts = 25;
  else profitPts = 35;

  let marginPts = 0;
  if (margin <= 0) marginPts = 5;
  else if (margin < 0.1) marginPts = 10;
  else if (margin < 0.25) marginPts = 18;
  else marginPts = 25;

  let consistencyPts = Math.min(20, monthsCovered * 7); // 3 months ~21 cap
  let activityPts = Math.min(20, Math.floor(entries.length / 5) * 2); // 50 entries => 20

  const score = Math.max(
    0,
    Math.min(100, profitPts + marginPts + consistencyPts + activityPts)
  );

  const notes = [];
  if (monthsCovered < 3)
    notes.push("Build 3+ months history to improve trust.");
  if (entries.length < 20) notes.push("Add more transactions (20+ total).");
  if (net <= 0) notes.push("Keep net cashflow positive.");
  if (margin < 0.1) notes.push("Improve profit margin (reduce expenses).");

  return { score, notes };
}

function computeLoanScore({ income, expenses, net }, entries, monthsCovered) {
  // Loan pillars (100 total):
  // Profitability 30, Consistency 25, Activity 20, Buffer/Margin 25
  const safeIncome = Math.max(0, income);
  const margin = safeIncome > 0 ? net / safeIncome : 0;

  // Profitability (0-30)
  let profit = 0;
  if (net <= 0) profit = 0;
  else if (net < 3000) profit = 12;
  else if (net < 10000) profit = 22;
  else profit = 30;

  // Consistency (0-25)
  let consistency = 0;
  if (monthsCovered >= 6) consistency = 25;
  else consistency = Math.min(25, monthsCovered * 4.5); // 5 months ~22.5

  // Activity (0-20)
  let activity = 0;
  // reward frequent logging: 10 entries => 6 pts, 20 => 12, 30 => 16, 40 => 20
  if (entries.length >= 40) activity = 20;
  else if (entries.length >= 30) activity = 16;
  else if (entries.length >= 20) activity = 12;
  else if (entries.length >= 10) activity = 6;
  else activity = 2;

  // Buffer/Margin (0-25)
  let buffer = 0;
  if (net <= 0) buffer = 0;
  else if (margin < 0.05) buffer = 6;
  else if (margin < 0.12) buffer = 12;
  else if (margin < 0.25) buffer = 18;
  else buffer = 25;

  const score = Math.max(
    0,
    Math.min(100, Math.round(profit + consistency + activity + buffer))
  );

  // Eligibility rules (realistic lender gate)
  const reasons = [];
  let eligible = true;

  if (net <= 0) {
    eligible = false;
    reasons.push("Net cashflow must be positive.");
  }
  if (monthsCovered < 3) {
    eligible = false;
    reasons.push("Need at least 3 months of data.");
  }
  if (entries.length < 20) {
    eligible = false;
    reasons.push("Need at least 20 total entries.");
  }
  if (score < 70) {
    eligible = false;
    reasons.push("Loan score must be 70+.");
  }

  return { score, eligible, reasons };
}

function updateDashboard() {
  const totals = computeMonthlyTotals(cachedEntries);
  monthIncomeEl.textContent = fmtZMW(totals.income);
  monthExpensesEl.textContent = fmtZMW(totals.expenses);
  netCashflowEl.textContent = fmtZMW(totals.net);

  const monthsCovered = computeCoverage(cachedEntries);
  monthsCoveredEl.textContent = monthsCovered;

  const health = computeHealthScore(totals, cachedEntries, monthsCovered);
  healthScoreEl.textContent = health.score;
  healthNotesEl.textContent = health.notes.length
    ? health.notes.join(" ")
    : "Healthy signals. Keep logging.";

  const loan = computeLoanScore(totals, cachedEntries, monthsCovered);
  loanScoreEl.textContent = loan.score;

  if (loan.eligible) {
    eligibilityBadge.className = "badge good";
    eligibilityBadge.textContent = "Eligible";
    eligibilityReason.textContent = "You meet minimum lending requirements.";
    applyLoanBtn.disabled = false;
  } else {
    eligibilityBadge.className = "badge bad";
    eligibilityBadge.textContent = "Not eligible";
    eligibilityReason.textContent = loan.reasons.join(" ");
    applyLoanBtn.disabled = true;
  }
}

// ===== Loan Application (user) =====
applyLoanBtn.onclick = async () => {
  loanApplyMsg.textContent = "";
  const amount = Number(loanAmountEl.value);
  const purpose = loanPurposeEl.value.trim();

  if (!amount || amount <= 0)
    return (loanApplyMsg.textContent = "Enter a valid amount");
  if (!purpose) return (loanApplyMsg.textContent = "Enter a purpose");

  try {
    // Store in a global collection so Admin can see all
    await addDoc(collection(db, "loanApplications"), {
      uid: currentUser.uid,
      email: currentUser.email || "",
      amount,
      purpose,
      status: "pending",
      createdAt: serverTimestamp(),
    });

    loanAmountEl.value = "";
    loanPurposeEl.value = "";
    loanApplyMsg.textContent = "Application sent ✅";
    await loadLatestLoan();
  } catch (e) {
    loanApplyMsg.textContent = e?.message || "Failed to apply";
  }
};

async function loadLatestLoan() {
  latestLoanStatusEl.textContent = "Loading…";
  try {
    const q = query(
      collection(db, "loanApplications"),
      where("uid", "==", currentUser.uid),
      orderBy("createdAt", "desc"),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      latestLoanStatusEl.textContent = "None yet.";
      return;
    }
    const d = snap.docs[0].data();
    const status = d.status || "pending";
    const amt = fmtZMW(d.amount || 0);
    const purpose = d.purpose || "";
    latestLoanStatusEl.textContent = `Status: ${status.toUpperCase()} • ${amt} • ${purpose}`;
  } catch (e) {
    latestLoanStatusEl.textContent = "Could not load latest application.";
  }
}

// ===== Refresh everything =====
async function refreshAll() {
  appStatus.textContent = "Refreshing…";
  await loadEntries();
  renderEntries(cachedEntries);
  updateDashboard();
  await loadLatestLoan();
  appStatus.textContent = "Live ✅";
}

// ===== Auth state =====
onAuthStateChanged(auth, async (user) => {
  currentUser = user || null;

  if (!currentUser) {
    appStatus.textContent = "Not logged in";
    authCard.classList.remove("hidden");
    dashboard.classList.add("hidden");
    logoutBtn.classList.add("hidden");
    adminLink.classList.add("hidden");
    return;
  }

  // logged in UI
  appStatus.textContent = "Logged in ✅";
  authCard.classList.add("hidden");
  dashboard.classList.remove("hidden");
  logoutBtn.classList.remove("hidden");

  // check admin
  isAdmin = await checkAdmin(currentUser.uid);
  if (isAdmin) adminLink.classList.remove("hidden");
  else adminLink.classList.add("hidden");

  // ensure user profile exists
  await setDoc(
    doc(db, "users", currentUser.uid),
    {
      email: currentUser.email || "",
      lastLoginAt: serverTimestamp(),
    },
    { merge: true }
  );

  await refreshAll();
});
