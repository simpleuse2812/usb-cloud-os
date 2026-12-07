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
}

function startDrag(e, winId) {
  const win = document.getElementById(winId);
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
  "Authorization": `Bearer ${SUPABASE_KEY}`,
  ...extra
});

async function loadFiles() {
  const list = document.getElementById("file-list");
  let files = [];

  if (IS_LOCAL) {
    const res = await fetch("/api/files");
    const data = await res.json();
    document.getElementById("mode-badge").textContent = `● USB (${data.sync})`;
    files = data.files;
  } else {
    document.getElementById("mode-badge").textContent = "☁ Cloud Remote Mode";
    const res = await fetch(`${SUPABASE_URL}/rest/v1/usb_files?is_deleted=eq.false&select=*`, { headers: sbHeaders() });
    files = await res.json();
  }

  if (!files.length) {
    list.innerHTML = "<p style='color:#94a3b8'>Storage is empty. Upload or save a file.</p>";
    return;
  }

  list.innerHTML = files.map(f => `
    <div class="file-row">
      <span>📄 ${f.name} <small style="color:#64748b">(${(f.size / 1024).toFixed(1)} KB)</small></span>
      <div class="file-actions">
        <button class="btn" onclick="openInEditor('${f.name}')">Edit</button>
        <button class="btn" onclick="deleteFile('${f.name}')">Delete</button>
      </div>
    </div>
  `).join("");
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
  loadFiles();
}

async function openInEditor(filename) {
  let content = "";
  if (IS_LOCAL) {
    const res = await fetch(`/api/read?name=${encodeURIComponent(filename)}`);
    const data = await res.json();
    content = data.content;
  } else {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${encodeURIComponent(filename)}?t=${Date.now()}`);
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
