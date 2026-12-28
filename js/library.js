/* =====================================================
   SANTIANO BOOKS — LIBRARY.JS
===================================================== */

const API =
  window.SANTIANO_API ||
  "https://ent-books.onrender.com/api";

const SUPABASE_COVERS_URL =
  "https://zzgjyznobxsfktcaaple.supabase.co/storage/v1/object/public/covers";

/* Books currently shown on the page */
let libraryList = [];


/* ---------- login and user ---------- */

function getAuthToken() {
  return localStorage.getItem("santianoToken");
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("santianoUser") || "null");
  } catch {
    return null;
  }
}

function getCartKey() {
  const user = getUser();
  return user && user.id ? `santianoCart_${user.id}` : "santianoCart_guest";
}

function redirectToLogin() {
  localStorage.setItem("santianoLoginReturn", "library.html");
  window.location.href = "login.html";
}


/* ---------- helpers ---------- */

function pagesLabel(book) {
  const n = Number(book && book.pages);
  if (!Number.isInteger(n) || n < 1) return "";
  return `${n.toLocaleString("en-NG")} page${n === 1 ? "" : "s"}`;
}

function coverUrl(coverKey) {
  if (!coverKey) return "";

  const key = String(coverKey).trim();
  if (/^https?:\/\//i.test(key)) return key;

  const clean = key
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^api\/files\/(covers\/)?/i, "")
    .replace(/^(uploads\/)?covers\//i, "");

  return `${SUPABASE_COVERS_URL}/${clean.split("/").map(encodeURIComponent).join("/")}`;
}

function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c]
  );
}

function formatDate(date) {
  if (!date) return "";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}


/* ---------- toast ---------- */

let toastTimer = null;

function showToast(message) {
  let toast = document.getElementById("santianoToast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "santianoToast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.style.cssText = `
      position: fixed; left: 50%; bottom: 28px;
      transform: translate(-50%, 20px);
      max-width: min(90vw, 420px); padding: 12px 20px;
      border: 2px solid #1b1813; border-radius: 99px;
      background: #1f4d3a; color: #fffdf8;
      font-size: 14px; font-weight: 700; text-align: center;
      box-shadow: 4px 4px 0 #1b1813;
      opacity: 0; pointer-events: none;
      transition: opacity .25s, transform .25s; z-index: 9999;
    `;
    document.body.appendChild(toast);
  }

  toast.textContent = message;

  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translate(-50%, 0)";
  });

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translate(-50%, 20px)";
  }, 3500);
}


/* ---------- download ---------- */

async function downloadBook(book) {
  const token = getAuthToken();
  if (!token) {
    redirectToLogin();
    return;
  }

  const button = document.querySelector(`[data-download-book="${Number(book.id)}"]`);
  const originalText = button ? button.textContent : "";

  try {
    if (button) {
      button.disabled = true;
      button.textContent = "PREPARING...";
    }

    const response = await fetch(
      `${API}/library/${encodeURIComponent(book.id)}/download`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (response.status === 401) {
      localStorage.removeItem("santianoToken");
      localStorage.removeItem("santianoUser");
      redirectToLogin();
      return;
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Unable to prepare this book for download.");
    }

    if (!data.download_url) {
      throw new Error("The server did not provide a temporary download link.");
    }

    const page = new URL("download.html", window.location.href);
    page.searchParams.set("url", data.download_url);
    page.searchParams.set("title", data.title || book.title || "Your ENT Book");
    page.searchParams.set("author", data.author || book.author || "ENT Books");

    if (data.expires_at) {
      page.searchParams.set("expires_at", String(data.expires_at));
    }

    /* Same tab, so phones do not block it as a pop-up */
    window.location.href = page.href;

  } catch (error) {
    console.error("Santiano download error:", error);
    showToast(error.message || "Unable to download this book.");
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalText;
    }
  }
}


/* ---------- buy again ---------- */

async function startRepurchase(book) {
  const token = getAuthToken();
  if (!token) {
    redirectToLogin();
    return;
  }

  const button = document.querySelector(`[data-download-book="${Number(book.id)}"]`);

  try {
    if (button) {
      button.disabled = true;
      button.textContent = "PREPARING PAYMENT...";
    }

    const response = await fetch(`${API}/orders/draft`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ items: [{ book_id: Number(book.id), quantity: 1 }] })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Unable to create your new order.");
    }

    const orderId = Number(data.order && data.order.id);

    if (!Number.isInteger(orderId) || orderId <= 0) {
      throw new Error("The server did not return a valid order.");
    }

    /* Separate cart: the real cart is not touched */
    localStorage.setItem("santianoRepurchaseCart", JSON.stringify([{
      id: Number(book.id),
      title: book.title,
      author: book.author || "Santiano Books",
      description: book.description || "",
      category: book.category || "General",
      pages: Number(book.pages) || null,
      price_kobo: Number(book.price_kobo || 0),
      cover_key: book.cover_key || "",
      qty: 1
    }]));

    localStorage.setItem("santianoPendingOrder", JSON.stringify({
      ...data.order,
      id: orderId,
      total_kobo: Number(data.order.total_kobo || 0),
      currency: String(data.order.currency || "NGN").toUpperCase()
    }));

    localStorage.setItem("santianoRepurchase", "1");

    window.location.href = "checkout.html";

  } catch (error) {
    console.error("Santiano repurchase error:", error);
    showToast(error.message || "Unable to continue with payment.");

    if (button) {
      button.disabled = false;
      button.textContent = "DOWNLOAD AGAIN";
    }
  }
}


/* ---------- cards ---------- */

function openLibraryBook(id) {
  const book = libraryList.find(b => Number(b.id) === Number(id));
  if (!book) return;

  if (book.downloaded_at) {
    startRepurchase(book);
  } else {
    downloadBook(book);
  }
}

function libraryBookCard(book) {
  const cover = coverUrl(book.cover_key);
  const pages = pagesLabel(book);

  return `
    <article class="book-card">
      <div class="cover">
        ${cover
          ? `<img src="${escapeHTML(cover)}" alt="${escapeHTML(book.title)} cover">`
          : `<small>${escapeHTML(book.title)}</small>`}
      </div>
      <h3>${escapeHTML(book.title)}</h3>
      <div class="category">${escapeHTML(book.category || "General")}</div>
      ${pages ? `<small>${escapeHTML(pages)}</small>` : ""}
      <div class="library-date muted">Purchased: ${formatDate(book.purchased_at)}</div>
      <div class="ownership-status">✓ OWNED</div>
      <div class="book-actions">
        <button type="button" data-download-book="${Number(book.id)}"
          style="grid-column: 1 / -1"
          onclick="openLibraryBook(${Number(book.id)})">
          ${book.downloaded_at ? "DOWNLOAD AGAIN" : "DOWNLOAD"}
        </button>
      </div>
    </article>
  `;
}


/* ---------- load library ---------- */

async function loadLibrary() {
  const message = document.querySelector("[data-library-message]");
  const grid = document.querySelector("[data-library-grid]");
  if (!message || !grid) return;

  const token = getAuthToken();
  if (!token) {
    redirectToLogin();
    return;
  }

  message.textContent = "Loading your library...";

  try {
    const response = await fetch(`${API}/library`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem("santianoToken");
      localStorage.removeItem("santianoUser");
      redirectToLogin();
      return;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Unable to load your library.");
    }

    libraryList = Array.isArray(data.books) ? data.books : [];

    if (libraryList.length === 0) {
      message.innerHTML = `
        You haven't purchased any books yet.
        <a href="books.html" style="color:#b8893d;font-weight:700;">Explore books →</a>
      `;
      grid.innerHTML = "";
      return;
    }

    message.textContent =
      `${libraryList.length} book${libraryList.length === 1 ? "" : "s"} in your library.`;

    grid.innerHTML = libraryList.map(libraryBookCard).join("");

  } catch (error) {
    console.error("Santiano Library error:", error);
    message.textContent = error.message || "Unable to load your library.";
  }
}


/* ---------- logout ---------- */

function logout() {
  [
    "santianoToken",
    "santianoUser",
    "santianoPendingOrder",
    "santianoRepurchase",
    "santianoRepurchaseOriginalCart",
    "santianoRepurchaseCart"
  ].forEach(key => localStorage.removeItem(key));

  window.location.href = "login.html";
}


/* ---------- page start ---------- */

document.addEventListener("DOMContentLoaded", () => {
  let cart = [];

  try {
    cart = JSON.parse(localStorage.getItem(getCartKey()) || "[]");
    if (!Array.isArray(cart)) cart = [];
  } catch {
    cart = [];
  }

  const count = cart.reduce((total, item) => total + Number(item.qty || 0), 0);

  document.querySelectorAll("[data-cart-count]").forEach(el => {
    el.textContent = count;
  });

  loadLibrary();
});

/* Refresh the buttons when the user presses Back from the download page */
window.addEventListener("pageshow", event => {
  if (event.persisted) loadLibrary();
});
