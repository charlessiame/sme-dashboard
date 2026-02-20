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

const COL_ADMINS = "admins";
const COL_LOAN_REQ = "loan_requests";
const COL_LOANS = "loans";

const $ = (id) => document.getElementById(id);
const fmt = (n) => `ZMW ${Number(n || 0).toLocaleString()}`;

async function isAdmin(uid) {
  const snap = await db.collection(COL_ADMINS).doc(uid).get();
  return snap.exists;
}

async function loadRequests() {
  const snap = await db
    .collection(COL_LOAN_REQ)
    .orderBy("createdAt", "desc")
    .limit(50)
    .get();

  const rows = [];
  snap.forEach((doc) => rows.push({ id: doc.id, ...doc.data() }));

  $("body").innerHTML = rows
    .map((r) => {
      const dt = r.createdAt?.toDate ? r.createdAt.toDate() : null;
      const ds = dt ? dt.toLocaleString() : "—";
      return `
      <tr>
        <td>${ds}</td>
        <td>${r.uid || ""}</td>
        <td>${fmt(r.amount)}</td>
        <td>${r.purpose || ""}</td>
        <td>${Number(r.score || 0)}/100</td>
        <td>${r.status || "pending"}</td>
        <td>
          <button class="ok" data-approve="${r.id}">Approve</button>
          <button class="bad" data-reject="${r.id}">Reject</button>
        </td>
      </tr>
    `;
    })
    .join("");

  [...document.querySelectorAll("button[data-approve]")].forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-approve");
      const ref = db.collection(COL_LOAN_REQ).doc(id);
      const snap = await ref.get();
      if (!snap.exists) return;

      const d = snap.data();

      // Update request
      await ref.set(
        {
          status: "approved",
          approvedAt: firebase.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // Create loan record
      await db.collection(COL_LOANS).add({
        uid: d.uid,
        requestId: id,
        amount: d.amount,
        purpose: d.purpose,
        score: d.score,
        status: "active",
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });

      await loadRequests();
    });
  });

  [...document.querySelectorAll("button[data-reject]")].forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-reject");
      await db
        .collection(COL_LOAN_REQ)
        .doc(id)
        .set(
          {
            status: "rejected",
            rejectedAt: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      await loadRequests();
    });
  });
}

$("logoutBtn")?.addEventListener("click", async () => {
  await auth.signOut();
  location.href = "index.html";
});

auth.onAuthStateChanged(async (user) => {
  try {
    if (!user) {
      location.href = "index.html";
      return;
    }
    const ok = await isAdmin(user.uid);
    if (!ok) {
      $("adminInfo").textContent = "Access denied (not admin).";
      $("msg").textContent =
        "To make yourself admin: Firestore → collection 'admins' → doc ID = your UID → add field role='admin'.";
      return;
    }
    $("adminInfo").textContent = `Admin: ${user.email || user.uid}`;
    await loadRequests();
  } catch (e) {
    $("msg").textContent = e.message || "Admin error";
  }
});
