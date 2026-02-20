// ========= Firebase Config (YOURS) =========
const firebaseConfig = {
  apiKey: "AIzaSyBD4KGyhWcqi0q0w8NhmC81AncVqRg3erE",
  authDomain: "sme-dashboard-zambia.firebaseapp.com",
  projectId: "sme-dashboard-zambia",
  storageBucket: "sme-dashboard-zambia.firebasestorage.app",
  messagingSenderId: "59746780866",
  appId: "1:59746780866:web:9ad31029667548e7471d5b",
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const db = firebase.firestore();

// ========= Helpers =========
const $ = (id) => document.getElementById(id);
const fmt = (n) => `ZMW ${Number(n || 0).toLocaleString()}`;
const now = () => new Date();
const monthKey = () => new Date().toISOString().slice(0, 7); // YYYY-MM

function show(el, on) {
  if (el) el.classList.toggle("hide", !on);
}
function setText(id, t) {
  const el = $(id);
  if (el) el.textContent = t;
}
function safeNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function paintEligibility(eligible) {
  const pill = $("kpiEligibility");
  if (!pill) return;
  pill.textContent = eligible ? "Eligible" : "Not eligible";
  pill.style.background = eligible ? "#dcfce7" : "#fee2e2";
  pill.style.borderColor = eligible ? "#86efac" : "#fecaca";
}

// ========= Collections (match what you already have) =========
const COL_USERS = "users";
const COL_TX = "transactions"; // cashflow entries
const COL_HEALTH = "business_health"; // business health add-on
const COL_LOAN_REQ = "loan_requests"; // applications
const COL_LOANS = "loans"; // approved loans

// ========= Auth UI =========
$("signupBtn")?.addEventListener("click", async () => {
  $("authMsg").textContent = "";
  try {
    const email = $("email").value.trim();
    const pass = $("password").value;
    if (!email || !pass) throw new Error("Enter email and password.");
    if (pass.length < 6)
      throw new Error("Password must be at least 6 characters.");
    await auth.createUserWithEmailAndPassword(email, pass);
  } catch (e) {
    $("authMsg").textContent = e.message || "Sign up failed.";
  }
});

$("loginBtn")?.addEventListener("click", async () => {
  $("authMsg").textContent = "";
  try {
    const email = $("email").value.trim();
    const pass = $("password").value;
    if (!email || !pass) throw new Error("Enter email and password.");
    await auth.signInWithEmailAndPassword(email, pass);
  } catch (e) {
    $("authMsg").textContent = e.message || "Login failed.";
  }
});

$("logoutBtn")?.addEventListener("click", async () => {
  await auth.signOut();
});

// ========= Data: Users =========
async function ensureUserDoc(user) {
  const ref = db.collection(COL_USERS).doc(user.uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({
      uid: user.uid,
      email: user.email || "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      lastLoginAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  } else {
    await ref.set(
      { lastLoginAt: firebase.firestore.FieldValue.serverTimestamp() },
      { merge: true }
    );
  }
}

// ========= Cashflow (transactions) =========
async function addTransaction(uid) {
  $("txMsg").textContent = "";
  const type = $("txType").value;
  const amount = safeNum($("txAmount").value);
  const category = ($("txCategory").value || "").trim();
  const note = ($("txNote").value || "").trim();

  if (!amount || amount <= 0)
    return ($("txMsg").textContent = "Enter a valid amount.");
  if (!category) return ($("txMsg").textContent = "Enter a category.");

  await db.collection(COL_TX).add({
    uid,
    type,
    amount,
    category,
    note,
    month: monthKey(),
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });

  $("txAmount").value = "";
  $("txCategory").value = "";
  $("txNote").value = "";
}

async function deleteTransaction(id) {
  await db.collection(COL_TX).doc(id).delete();
}

async function loadTransactions(uid) {
  const snap = await db
    .collection(COL_TX)
    .where("uid", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(40)
    .get();

  let income = 0;
  let expenses = 0;
  const rows = [];

  snap.forEach((doc) => {
    const d = doc.data();
    rows.push({ id: doc.id, ...d });

    if (d.month === monthKey()) {
      if (d.type === "income") income += safeNum(d.amount);
      if (d.type === "expense") expenses += safeNum(d.amount);
    }
  });

  setText("txCount", `${rows.length} entries`);
  setText("kpiIncome", fmt(income));
  setText("kpiExpenses", fmt(expenses));
  setText("kpiNet", fmt(income - expenses));

  $("txBody").innerHTML = rows
    .map((r) => {
      const dt = r.createdAt?.toDate ? r.createdAt.toDate() : null;
      const ds = dt ? dt.toLocaleString() : "—";
      return `
      <tr>
        <td>${ds}</td>
        <td>${r.type || ""}</td>
        <td>${r.category || ""}</td>
        <td>${r.note || ""}</td>
        <td class="right">${fmt(r.amount)}</td>
        <td class="right">
          <button class="btnBad" data-del="${
            r.id
          }" style="padding:8px 10px;border-radius:10px;">Delete</button>
        </td>
      </tr>
    `;
    })
    .join("");

  // bind delete
  [...$("txBody").querySelectorAll("button[data-del]")].forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-del");
      await deleteTransaction(id);
      await refreshAll(uid);
    });
  });

  return { income, expenses, net: income - expenses };
}

// ========= Business Health (business_health) =========
function calcHealthScore(stock, customers, debt) {
  let score = 50;
  score += stock === "good" ? 15 : stock === "medium" ? 5 : -10;
  score += customers === "high" ? 20 : customers === "medium" ? 8 : -12;
  score += debt === "low" ? 15 : debt === "medium" ? 5 : -15;
  return Math.max(0, Math.min(100, score));
}

async function saveHealth(uid) {
  $("bhMsg").textContent = "";
  const stock = $("bhStock").value;
  const customers = $("bhCustomers").value;
  const debt = $("bhDebt").value;
  const note = ($("bhNote").value || "").trim();
  const score = calcHealthScore(stock, customers, debt);

  await db.collection(COL_HEALTH).add({
    uid,
    stock,
    customers,
    debt,
    note,
    score,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });

  $("bhNote").value = "";
}

async function loadHealth(uid) {
  const snap = await db
    .collection(COL_HEALTH)
    .where("uid", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(20)
    .get();

  const rows = [];
  let latest = 0;

  snap.forEach((doc, idx) => {
    const d = doc.data();
    rows.push(d);
    if (idx === 0) latest = safeNum(d.score);
  });

  setText("healthPill", `Score: ${latest}/100`);

  $("bhBody").innerHTML = rows
    .map((r) => {
      const dt = r.createdAt?.toDate ? r.createdAt.toDate() : null;
      const ds = dt ? dt.toLocaleDateString() : "—";
      return `
      <tr>
        <td>${ds}</td>
        <td>${r.stock || ""}</td>
        <td>${r.customers || ""}</td>
        <td>${r.debt || ""}</td>
        <td>${r.note || ""}</td>
        <td class="right">${safeNum(r.score)}/100</td>
      </tr>
    `;
    })
    .join("");

  return { healthScore: latest };
}

// ========= Lending =========
// Score = cashflow part (0..60) + health part (0..40)
function calcLoanScore(netCashflow, healthScore) {
  let cashPart = 0;
  if (netCashflow <= 0) cashPart = 5;
  else if (netCashflow < 500) cashPart = 20;
  else if (netCashflow < 1500) cashPart = 35;
  else cashPart = 60;

  const healthPart = Math.round(
    (Math.max(0, Math.min(100, healthScore)) / 100) * 40
  );
  return Math.max(0, Math.min(100, cashPart + healthPart));
}

function eligible(score) {
  return score >= 70; // change if you want stricter/looser
}

async function applyLoan(uid, score, isOk) {
  $("loanMsg").textContent = "";
  const amount = safeNum($("loanAmount").value);
  const purpose = ($("loanPurpose").value || "").trim();

  if (!amount || amount <= 0)
    return ($("loanMsg").textContent = "Enter a valid loan amount.");
  if (!purpose) return ($("loanMsg").textContent = "Enter a loan purpose.");
  if (!isOk)
    return ($("loanMsg").textContent =
      "Not eligible yet. Improve cashflow/health then apply.");

  await db.collection(COL_LOAN_REQ).add({
    uid,
    amount,
    purpose,
    score,
    eligible: true,
    status: "pending", // pending | approved | rejected
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
  });

  $("loanAmount").value = "";
  $("loanPurpose").value = "";
}

async function loadLoanRequests(uid) {
  const snap = await db
    .collection(COL_LOAN_REQ)
    .where("uid", "==", uid)
    .orderBy("createdAt", "desc")
    .limit(15)
    .get();

  let latestStatus = "No application";
  const rows = [];
  snap.forEach((doc, idx) => {
    const d = doc.data();
    rows.push(d);
    if (idx === 0) latestStatus = d.status || "pending";
  });

  setText("loanStatus", latestStatus);

  $("loanBody").innerHTML = rows
    .map((r) => {
      const dt = r.createdAt?.toDate ? r.createdAt.toDate() : null;
      const ds = dt ? dt.toLocaleDateString() : "—";
      return `
      <tr>
        <td>${ds}</td>
        <td>${fmt(r.amount)}</td>
        <td>${r.purpose || ""}</td>
        <td>${safeNum(r.score)}/100</td>
        <td>${r.status || "pending"}</td>
      </tr>
    `;
    })
    .join("");
}

// ========= Refresh All =========
async function refreshAll(uid) {
  try {
    setText("dashMsg", "");

    const cf = await loadTransactions(uid);
    const bh = await loadHealth(uid);

    const score = calcLoanScore(cf.net, bh.healthScore);
    const ok = eligible(score);

    setText("kpiLoanScore", `${score}/100`);
    paintEligibility(ok);

    await loadLoanRequests(uid);
  } catch (e) {
    setText("dashMsg", `Error loading dashboard: ${e.message || e}`);
  }
}

// ========= Button bindings (after login) =========
$("addTxBtn")?.addEventListener("click", async () => {
  const u = auth.currentUser;
  if (!u) return;
  await addTransaction(u.uid);
  await refreshAll(u.uid);
});

$("refreshBtn")?.addEventListener("click", async () => {
  const u = auth.currentUser;
  if (!u) return;
  await refreshAll(u.uid);
});

$("saveBhBtn")?.addEventListener("click", async () => {
  const u = auth.currentUser;
  if (!u) return;
  await saveHealth(u.uid);
  await refreshAll(u.uid);
});

$("applyLoanBtn")?.addEventListener("click", async () => {
  const u = auth.currentUser;
  if (!u) return;

  // recompute score right now
  const cf = await loadTransactions(u.uid);
  const bh = await loadHealth(u.uid);
  const score = calcLoanScore(cf.net, bh.healthScore);
  const ok = eligible(score);

  await applyLoan(u.uid, score, ok);
  await refreshAll(u.uid);
});

// ========= Auth State =========
auth.onAuthStateChanged(async (user) => {
  // always stop loading
  show($("loading"), false);

  if (user) {
    await ensureUserDoc(user);
    show($("authCard"), false);
    show($("dash"), true);
    setText("userInfo", `Signed in as ${user.email || user.uid}`);
    await refreshAll(user.uid);
  } else {
    show($("dash"), false);
    show($("authCard"), true);
  }
});
/* =========================================================
   BUSINESS HEALTH PATCH (Paste at bottom of script.js)
   - Updates the header score after saving
   - Loads latest saved score on refresh
   Does NOT change lending/credit logic.
========================================================= */
(function businessHealthPatch() {
  // small helper (won't overwrite yours if you already have $)
  const _$ = (id) => document.getElementById(id);

  // Wait until DOM is ready
  document.addEventListener("DOMContentLoaded", () => {
    // Hook Save Today button if it exists
    const btn = _$("bhSaveBtn");
    if (btn) {
      btn.addEventListener("click", () => {
        // After your existing saveHealth runs (or any handler),
        // we re-read the current dropdown values and update UI.
        setTimeout(() => {
          try {
            const stockEl = _$("bhStock");
            const custEl = _$("bhCustomers");
            const debtEl = _$("bhDebt");
            const scoreEl = _$("bhScore");
            if (!stockEl || !custEl || !debtEl || !scoreEl) return;

            // If your calcHealthScore exists, use it.
            if (typeof window.calcHealthScore === "function") {
              const score = window.calcHealthScore(
                stockEl.value,
                custEl.value,
                debtEl.value
              );
              scoreEl.textContent = score + "/100";
            }
          } catch (e) {
            // silent
          }
        }, 300);
      });
    }

    // Load latest saved health score from Firestore (if available)
    // This makes the header NOT reset to 0 on refresh.
    setTimeout(async () => {
      try {
        const scoreEl = _$("bhScore");
        if (!scoreEl) return;

        // Need auth + db + your health collection constant.
        // We try common names without breaking if yours differ.
        const auth =
          window.auth ||
          (window.firebase && window.firebase.auth && window.firebase.auth());
        const db = window.db;

        if (!auth || !db || !auth.currentUser) return;

        // Try to find the health collection name
        const col =
          window.COL_HEALTH ||
          window.COL_HEALTH_LOG ||
          window.COL_BUSINESS_HEALTH ||
          "business_health";

        const snap = await db
          .collection(col)
          .where("uid", "==", auth.currentUser.uid)
          .orderBy("createdAt", "desc")
          .limit(1)
          .get();

        if (!snap.empty) {
          const doc = snap.docs[0].data();
          if (typeof doc.score === "number") {
            scoreEl.textContent = doc.score + "/100";
          }
        }
      } catch (e) {
        // silent
      }
    }, 800);
  });
})();
/* ==============================
   BUSINESS HEALTH UI PATCH (SAFE)
   Paste at bottom of script.js
   Uses your HTML IDs: saveBhBtn, bhStock, bhCustomers, bhDebt, healthPill
   Does NOT touch loan/credit logic.
============================== */
(function () {
  const el = (id) => document.getElementById(id);

  function setHealthPill(score) {
    const pill = el("healthPill");
    if (!pill) return;

    pill.textContent = `Score: ${score}/100`;

    // Optional: quick color indicator (safe UI-only)
    if (score >= 75) {
      pill.style.background = "#16a34a";
      pill.style.color = "#fff";
    } else if (score >= 50) {
      pill.style.background = "#f59e0b";
      pill.style.color = "#fff";
    } else {
      pill.style.background = "#dc2626";
      pill.style.color = "#fff";
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saveBtn = el("saveBhBtn");
    if (!saveBtn) return;

    // When you click Save Today, update UI after your existing save logic runs
    saveBtn.addEventListener("click", () => {
      setTimeout(() => {
        try {
          if (typeof window.calcHealthScore !== "function") return;

          const stock = el("bhStock")?.value;
          const customers = el("bhCustomers")?.value;
          const debt = el("bhDebt")?.value;
          if (!stock || !customers || !debt) return;

          const score = window.calcHealthScore(stock, customers, debt);
          setHealthPill(score);
        } catch (e) {
          console.log("Health UI patch error:", e);
        }
      }, 300);
    });
  });
})();
/* ==========================================
   BUSINESS HEALTH: UI + LOAD LATEST (SAFE)
   Paste at bottom of script.js
   - Updates healthPill after Save Today
   - Loads latest saved health score on refresh
   Does NOT modify lending/credit/cashflow logic.
========================================== */
(function () {
  const el = (id) => document.getElementById(id);

  function setHealthPill(score) {
    const pill = el("healthPill");
    if (!pill) return;

    pill.textContent = `Score: ${score}/100`;

    // Optional visual indicator (UI only)
    if (score >= 75) {
      pill.style.background = "#16a34a";
      pill.style.color = "#fff";
    } else if (score >= 50) {
      pill.style.background = "#f59e0b";
      pill.style.color = "#fff";
    } else {
      pill.style.background = "#dc2626";
      pill.style.color = "#fff";
    }
  }

  async function loadLatestHealthScore() {
    try {
      const pill = el("healthPill");
      if (!pill) return;

      // Must have Firestore + auth available globally (your app already does)
      const dbRef = window.db;
      const authRef =
        window.auth ||
        (window.firebase && window.firebase.auth && window.firebase.auth());

      if (!dbRef || !authRef) return;

      const user =
        (authRef.currentUser ? authRef.currentUser : null) ||
        (typeof authRef.getCurrentUser === "function"
          ? await authRef.getCurrentUser()
          : null);

      // If auth.currentUser isn't ready yet, try again shortly
      const uid =
        (authRef.currentUser && authRef.currentUser.uid) || (user && user.uid);
      if (!uid) return;

      // Use your constant if present, else fallback
      const col =
        window.COL_HEALTH || window.COL_BUSINESS_HEALTH || "business_health";

      const snap = await dbRef
        .collection(col)
        .where("uid", "==", uid)
        .orderBy("createdAt", "desc")
        .limit(1)
        .get();

      if (!snap.empty) {
        const data = snap.docs[0].data();
        if (typeof data.score === "number") {
          setHealthPill(data.score);
        }
      }
    } catch (e) {
      // silent - we don't want to break anything
      console.log("loadLatestHealthScore error:", e);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const saveBtn = el("saveBhBtn");

    // Update pill after clicking Save Today (after your saveHealth runs)
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        setTimeout(() => {
          try {
            const stock = el("bhStock")?.value;
            const customers = el("bhCustomers")?.value;
            const debt = el("bhDebt")?.value;

            if (!stock || !customers || !debt) return;

            // Prefer your existing function if it's global
            if (typeof window.calcHealthScore === "function") {
              const score = window.calcHealthScore(stock, customers, debt);
              setHealthPill(score);
            }
          } catch (e) {
            console.log("Health save UI update error:", e);
          }
        }, 350);
      });
    }

    // Load latest score after page load (auth might not be ready instantly)
    setTimeout(loadLatestHealthScore, 800);
    setTimeout(loadLatestHealthScore, 2000);
  });
})();
document.addEventListener("DOMContentLoaded", () => {
  const btn = document.getElementById("saveBhBtn");
  if (!btn) return;

  btn.addEventListener("click", async () => {
    if (typeof saveHealth === "function") {
      const user = auth.currentUser;
      if (!user) return;
      await saveHealth(user.uid);
    }
  });
});
