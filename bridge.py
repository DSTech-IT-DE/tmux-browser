import fcntl
import json
import os
import re
import signal
import stat
import subprocess
import sys
import threading
import time
import uuid
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit


TMUX = ['/usr/bin/tmux', '-N', '-S', '/tmp/tmux-0/default']
VIEW_PREFIX = 'browser-view-'
SCRATCHPAD = Path('/opt/tmux-browser/scratchpad')
UPLOAD_LIMIT = 10 * 1024 * 1024
SCRATCHPAD_LIMIT = 100 * 1024 * 1024
UPLOAD_TTL = 24 * 60 * 60
UPLOAD_LOCK = threading.Lock()
SESSION_ID = re.compile(r'\$[0-9]+')
SESSION_NAME = re.compile(r'[\w-][\w -]{0,63}', re.ASCII)
SESSION_LOCK = '/tmp/tmux-browser-session.lock'
IMAGE_TYPES = {'png': 'image/png', 'jpg': 'image/jpeg', 'webp': 'image/webp', 'gif': 'image/gif'}
TEXT_EXTENSIONS = ('md', 'txt', 'csv', 'tsv', 'log', 'json', 'yaml', 'yml')
FILE_TYPES = {**IMAGE_TYPES, 'pdf': 'application/pdf', 'html': 'text/html; charset=utf-8',
              **dict.fromkeys(TEXT_EXTENSIONS, 'text/plain; charset=utf-8')}
UPLOAD_NAME = re.compile(r'[0-9a-f]{32}\.(' + '|'.join(FILE_TYPES) + ')')


@lru_cache
def settings():
    config = json.loads(Path('/etc/browser/settings.json').read_text())
    root = PurePosixPath(config['workspaceRoot'])
    origin = urlsplit(config['origin'])
    if (not root.is_absolute() or root == PurePosixPath('/') or '..' in root.parts
            or origin.scheme != 'https' or not origin.hostname or origin.username is not None
            or origin.path or origin.query or origin.fragment or type(config['allowSessionDeletion']) is not bool):
        raise ValueError('Invalid workspace root, origin, or session setting')
    if not all(isinstance(config[key], list) for key in ('allowedPaths', 'blockedPaths')):
        raise ValueError('Directory rules must be lists')

    def configured_path(value):
        path = PurePosixPath(value)
        if (path.is_absolute() or '..' in path.parts or '#' in value or '\\' in value
                or any(not character.isprintable() for character in value)):
            raise ValueError('Invalid relative directory path')
        return root / path

    if '#' in str(root) or '\\' in str(root) or any(not character.isprintable() for character in str(root)):
        raise ValueError('Invalid workspace root')
    blocked = [configured_path(path) for path in config['blockedPaths']]
    allowed = {configured_path(path) for path in config['allowedPaths']}
    return {
        'origin': config['origin'], 'root': str(root), 'delete': config['allowSessionDeletion'],
        'directories': sorted(str(path) for path in allowed if not any(path.is_relative_to(item) for item in blocked)),
    }


def prune_uploads():
    cutoff = time.time() - UPLOAD_TTL
    total = 0
    for path in SCRATCHPAD.iterdir():
        if not UPLOAD_NAME.fullmatch(path.name) or path.is_symlink() or not path.is_file():
            continue
        try:
            info = path.stat()
            if info.st_mtime < cutoff:
                path.unlink()
            else:
                total += info.st_size
        except FileNotFoundError:
            continue
    return total


def image_extension(data):
    if data.startswith(b'\x89PNG\r\n\x1a\n') and data[12:16] == b'IHDR':
        return 'png'
    if data.startswith(b'\xff\xd8\xff') and data.endswith(b'\xff\xd9'):
        return 'jpg'
    if data.startswith((b'GIF87a', b'GIF89a')) and len(data) >= 14:
        return 'gif'
    if data.startswith(b'RIFF') and data[8:16] in (b'WEBPVP8 ', b'WEBPVP8L', b'WEBPVP8X'):
        return 'webp'
    return None


def valid_file(data, extension):
    if extension in IMAGE_TYPES:
        return image_extension(data) == extension
    if extension == 'pdf':
        return re.match(rb'%PDF-[12]\.[0-9][\r\n]', data) is not None and data.rstrip().endswith(b'%%EOF')
    if extension in TEXT_EXTENSIONS or extension == 'html':
        try:
            text = data.decode('utf-8')
        except UnicodeDecodeError:
            return False
        return re.search(r'[\x00-\x08\x0b\x0e-\x1f]', text) is None
    return False


def tmux(*args):
    return subprocess.run([*TMUX, *args], capture_output=True, text=True,
                          errors='replace', timeout=3, check=True).stdout


def sessions():
    try:
        rows = tmux('list-sessions', '-F', '#{session_id}\t#{session_group}\t#{session_name}')
    except subprocess.CalledProcessError as error:
        if error.stderr.strip() == 'no sessions':
            return []
        raise
    return [tuple(row.split('\t', 2)) for row in rows.splitlines() if row.count('\t') >= 2]


def stop(signum, frame):
    raise SystemExit(0)


def attach(session, window):
    if not SESSION_ID.fullmatch(session) or not re.fullmatch(r'@[0-9]+', window):
        return 1
    target = f'{session}:{window}'
    expected = f'{session} {window}'
    view = f'{VIEW_PREFIX}{uuid.uuid4().hex}'
    signal.signal(signal.SIGHUP, stop)
    signal.signal(signal.SIGTERM, stop)
    try:
        with open(SESSION_LOCK, 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if not any(item[0] == session and not item[2].startswith(VIEW_PREFIX) for item in sessions()):
                return 1
            if tmux('display-message', '-p', '-t', target, '#{session_id} #{window_id}').strip() != expected:
                return 1
            view_id = tmux('new-session', '-d', '-t', session, '-s', view, '-P', '-F', '#{session_id}').strip()
            tmux('select-window', '-t', f'{view_id}:{window}')
            tmux('set-hook', '-t', view_id, 'client-attached', f'set-option -t {view_id} destroy-unattached on')
        return subprocess.run([*TMUX, 'attach-session', '-t', view_id]).returncode
    finally:
        try:
            tmux('kill-session', '-t', f'={view}')
        except (subprocess.SubprocessError, OSError):
            pass


class SidebarAPI(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == '/api/sessions':
            self.change_session()
            return
        if self.path not in ('/api/files', '/api/images'):
            self.send_error(404)
            return
        if self.headers.get('Origin') != settings()['origin'] or self.headers.get('Content-Type') != 'application/octet-stream':
            self.reply(403, {'error': 'Upload not allowed.'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            length = 0
        if not 0 < length <= UPLOAD_LIMIT:
            self.reply(413, {'error': 'Files must be between 1 byte and 10 MiB.'})
            return
        self.connection.settimeout(10)
        try:
            data = self.rfile.read(length)
        except OSError:
            return
        extension = image_extension(data) if self.path == '/api/images' else self.headers.get('X-File-Extension')
        if len(data) != length or not valid_file(data, extension):
            self.reply(415, {'error': 'Unsupported file or content. Use an image, PDF, or supported UTF-8 text file.'})
            return
        full = False
        try:
            with UPLOAD_LOCK:
                full = prune_uploads() + length > SCRATCHPAD_LIMIT
                if not full:
                    file_id = uuid.uuid4().hex
                    path = SCRATCHPAD / f'{file_id}.{extension}'
                    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    try:
                        with os.fdopen(fd, 'wb') as output:
                            output.write(data)
                    except OSError:
                        path.unlink(missing_ok=True)
                        raise
        except OSError:
            self.reply(503, {'error': 'The file could not be saved.'})
            return
        if full:
            self.reply(507, {'error': 'The Scratchpad is full.'})
            return
        self.reply(201, {'id': file_id, 'path': str(path)})

    def change_session(self):
        config = settings()
        if self.headers.get('Origin') != config['origin'] or self.headers.get('Content-Type') != 'application/json':
            self.reply(403, {'error': 'Action not allowed.'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 4096:
                raise ValueError()
            self.connection.settimeout(5)
            request = json.loads(self.rfile.read(length))
            if not isinstance(request, dict):
                raise ValueError()
        except (ValueError, OSError):
            self.reply(400, {'error': 'Invalid request.'})
            return
        action = request.get('action')
        try:
            with open(SESSION_LOCK, 'a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                if action == 'create':
                    self.create_session(request, config)
                elif action == 'delete':
                    self.delete_session(request, config)
                else:
                    self.reply(400, {'error': 'Unknown action.'})
        except (subprocess.SubprocessError, OSError):
            self.reply(503, {'error': 'tmux could not complete the action.'})

    def create_session(self, request, config):
        name, directory = request.get('name'), request.get('directory')
        if (not isinstance(name, str) or not SESSION_NAME.fullmatch(name) or name != name.strip()
                or name.startswith(VIEW_PREFIX)):
            self.reply(400, {'error': 'Use up to 64 characters: letters A to Z, digits, spaces, hyphens, and underscores.'})
            return
        if directory not in config['directories']:
            self.reply(403, {'error': 'This directory is not allowed.'})
            return
        if any(item[2] == name for item in sessions()):
            self.reply(409, {'error': 'A session with this name already exists.'})
            return
        command = 'cd -P -- "$1" && [ "$(pwd -P)" = "$1" ] && exec "${SHELL:-/bin/sh}" -l'
        session = tmux('new-session', '-d', '-s', name, '-c', directory, '-P', '-F', '#{session_id}',
                       '/bin/sh', '-c', command, 'tmux-browser', directory).strip()
        self.reply(201, {'session': session})

    def delete_session(self, request, config):
        session = request.get('session')
        if not config['delete']:
            self.reply(403, {'error': 'Session deletion is disabled.'})
            return
        if not isinstance(session, str) or not SESSION_ID.fullmatch(session) or request.get('confirmed') is not True:
            self.reply(400, {'error': 'Explicit confirmation is required.'})
            return
        all_sessions = sessions()
        visible = [item for item in all_sessions if not item[2].startswith(VIEW_PREFIX)]
        target = next((item for item in visible if item[0] == session), None)
        if target is None or target[2] != request.get('name'):
            self.reply(404, {'error': 'The session no longer exists or was renamed.'})
            return
        group = target[1]
        if len(visible) == 1:
            tmux('set-option', '-s', 'exit-empty', 'off')
        if group and not any(item[0] != session and item[1] == group for item in visible):
            for view, view_group, name in all_sessions:
                if view_group == group and name.startswith(VIEW_PREFIX):
                    try:
                        tmux('kill-session', '-t', view)
                    except subprocess.CalledProcessError:
                        if any(item[0] == view for item in sessions()):
                            raise
        tmux('kill-session', '-t', session)
        self.reply(200, {'session': session})

    def do_GET(self):
        if self.path == '/api/workspace':
            config = settings()
            self.reply(200, {key: config[key] for key in ('root', 'directories', 'delete')})
            return
        if self.path.startswith(('/api/files/', '/api/images/')):
            self.preview_file(self.path.split('/', 3)[-1])
            return
        if self.path != '/api/windows':
            self.send_error(404)
            return
        try:
            if not sessions():
                self.reply(200, [])
                return
            rows = tmux('list-windows', '-a', '-F',
                        '#{session_id}\t#{window_id}\t#{window_index}\t#{session_name}\t#{window_name}')
            windows = []
            for row in rows.split('\n'):
                fields = row.split('\t', 4)
                if len(fields) != 5:
                    continue
                session, window, index, name, title = fields
                if not name.startswith(VIEW_PREFIX):
                    windows.append(dict(session=session, window=window, index=index, name=name, title=title))
            self.reply(200, windows)
        except (subprocess.SubprocessError, OSError):
            self.reply(503, {'error': 'The tmux server is unavailable.'})

    def do_HEAD(self):
        if self.path.startswith('/api/files/'):
            self.preview_file(self.path.split('/', 3)[-1])
            return
        self.send_error(404)

    def preview_file(self, name):
        match = UPLOAD_NAME.fullmatch(name)
        if not match:
            self.send_error(404)
            return
        extension = match[1]
        try:
            with UPLOAD_LOCK, os.fdopen(os.open(SCRATCHPAD / name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as upload:
                info = os.fstat(upload.fileno())
                if (not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= UPLOAD_LIMIT
                        or info.st_mtime <= time.time() - UPLOAD_TTL):
                    raise ValueError()
                data = upload.read(UPLOAD_LIMIT + 1)
                if len(data) != info.st_size or not valid_file(data, extension):
                    raise ValueError()
        except (OSError, ValueError):
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', FILE_TYPES[extension])
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Disposition', f'inline; filename="{name}"')
        policy = "default-src 'none'"
        if extension != 'pdf':
            policy += '; sandbox'
        if extension == 'html':
            policy += "; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
        self.send_header('Content-Security-Policy', policy)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def reply(self, status, result):
        payload = json.dumps(result).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_args):
        pass


def serve():
    settings()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    with ThreadingHTTPServer(('127.0.0.1', 8621), SidebarAPI) as api:
        threading.Thread(target=api.serve_forever, daemon=True).start()
        processes = []
        try:
            next_prune = 0
            processes.append(subprocess.Popen([
                '/usr/bin/ttyd', '-d', '3', '-i', 'lo', '-p', '8622', '-b', '/terminal',
                '-O', '-W', '-a', '-m', '12', '-t', 'disableLeaveAlert=true',
                'python3', '/app/bridge.py', 'attach',
            ]))
            processes.append(subprocess.Popen(['/usr/sbin/nginx', '-c', '/app/nginx.conf', '-g', 'daemon off;']))
            while all(process.poll() is None for process in processes):
                if time.monotonic() >= next_prune:
                    with UPLOAD_LOCK:
                        try:
                            prune_uploads()
                        except OSError:
                            print('Failed to clean up the Scratchpad.', file=sys.stderr)
                    next_prune = time.monotonic() + 60
                time.sleep(1)
            return 1
        finally:
            for process in processes:
                if process.poll() is None:
                    process.terminate()
            for process in processes:
                try:
                    process.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == 'attach':
        try:
            sys.exit(attach(*sys.argv[2:]))
        except (subprocess.SubprocessError, OSError):
            print('This tmux window is unavailable.', file=sys.stderr)
            sys.exit(1)
    if len(sys.argv) == 1:
        sys.exit(serve())
    sys.exit(1)
