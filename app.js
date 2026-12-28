const navigation = document.querySelector('#windows');
const terminal = document.querySelector('#terminal');
const placeholder = document.querySelector('#placeholder');
const selection = document.querySelector('#selection');
const reconnect = document.querySelector('#reconnect');
const status = document.querySelector('#status');
const imageFile = document.querySelector('#image-file');
const uploadStatus = document.querySelector('#upload-status');
const uploadResults = document.querySelector('#upload-results');
const dropOverlay = document.querySelector('#drop-overlay');
const sessionStatus = document.querySelector('#session-status');
const sessionDialog = document.querySelector('#session-dialog');
const deleteDialog = document.querySelector('#delete-dialog');
const previewDialog = document.querySelector('#preview-dialog');
const previewImage = document.querySelector('#preview-image');
const previewError = document.querySelector('#preview-error');
const emptyHistory = document.querySelector('#empty-history');
const scratchpadKey = 'tmux-browser-scratchpad';
const scratchpadTtl = 24 * 60 * 60 * 1000;
let uploadQueue = Promise.resolve();
let active = null;
let previous = '';
let workspace = null;
let currentFolder = '';
let deleteTarget = null;
let refreshTimer;
let refreshVersion = 0;
document.querySelector('#host').textContent = location.hostname;

function openWindow(entry) {
  active = entry;
  selection.textContent = `${entry.name} / ${entry.index} ${entry.title}`;
  const params = new URLSearchParams([['arg', entry.session], ['arg', entry.window]]);
  terminal.src = `/terminal/?${params}`;
  terminal.hidden = false;
  placeholder.hidden = true;
  reconnect.hidden = false;
  for (const button of navigation.querySelectorAll('[data-target]')) {
    button.setAttribute('aria-pressed', String(button.dataset.target === `${entry.session}:${entry.window}`));
  }
}

function render(windows) {
  const groups = new Map();
  for (const entry of windows) {
    if (!groups.has(entry.session)) groups.set(entry.session, []);
    groups.get(entry.session).push(entry);
  }
  const content = document.createDocumentFragment();
  for (const entries of groups.values()) {
    const group = document.createElement('div');
    group.className = 'session-heading';
    const heading = document.createElement('h2');
    heading.textContent = entries[0].name;
    group.append(heading);
    if (workspace?.delete) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', `Delete session ${entries[0].name}`);
      remove.addEventListener('click', () => {
        deleteTarget = entries[0];
        document.querySelector('#delete-warning').textContent = `Deleting “${deleteTarget.name}” stops processes in windows that belong only to this session. This cannot be undone.`;
        document.querySelector('#delete-error').textContent = '';
        deleteDialog.showModal();
      });
      group.append(remove);
    }
    content.append(group);
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.target = `${entry.session}:${entry.window}`;
      button.textContent = `${entry.index}  ${entry.title}`;
      button.setAttribute('aria-pressed', String(active?.session === entry.session && active.window === entry.window));
      button.addEventListener('click', () => openWindow(entry));
      content.append(button);
    }
  }
  navigation.replaceChildren(content);
}

async function refresh(openSession) {
  clearTimeout(refreshTimer);
  const version = ++refreshVersion;
  try {
    const response = await fetch('/api/windows', {cache: 'no-store'});
    if (!response.ok) throw new Error();
    const windows = await response.json();
    if (version !== refreshVersion) return;
    if (active && !windows.some((entry) => entry.session === active.session && entry.window === active.window)) {
      active = null;
      terminal.removeAttribute('src');
      terminal.hidden = true;
      placeholder.hidden = false;
      reconnect.hidden = true;
      selection.textContent = 'No window open';
    }
    const current = JSON.stringify(windows);
    if (current !== previous) {
      render(windows);
      previous = current;
    }
    status.textContent = windows.length ? `${windows.length} ${windows.length === 1 ? 'window' : 'windows'}` : 'No running windows';
    if (openSession) {
      const entry = windows.find((item) => item.session === openSession);
      if (entry) openWindow(entry);
      else reportSession('The new session exited immediately. Check its starting directory and login shell.');
    }
  } catch {
    if (version === refreshVersion) status.textContent = 'Window list unavailable';
  } finally {
    if (version === refreshVersion) refreshTimer = setTimeout(refresh, 3500);
  }
}

async function loadWorkspace() {
  const response = await fetch('/api/workspace');
  if (!response.ok) throw new Error('Directory list unavailable.');
  workspace = await response.json();
  previous = '';
}

function reportSession(message) {
  sessionStatus.textContent = message;
  sessionStatus.hidden = !message;
}

function showFolder(folder) {
  currentFolder = folder;
  document.querySelector('#current-folder').textContent = folder;
  document.querySelector('#folder-up').disabled = folder === workspace.root;
  document.querySelector('#save-session').disabled = !workspace.directories.includes(folder);
  const prefix = `${folder}/`;
  const children = new Set(workspace.directories.filter((path) => path.startsWith(prefix))
    .map((path) => path.slice(prefix.length).split('/')[0]));
  const folders = document.querySelector('#folders');
  folders.replaceChildren();
  for (const child of children) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${child}/`;
    button.addEventListener('click', () => showFolder(`${prefix}${child}`));
    folders.append(button);
  }
  if (!children.size) folders.textContent = 'No allowed subdirectories';
}

async function changeSession(request) {
  const response = await fetch('/api/sessions', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(request),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The action failed.');
  return result;
}

document.querySelector('#create-session').addEventListener('click', async () => {
  reportSession('');
  try {
    if (!workspace) await loadWorkspace();
    if (sessionDialog.open) return;
    document.querySelector('#session-form').reset();
    document.querySelector('#create-error').textContent = '';
    showFolder(workspace.root);
    sessionDialog.showModal();
  } catch {
    reportSession('Directory list unavailable.');
  }
});
document.querySelector('#folder-up').addEventListener('click', () => showFolder(currentFolder.slice(0, currentFolder.lastIndexOf('/'))));
document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

function bindSessionForm(dialog, submit, error, request, done) {
  const form = dialog.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.inert || submit.disabled) return;
    form.inert = true;
    dialog.setAttribute('aria-busy', 'true');
    error.textContent = '';
    try {
      const result = await changeSession(request());
      dialog.close();
      done(result);
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      form.inert = false;
      dialog.removeAttribute('aria-busy');
    }
  });
  dialog.addEventListener('cancel', (event) => { if (form.inert) event.preventDefault(); });
}

bindSessionForm(sessionDialog, document.querySelector('#save-session'), document.querySelector('#create-error'),
  () => ({action: 'create', name: document.querySelector('#session-name').value, directory: currentFolder}),
  ({session}) => { reportSession('Session created.'); refresh(session); });
bindSessionForm(deleteDialog, document.querySelector('#confirm-delete'), document.querySelector('#delete-error'),
  () => ({action: 'delete', session: deleteTarget.session, name: deleteTarget.name, confirmed: true}),
  () => { reportSession('Session deleted.'); refresh(); });

reconnect.addEventListener('click', () => { if (active) openWindow(active); });

function queueImages(files, destination = null) {
  const selectedFiles = Array.from(files);
  if (!selectedFiles.length) return;
  uploadQueue = uploadQueue.then(async () => {
    const uploaded = [];
    let failure = '';
    for (const file of selectedFiles) {
      try {
        uploaded.push(await uploadImage(file));
      } catch (error) {
        failure = error.message || 'Upload failed.';
      }
    }
    if (uploaded.length) {
      for (const entry of uploaded) addScratchpadEntry(entry);
      saveScratchpad();
      if (destination && pastePaths(destination, uploaded)) {
        uploadStatus.textContent = 'Image path pasted. Check your input before sending.';
      } else {
        uploadStatus.textContent = destination
          ? 'The terminal is not ready. The image path is in the Scratchpad.'
          : 'Saved to the Scratchpad. You can copy the path later.';
      }
    }
    if (failure) uploadStatus.textContent = failure;
  });
}

async function uploadImage(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Images must be between 1 byte and 10 MiB.');
  const name = file.name || 'Image';
  uploadStatus.textContent = `Uploading ${name}…`;
  const response = await fetch('/api/images', {
    method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: file,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !validImagePath(result.path)) throw new Error(result.error || 'Upload failed.');
  return {name, path: result.path, expires: Date.now() + scratchpadTtl};
}

function validImagePath(path) {
  return typeof path === 'string' && /^\/opt\/tmux-browser\/scratchpad\/[a-f0-9]{32}\.(png|jpg|webp|gif)$/.test(path);
}

function pastePaths(destination, entries) {
  if (terminal.hidden || terminal.contentDocument !== destination) return false;
  const input = destination.querySelector('.xterm-helper-textarea');
  const frame = destination.defaultView;
  if (!input || !frame) return false;
  try {
    const clipboard = new frame.DataTransfer();
    clipboard.setData('text/plain', ` ${entries.map((entry) => entry.path).join(' ')} `);
    input.focus();
    return !input.dispatchEvent(new frame.ClipboardEvent('paste', {
      clipboardData: clipboard, bubbles: true, cancelable: true,
    }));
  } catch {
    return false;
  }
}

function addScratchpadEntry(entry) {
  const item = document.createElement('div');
  item.entry = entry;
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'file-preview';
  name.textContent = entry.name;
  name.addEventListener('click', () => {
    document.querySelector('#preview-title').textContent = entry.name;
    previewImage.alt = entry.name;
    previewImage.hidden = true;
    previewError.hidden = true;
    previewDialog.showModal();
    previewImage.src = `/api/images/${entry.path.split('/').pop()}`;
  });
  const time = document.createElement('time');
  const created = new Date(entry.expires - scratchpadTtl);
  time.dateTime = created.toISOString();
  time.textContent = created.toLocaleString(undefined, {dateStyle: 'short', timeStyle: 'short'});
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy path';
  copy.setAttribute('aria-label', `Copy path: ${entry.name}`);
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(entry.path);
      uploadStatus.textContent = 'Path copied. Paste it into your chat.';
    } catch {
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = entry.path;
      item.querySelector('input')?.remove();
      item.append(field);
      field.select();
      uploadStatus.textContent = 'Path selected. Press Ctrl+C or Cmd+C to copy it.';
    }
  });
  item.append(name, time, copy);
  uploadResults.prepend(item);
  emptyHistory.hidden = true;
}

function saveScratchpad() {
  for (const item of Array.from(uploadResults.children)) {
    if (item.entry.expires <= Date.now()) item.remove();
  }
  emptyHistory.hidden = uploadResults.children.length > 0;
  try {
    localStorage.setItem(scratchpadKey, JSON.stringify(Array.from(uploadResults.children, (item) => item.entry)));
  } catch {
  }
}

function restoreScratchpad() {
  try {
    const entries = JSON.parse(localStorage.getItem(scratchpadKey) || '[]');
    for (const entry of entries.reverse()) {
      if (entry && typeof entry.name === 'string' && validImagePath(entry.path) && Number.isFinite(entry.expires)
          && entry.expires > Date.now() && entry.expires <= Date.now() + scratchpadTtl) {
        addScratchpadEntry(entry);
      }
    }
  } catch {
  }
}

function enableDrop(target, destination = null) {
  const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
  for (const type of ['dragenter', 'dragover']) {
    target.addEventListener(type, (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      dropOverlay.textContent = destination ? 'Paste image path into terminal' : 'Save image to Scratchpad';
      dropOverlay.hidden = false;
    }, true);
  }
  target.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) dropOverlay.hidden = true;
  }, true);
  target.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dropOverlay.hidden = true;
    queueImages(event.dataTransfer.files, destination);
  }, true);
}

document.querySelector('#choose-image').addEventListener('click', () => imageFile.click());
imageFile.addEventListener('change', () => {
  queueImages(imageFile.files);
  imageFile.value = '';
});
enableDrop(document);
terminal.addEventListener('load', () => {
  if (terminal.contentDocument) enableDrop(terminal.contentDocument, terminal.contentDocument);
});
restoreScratchpad();
previewImage.addEventListener('load', () => { previewImage.hidden = false; });
previewImage.addEventListener('error', () => { if (previewDialog.open) previewError.hidden = false; });
previewDialog.addEventListener('close', () => { previewImage.removeAttribute('src'); });
setInterval(saveScratchpad, 60000);
loadWorkspace().catch(() => {}).finally(() => refresh());
