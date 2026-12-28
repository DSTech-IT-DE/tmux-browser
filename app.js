const navigation = document.querySelector('#windows');
const terminal = document.querySelector('#terminal');
const placeholder = document.querySelector('#placeholder');
const selection = document.querySelector('#selection');
const reconnect = document.querySelector('#reconnect');
const status = document.querySelector('#status');
const uploadFileInput = document.querySelector('#upload-file');
const uploadStatus = document.querySelector('#upload-status');
const uploadResults = document.querySelector('#upload-results');
const dropOverlay = document.querySelector('#drop-overlay');
const sessionStatus = document.querySelector('#session-status');
const sessionDialog = document.querySelector('#session-dialog');
const deleteDialog = document.querySelector('#delete-dialog');
const previewDialog = document.querySelector('#preview-dialog');
const previewImage = document.querySelector('#preview-image');
const previewError = document.querySelector('#preview-error');
const previewLoading = document.querySelector('#preview-loading');
const previewText = document.querySelector('#preview-text');
const previewFrame = document.querySelector('#preview-frame');
const previewTabLink = document.querySelector('#preview-tab-link');
const emptyHistory = document.querySelector('#empty-history');
const scratchpadKey = 'tmux-browser-scratchpad';
const scratchpadTtl = 24 * 60 * 60 * 1000;
const imageExtensions = new Set(['png', 'jpg', 'webp', 'gif']);
const fileExtensions = new Set([...imageExtensions, 'pdf', 'html', 'md', 'txt', 'csv', 'tsv', 'log', 'json', 'yaml', 'yml']);
const scratchpadPrefix = '/opt/tmux-browser/scratchpad/';
const scratchpadPath = /\/opt\/tmux-browser\/scratchpad\/[a-f0-9]{32}\.[a-z]+(?![a-zA-Z0-9_/-])/g;
let previewRequest;
let uploadQueue = Promise.resolve();
let active = null;
let previous = '';
let workspace = null;
let currentFolder = '';
let deleteTarget = null;
let refreshTimer;
let refreshVersion = 0;
const german = {
  'Sessions': 'Sitzungen', 'Files': 'Dateien', 'LAN / VPN workspace': 'Arbeitsbereich im LAN / VPN',
  'Loading sessions…': 'Sitzungen werden geladen…', 'New session': 'Neue Sitzung',
  'Workspace': 'Arbeitsbereich', 'No window open': 'Kein Fenster geöffnet', 'Reconnect': 'Neu verbinden',
  'Select a window in the sidebar.': 'Wähle ein Fenster in der Seitenleiste.',
  'Temporary files for your sessions.': 'Temporäre Dateien für deine Sitzungen.',
  'Upload file': 'Datei hochladen', 'File History': 'Dateiverlauf', 'No files yet': 'Noch keine Dateien',
  'Drop here to save. Drop into the terminal to paste the path.': 'Hier ablegen zum Speichern. Im Terminal ablegen zum Einfügen des Pfads.',
  'Name': 'Name', 'Starting directory': 'Startordner', 'Up': 'Eine Ebene höher', 'Latest': 'Zuletzt',
  'Cancel': 'Abbrechen', 'Create session': 'Sitzung erstellen', 'Delete this session?': 'Diese Sitzung löschen?',
  'Delete session': 'Sitzung löschen', 'File preview': 'Dateivorschau',
  'This preview is no longer available.': 'Diese Vorschau ist nicht mehr verfügbar.',
  'Loading preview…': 'Vorschau wird geladen…', 'Open in a new tab': 'In neuem Tab öffnen', 'Close': 'Schließen',
  'Sessions and windows': 'Sitzungen und Fenster', 'Subdirectories': 'Unterordner',
  'tmux terminal': 'tmux-Terminal', 'Document preview': 'Dokumentvorschau', 'Drop files here': 'Dateien hier ablegen',
  'No running windows': 'Keine laufenden Fenster', 'Window list unavailable': 'Fensterliste nicht verfügbar',
  '1 window': '1 Fenster', '{count} windows': '{count} Fenster', 'Window {index}': 'Fenster {index}',
  'Delete session {name}': 'Sitzung {name} löschen',
  'Deleting “{name}” stops processes in windows that belong only to this session. This cannot be undone.': 'Wenn du „{name}“ löschst, enden die Prozesse in Fenstern, die nur zu dieser Sitzung gehören. Das lässt sich nicht rückgängig machen.',
  'The new session exited immediately. Check its starting directory and login shell.': 'Die neue Sitzung wurde sofort beendet. Prüfe den Startordner und die Login-Shell.',
  'Directory list unavailable.': 'Ordnerliste nicht verfügbar.', 'No allowed subdirectories': 'Keine erlaubten Unterordner',
  'The action failed.': 'Die Aktion ist fehlgeschlagen.', 'Session created.': 'Sitzung erstellt.', 'Session deleted.': 'Sitzung gelöscht.',
  'Upload failed.': 'Upload fehlgeschlagen.', 'File paths pasted. Check your input before sending.': 'Dateipfade eingefügt. Prüfe die Eingabe vor dem Senden.',
  'The terminal is not ready. The file paths are in the Scratchpad.': 'Das Terminal ist nicht bereit. Die Dateipfade stehen im Scratchpad.',
  'Saved to the Scratchpad. You can copy the path later.': 'Im Scratchpad gespeichert. Du kannst den Pfad später kopieren.',
  'Files must be between 1 byte and 10 MiB.': 'Dateien müssen zwischen 1 Byte und 10 MiB groß sein.',
  'Unsupported file type: {name}': 'Nicht unterstützter Dateityp: {name}', 'Uploading {name}…': '{name} wird hochgeladen…',
  '[Preview truncated]': '[Vorschau gekürzt]', 'Copy path': 'Pfad kopieren', 'Copy path: {name}': 'Pfad kopieren: {name}',
  'Path copied. Paste it into your chat.': 'Pfad kopiert. Du kannst ihn in den Chat einfügen.',
  'Path selected. Press Ctrl+C or Cmd+C to copy it.': 'Pfad markiert. Drücke Strg+C oder Cmd+C zum Kopieren.',
  'Paste file paths into terminal': 'Dateipfade ins Terminal einfügen', 'Save files to Scratchpad': 'Dateien im Scratchpad speichern',
  'Upload not allowed.': 'Upload nicht erlaubt.', 'The file could not be saved.': 'Die Datei konnte nicht gespeichert werden.',
  'The Scratchpad is full.': 'Das Scratchpad ist voll.', 'Action not allowed.': 'Aktion nicht erlaubt.',
  'Unsupported file or content. Use an image, PDF, or supported UTF-8 text file.': 'Datei oder Inhalt nicht unterstützt. Verwende ein Bild, PDF oder eine unterstützte UTF-8-Textdatei.',
  'Invalid request.': 'Ungültige Anfrage.', 'Unknown action.': 'Unbekannte Aktion.',
  'tmux could not complete the action.': 'tmux konnte die Aktion nicht abschließen.',
  'Use up to 64 characters: letters A to Z, digits, spaces, hyphens, and underscores.': 'Verwende bis zu 64 Zeichen: Buchstaben A bis Z, Ziffern, Leerzeichen, Bindestriche und Unterstriche.',
  'This directory is not allowed.': 'Dieser Ordner ist nicht erlaubt.', 'A session with this name already exists.': 'Es gibt bereits eine Sitzung mit diesem Namen.',
  'Session deletion is disabled.': 'Das Löschen von Sitzungen ist deaktiviert.',
  'Explicit confirmation is required.': 'Eine ausdrückliche Bestätigung ist erforderlich.',
  'The session no longer exists or was renamed.': 'Die Sitzung existiert nicht mehr oder wurde umbenannt.',
};
const languageKey = 'tmux-browser-language';
const languageButton = document.querySelector('#language');
const translatedNodes = new WeakMap();
const windowDescription = document.querySelector('#window-description');
let language = (navigator.languages || [navigator.language]).map((locale) => locale?.split('-')[0].toLowerCase())
  .find((locale) => locale === 'de' || locale === 'en') || 'en';
try {
  const saved = localStorage.getItem(languageKey);
  if (saved === 'de' || saved === 'en') language = saved;
} catch {}

function translate(message, values = {}) {
  const template = language === 'de' && Object.hasOwn(german, message) ? german[message] : message;
  return template.replace(/\{(\w+)\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token);
}

function localized(node, message, values, attribute = 'textContent') {
  if (!translatedNodes.has(node)) translatedNodes.set(node, new Map());
  translatedNodes.get(node).set(attribute, {message, values});
  node.classList.add('localized');
  if (attribute === 'textContent') node.textContent = translate(message, values);
  else node.setAttribute(attribute, translate(message, values));
}

function updateLanguage() {
  document.documentElement.lang = language;
  languageButton.lang = language === 'de' ? 'en' : 'de';
  const next = language === 'de' ? 'Switch to English' : 'Auf Deutsch wechseln';
  languageButton.setAttribute('aria-label', next);
  languageButton.title = next;
  document.querySelector('#language-code').textContent = language.toUpperCase();
  for (const node of document.querySelectorAll('.localized')) {
    for (const [attribute, {message, values}] of translatedNodes.get(node)) localized(node, message, values, attribute);
  }
  for (const time of uploadResults.querySelectorAll('time')) formatHistoryTime(time);
}

for (const node of document.querySelectorAll('#toggle-sessions, #toggle-files, .host small, #sessions-title, #status, #create-session span:last-child, .breadcrumb span:first-child, #selection, #reconnect, #placeholder, .scratchpad-intro, #choose-file, #upload-status, .scratchpad h3, #empty-history, dialog h2, dialog label, #session-form > p:first-of-type, #folder-up, [data-close], #save-session, #confirm-delete, #preview-error, #preview-loading, #preview-tab-link, #drop-overlay')) {
  localized(node, node.textContent.trim());
}
for (const node of document.querySelectorAll('#windows, #folders, #terminal, #preview-frame')) {
  const attribute = node.tagName === 'IFRAME' ? 'title' : 'aria-label';
  localized(node, node.getAttribute(attribute), undefined, attribute);
}
languageButton.addEventListener('click', () => {
  language = language === 'de' ? 'en' : 'de';
  try { localStorage.setItem(languageKey, language); } catch {}
  updateLanguage();
});
const sessionsButton = document.querySelector('#toggle-sessions');
const filesButton = document.querySelector('#toggle-files');
const compactFiles = matchMedia('(max-width: 1020px)');
const compactSessions = matchMedia('(max-width: 680px)');

function showPanel(button, expanded) {
  button.setAttribute('aria-expanded', String(expanded));
  const isFiles = button === filesButton;
  document.body.classList.toggle(isFiles ? 'files-hidden' : 'sessions-open', isFiles ? !expanded : expanded);
}

for (const button of [sessionsButton, filesButton]) {
  button.addEventListener('click', () => {
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    showPanel(button, expanded);
    if (expanded && compactSessions.matches) showPanel(button === filesButton ? sessionsButton : filesButton, false);
  });
}
showPanel(filesButton, !compactFiles.matches);
compactFiles.addEventListener('change', (event) => showPanel(filesButton, !event.matches));
compactSessions.addEventListener('change', () => showPanel(sessionsButton, false));
updateLanguage();
document.querySelector('#host').textContent = location.hostname;

function openWindow(entry) {
  active = entry;
  translatedNodes.get(selection).delete('textContent');
  selection.textContent = entry.name;
  localized(windowDescription, 'Window {index}', {index: `${entry.index} · ${entry.title}`});
  windowDescription.hidden = false;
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
      localized(remove, 'Delete session {name}', {name: entries[0].name}, 'aria-label');
      remove.addEventListener('click', () => {
        deleteTarget = entries[0];
        localized(document.querySelector('#delete-warning'), 'Deleting “{name}” stops processes in windows that belong only to this session. This cannot be undone.', {name: deleteTarget.name});
        localized(document.querySelector('#delete-error'), '');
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
      button.addEventListener('click', () => {
        openWindow(entry);
        if (compactSessions.matches) {
          showPanel(sessionsButton, false);
          terminal.focus();
        }
      });
      content.append(button);
    }
  }
  navigation.replaceChildren(content);
  const count = document.querySelector('#session-count');
  count.textContent = groups.size;
  count.hidden = false;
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
      localized(selection, 'No window open');
      windowDescription.hidden = true;
    }
    const current = JSON.stringify(windows);
    if (current !== previous) {
      render(windows);
      previous = current;
    }
    localized(status, windows.length === 1 ? '1 window' : windows.length ? '{count} windows' : 'No running windows', {count: windows.length});
    if (openSession) {
      const entry = windows.find((item) => item.session === openSession);
      if (entry) openWindow(entry);
      else reportSession('The new session exited immediately. Check its starting directory and login shell.');
    }
  } catch {
    if (version === refreshVersion) localized(status, 'Window list unavailable');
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
  localized(sessionStatus, message);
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
  translatedNodes.get(folders).delete('textContent');
  folders.replaceChildren();
  for (const child of children) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${child}/`;
    button.addEventListener('click', () => showFolder(`${prefix}${child}`));
    folders.append(button);
  }
  if (!children.size) localized(folders, 'No allowed subdirectories');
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
    localized(document.querySelector('#create-error'), '');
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
    localized(error, '');
    try {
      const result = await changeSession(request());
      dialog.close();
      done(result);
    } catch (failure) {
      localized(error, failure instanceof TypeError ? 'The action failed.' : failure.message);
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

function queueFiles(files, destination = null) {
  const selectedFiles = Array.from(files);
  if (!selectedFiles.length) return;
  uploadQueue = uploadQueue.then(async () => {
    const uploaded = [];
    let failure;
    for (const file of selectedFiles) {
      try {
        uploaded.push(await uploadFile(file));
      } catch (error) {
        failure = error instanceof TypeError ? new Error('Upload failed.') : error;
      }
    }
    if (uploaded.length) {
      for (const entry of uploaded) addScratchpadEntry(entry);
      saveScratchpad();
      if (destination && pastePaths(destination, uploaded)) {
        localized(uploadStatus, 'File paths pasted. Check your input before sending.');
      } else {
        localized(uploadStatus, destination
          ? 'The terminal is not ready. The file paths are in the Scratchpad.'
          : 'Saved to the Scratchpad. You can copy the path later.');
      }
    }
    if (failure) localized(uploadStatus, failure.message || 'Upload failed.', failure.values);
  });
}

async function uploadFile(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Files must be between 1 byte and 10 MiB.');
  const name = file.name;
  const suffix = name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  const extension = suffix === 'jpeg' ? 'jpg' : suffix === 'htm' ? 'html' : suffix;
  if (!fileExtensions.has(extension)) throw Object.assign(new Error('Unsupported file type: {name}'), {values: {name}});
  localized(uploadStatus, 'Uploading {name}…', {name});
  const response = await fetch('/api/files', {
    method: 'POST', headers: {'Content-Type': 'application/octet-stream', 'X-File-Extension': extension}, body: file,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !validFilePath(result.path)) throw new Error(result.error || 'Upload failed.');
  return {name, path: result.path, expires: Date.now() + scratchpadTtl};
}

function validFilePath(path) {
  if (typeof path !== 'string' || !path.startsWith(scratchpadPrefix)) return false;
  const match = /^[a-f0-9]{32}\.([a-z]+)$/.exec(path.slice(scratchpadPrefix.length));
  return match && fileExtensions.has(match[1]);
}

function resetPreview() {
  previewRequest?.abort();
  previewImage.removeAttribute('src');
  previewFrame.removeAttribute('src');
  previewFrame.removeAttribute('sandbox');
  previewTabLink.removeAttribute('href');
  previewText.textContent = '';
  for (const element of [previewImage, previewFrame, previewTabLink, previewText, previewError, previewLoading]) {
    element.hidden = true;
  }
}

async function openPreview(entry) {
  resetPreview();
  const request = new AbortController();
  previewRequest = request;
  const name = entry.path.split('/').pop();
  const extension = name.split('.').pop();
  const url = `/api/files/${name}`;
  const title = document.querySelector('#preview-title');
  translatedNodes.get(title).delete('textContent');
  title.textContent = entry.name;
  previewImage.alt = entry.name;
  previewLoading.hidden = false;
  previewDialog.showModal();
  try {
    if (imageExtensions.has(extension)) {
      previewImage.src = url;
      return;
    }
    if (extension === 'pdf' || extension === 'html') {
      const response = await fetch(url, {method: 'HEAD', signal: request.signal});
      if (!response.ok || request.signal.aborted) throw new Error();
      if (extension === 'html') previewFrame.setAttribute('sandbox', '');
      previewFrame.src = url;
      previewFrame.hidden = false;
    } else {
      const response = await fetch(url, {signal: request.signal});
      if (!response.ok) throw new Error();
      const text = await response.text();
      if (request.signal.aborted) return;
      const limit = 200000;
      previewText.textContent = text.slice(0, limit);
      if (text.length > limit) {
        const notice = document.createElement('span');
        localized(notice, '[Preview truncated]');
        previewText.append('\n\n', notice);
      }
      previewText.hidden = false;
    }
    previewTabLink.href = url;
    previewTabLink.hidden = false;
  } catch {
    if (!request.signal.aborted) previewError.hidden = false;
  } finally {
    if (!request.signal.aborted && !imageExtensions.has(extension)) previewLoading.hidden = true;
  }
}

function terminalFileLinks(term, row) {
  const buffer = term.buffer.active;
  let first = row - 1;
  let last = first;
  while (first > 0 && row - first < 16 && buffer.getLine(first)?.isWrapped) first--;
  while (last < row + 14 && buffer.getLine(last + 1)?.isWrapped) last++;
  let text = '';
  const positions = [];
  for (let lineIndex = first; lineIndex <= last; lineIndex++) {
    const line = buffer.getLine(lineIndex);
    if (!line) continue;
    for (let column = 0; column < line.length; column++) {
      const cell = line.getCell(column);
      if (!cell?.getWidth()) continue;
      const chars = cell.getChars() || ' ';
      text += chars;
      for (let offset = 0; offset < chars.length; offset++) positions.push({x: column + 1, y: lineIndex + 1});
    }
  }
  const links = [];
  for (const match of text.matchAll(scratchpadPath)) {
    const path = match[0];
    if (!validFilePath(path) || /[\w/.-]/.test(text[match.index - 1] || '')) continue;
    const start = positions[match.index];
    const end = positions[match.index + path.length - 1];
    if (start.y > row || end.y < row) continue;
    const name = path.slice(scratchpadPrefix.length);
    links.push({
      text: path, range: {start, end},
      activate(event) {
        if (event.ctrlKey || event.metaKey) window.open(`/api/files/${name}`, '_blank', 'noopener,noreferrer');
        else openPreview({name, path});
      },
    });
  }
  return links;
}

function enableTerminalFileLinks(destination, attempts = 30) {
  if (terminal.contentDocument !== destination || !attempts) return;
  const term = destination.defaultView?.term;
  if (!term?.registerLinkProvider) {
    setTimeout(() => enableTerminalFileLinks(destination, attempts - 1), 100);
    return;
  }
  term.registerLinkProvider({provideLinks(row, callback) { callback(terminalFileLinks(term, row)); }});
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

function formatHistoryTime(time) {
  const date = new Date(time.dateTime).toLocaleString(language, {dateStyle: 'short', timeStyle: 'short'});
  time.textContent = time.closest('#upload-results > div') === uploadResults.firstElementChild ? `${translate('Latest')}: ${date}` : date;
}

function addScratchpadEntry(entry) {
  const item = document.createElement('div');
  item.entry = entry;
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'file-preview';
  name.textContent = entry.name;
  name.addEventListener('click', () => openPreview(entry));
  const time = document.createElement('time');
  const created = new Date(entry.expires - scratchpadTtl);
  time.dateTime = created.toISOString();
  const copy = document.createElement('button');
  copy.type = 'button';
  localized(copy, 'Copy path');
  localized(copy, 'Copy path: {name}', {name: entry.name}, 'aria-label');
  const open = document.createElement('a');
  open.className = 'file-tab';
  open.href = `/api/files/${entry.path.slice(scratchpadPrefix.length)}`;
  open.target = '_blank';
  open.rel = 'noopener noreferrer';
  localized(open, 'Open in a new tab');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(entry.path);
      localized(uploadStatus, 'Path copied. Paste it into your chat.');
    } catch {
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = entry.path;
      localized(field, 'Copy path: {name}', {name: entry.name}, 'aria-label');
      item.querySelector('input')?.remove();
      item.append(field);
      field.select();
      localized(uploadStatus, 'Path selected. Press Ctrl+C or Cmd+C to copy it.');
    }
  });
  const actions = document.createElement('div');
  actions.className = 'file-actions';
  actions.append(copy, open);
  item.append(name, time, actions);
  const previousTime = uploadResults.firstElementChild?.querySelector('time');
  uploadResults.prepend(item);
  formatHistoryTime(time);
  if (previousTime) formatHistoryTime(previousTime);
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
      if (entry && typeof entry.name === 'string' && validFilePath(entry.path) && Number.isFinite(entry.expires)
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
      localized(dropOverlay, destination ? 'Paste file paths into terminal' : 'Save files to Scratchpad');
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
    queueFiles(event.dataTransfer.files, destination);
  }, true);
}

document.querySelector('#choose-file').addEventListener('click', () => uploadFileInput.click());
uploadFileInput.addEventListener('change', () => {
  queueFiles(uploadFileInput.files);
  uploadFileInput.value = '';
});
enableDrop(document);
terminal.addEventListener('load', () => {
  if (!terminal.contentDocument) return;
  enableDrop(terminal.contentDocument, terminal.contentDocument);
  enableTerminalFileLinks(terminal.contentDocument);
});
restoreScratchpad();
previewImage.addEventListener('load', () => {
  if (!previewDialog.open || !previewImage.hasAttribute('src')) return;
  previewLoading.hidden = true;
  previewImage.hidden = false;
  previewTabLink.href = previewImage.src;
  previewTabLink.hidden = false;
});
previewImage.addEventListener('error', () => {
  if (!previewDialog.open || !previewImage.hasAttribute('src')) return;
  previewLoading.hidden = true;
  previewError.hidden = false;
});
previewDialog.addEventListener('close', resetPreview);
setInterval(saveScratchpad, 60000);
loadWorkspace().catch(() => {}).finally(() => refresh());
