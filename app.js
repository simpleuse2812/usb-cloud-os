const IS_LOCAL = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const SUPABASE_URL = "https://qwjhdrmkmsxritjfznzc.supabase.co";
const SUPABASE_KEY = "sb_publishable_lVR8ofjOetcdFBqQsYzWzA_-pw2Qm27";
const BUCKET = "usb-files";

let zIndexCounter = 10;
if (!IS_LOCAL) document.getElementById("shutdown-btn")?.remove();

setInterval(() => {
  const now = new Date();
  document.getElementById("clock").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}, 1000);

function openWindow(id) {
  const win = document.getElementById("win-" + id);
  win.classList.remove("hidden");
  win.style.zIndex = ++zIndexCounter;
  if (id === "explorer") loadFiles();
}

function closeWindow(id) {
  document.getElementById("win-" + id).classList.add("hidden");
  if (id === "runner") {
    // Stop playing media or running scripts immediately to free CPU/RAM
    document.getElementById("runner-body").innerHTML = "";
  }
}

function toggleMaximize(winId) {
  const win = document.getElementById(winId);
  win.classList.toggle("maximized");
  win.style.zIndex = ++zIndexCounter;
}

function startDrag(e, winId) {
  if (e.target.tagName === "BUTTON" || e.target.tagName === "A") return;
  const win = document.getElementById(winId);
  if (win.classList.contains("maximized")) return;
  win.style.zIndex = ++zIndexCounter;
  const offsetX = e.clientX - win.offsetLeft;
  const offsetY = e.clientY - win.offsetTop;

  function onMove(ev) {
    win.style.left = (ev.clientX - offsetX) + "px";
    win.style.top = Math.max(0, ev.clientY - offsetY) + "px";
  }
  function onUp() {
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("mouseup", onUp);
  }
  document.addEventListener("mousemove", onMove);
  document.addEventListener("mouseup", onUp);
}

const sbHeaders = (extra = {}) => ({
  "apikey": SUPABASE_KEY,
  ...(SUPABASE_KEY.startsWith("eyJ") ? { "Authorization": `Bearer ${SUPABASE_KEY}` } : {}),
  ...extra
});

function getFileUrl(filename) {
  const encoded = encodeURIComponent(filename);
  return IS_LOCAL
    ? `/storage/${encoded}?t=${Date.now()}`
    : `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${encoded}?t=${Date.now()}`;
}

async function loadFiles() {
  const list = document.getElementById("file-list");
  let files = [];

  try {
    if (IS_LOCAL) {
      const res = await fetch("/api/files");
      const data = await res.json();
      document.getElementById("mode-badge").textContent = `● USB (${data.sync || "Offline"})`;
      files = data.files || [];
    } else {
      document.getElementById("mode-badge").textContent = "☁ Cloud Remote Mode";
      const res = await fetch(`${SUPABASE_URL}/rest/v1/usb_files?is_deleted=eq.false&select=*`, {
        headers: sbHeaders()
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
      files = data;
    }
  } catch (err) {
    list.innerHTML = `<p style="color:#f87171">Sync Error: ${err.message}</p>`;
    return;
  }

  if (!files.length) {
    list.innerHTML = "<p style='color:#94a3b8'>Storage is empty. Upload or save a file.</p>";
    return;
  }

  list.innerHTML = files.map(f => {
    const safeName = encodeURIComponent(f.name);
    return `
      <div class="file-row">
        <span>📄 ${f.name} <small style="color:#64748b">(${(f.size / 1024).toFixed(1)} KB)</small></span>
        <div class="file-actions">
          <button class="btn run" onclick="runFile(decodeURIComponent('${safeName}'))">▶ Run</button>
          <button class="btn" onclick="openInEditor(decodeURIComponent('${safeName}'))">Edit</button>
          <button class="btn" onclick="deleteFile(decodeURIComponent('${safeName}'))">Delete</button>
        </div>
      </div>
    `;
  }).join("");
}

async function runFile(filename) {
  const ext = filename.split(".").pop().toLowerCase();
  const url = getFileUrl(filename);
  const body = document.getElementById("runner-body");
  const title = document.getElementById("runner-title");
  const dl = document.getElementById("runner-download");

  title.textContent = `▶ ${filename}`;
  dl.href = url;
  dl.download = filename;
  body.innerHTML = "<p style='color:#94a3b8'>Loading...</p>";
  openWindow("runner");

  if (["html", "htm"].includes(ext)) {
    const iframe = document.createElement("iframe");
    if (IS_LOCAL) {
      iframe.src = url;
    } else {
      const res = await fetch(url);
      iframe.srcdoc = await res.text();
    }
    body.innerHTML = "";
    body.appendChild(iframe);
  } else if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) {
    body.innerHTML = `<img src="${url}" alt="${filename}" />`;
  } else if (["mp4", "webm", "ogg"].includes(ext)) {
    body.innerHTML = `<video src="${url}" controls autoplay></video>`;
  } else if (["mp3", "wav", "m4a"].includes(ext)) {
    body.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
  } else if (ext === "pdf") {
    body.innerHTML = `<iframe src="${url}"></iframe>`;
  } else {
    const safeName = encodeURIComponent(filename);
    body.innerHTML = `
      <div class="runner-fallback">
        <p>No built-in preview for <strong>.${ext}</strong> files.</p>
        <div>
          <button class="btn primary" onclick="openInEditor(decodeURIComponent('${safeName}'))">Open in Editor</button>
          <a class="btn" href="${url}" download="${filename}">Download File</a>
        </div>
      </div>
    `;
  }
}

async function uploadFile(event) {
  const file = event.target.files[0];
  if (!file) return;

  if (IS_LOCAL) {
    await fetch("/api/upload", { method: "POST", headers: { "X-Filename": file.name }, body: file });
  } else {
    const encoded = encodeURIComponent(file.name);
    await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encoded}`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": file.type || "application/octet-stream", "x-upsert": "true" }),
      body: file
    });
    await fetch(`${SUPABASE_URL}/rest/v1/usb_files?on_conflict=name`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates" }),
      body: JSON.stringify([{ name: file.name, size: file.size, updated_at: Math.floor(Date.now() / 1000), is_deleted: false }])
    });
  }
  event.target.value = "";
  loadFiles();
}

async function openInEditor(filename) {
  let content = "";
  if (IS_LOCAL) {
    const res = await fetch(`/api/read?name=${encodeURIComponent(filename)}`);
    const data = await res.json();
    content = data.content;
  } else {
    const res = await fetch(getFileUrl(filename));
    content = await res.text();
  }
  document.getElementById("editor-filename").value = filename;
  document.getElementById("editor-content").value = content;
  openWindow("editor");
}

async function saveEditorFile() {
  const name = document.getElementById("editor-filename").value.trim() || "untitled.txt";
  const content = document.getElementById("editor-content").value;

  if (IS_LOCAL) {
    await fetch("/api/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, content })
    });
  } else {
    const blob = new Blob([content], { type: "text/plain" });
    const encoded = encodeURIComponent(name);
    await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encoded}`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "text/plain", "x-upsert": "true" }),
      body: blob
    });
    await fetch(`${SUPABASE_URL}/rest/v1/usb_files?on_conflict=name`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates" }),
      body: JSON.stringify([{ name, size: blob.size, updated_at: Math.floor(Date.now() / 1000), is_deleted: false }])
    });
  }
  loadFiles();
  alert("Saved " + name + "!");
}

async function deleteFile(filename) {
  if (IS_LOCAL) {
    await fetch(`/api/delete?name=${encodeURIComponent(filename)}`, { method: "DELETE" });
  } else {
    const encoded = encodeURIComponent(filename);
    await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encoded}`, { method: "DELETE", headers: sbHeaders() });
    await fetch(`${SUPABASE_URL}/rest/v1/usb_files?on_conflict=name`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates" }),
      body: JSON.stringify([{ name: filename, size: 0, updated_at: Math.floor(Date.now() / 1000), is_deleted: true }])
    });
  }
  loadFiles();
}

async function shutdownOS() {
  await fetch("/api/shutdown");
  window.close();
}

loadFiles();
