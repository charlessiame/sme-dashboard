import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  updateDoc,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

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

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const appsTable = $("appsTable");
const logoutBtn = $("logoutBtn");
const backBtn = $("backBtn");

logoutBtn.onclick = async () => signOut(auth);
backBtn.onclick = () => (window.location.href = "./index.html");

const fmtZMW = (n) =>
  "ZMW " +
  Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });

async function isAdmin(uid) {
  const snap = await getDoc(doc(db, "admins", uid));
  return snap.exists() && snap.data()?.enabled === true;
}

function escapeHtml(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function loadApps() {
  appsTable.innerHTML = "";
  statusEl.textContent = "Loading applications…";

  const q = query(
    collection(db, "loanApplications"),
    orderBy("createdAt", "desc"),
    limit(200)
  );
  const snap = await getDocs(q);

  if (snap.empty) {
    statusEl.textContent = "No applications yet.";
    return;
  }

  snap.forEach((docSnap) => {
    const a = docSnap.data();
    const dt = a.createdAt?.toDate
      ? a.createdAt.toDate().toLocaleDateString()
      : "—";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${dt}</td>
      <td>${escapeHtml(a.email || a.uid || "")}</td>
      <td>${fmtZMW(a.amount)}</td>
      <td>${escapeHtml(a.purpose || "")}</td>
      <td><b>${escapeHtml((a.status || "pending").toUpperCase())}</b></td>
      <td>
        <button class="btn good" data-act="approve" data-id="${
          docSnap.id
        }">Approve</button>
        <button class="btn bad" data-act="reject" data-id="${
          docSnap.id
        }">Reject</button>
      </td>
    `;
    appsTable.appendChild(tr);
  });

  statusEl.textContent = "Admin Live ✅";
}

appsTable.onclick = async (e) => {
  const btn = e.target?.closest("button");
  if (!btn) return;

  const act = btn.getAttribute("data-act");
  const id = btn.getAttribute("data-id");
  if (!act || !id) return;

  btn.disabled = true;
  statusEl.textContent = "Updating…";

  try {
    await updateDoc(doc(db, "loanApplications", id), {
      status: act === "approve" ? "approved" : "rejected",
      decidedAt: serverTimestamp(),
      decidedBy: auth.currentUser?.uid || "",
    });
    await loadApps();
  } catch (err) {
    statusEl.textContent = err?.message || "Update failed";
    btn.disabled = false;
  }
};

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    statusEl.textContent = "Not logged in.";
    appsTable.innerHTML = "";
    return;
  }

  const ok = await isAdmin(user.uid);
  if (!ok) {
    statusEl.textContent = "Access denied (not admin).";
    appsTable.innerHTML = "";
    return;
  }

  await loadApps();
});
