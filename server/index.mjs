import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const LOCAL_DB_PATH = path.join(DATA_DIR, 'db.json');

const PORT = Number(process.env.PORT || 3000);
const AUTH_SECRET = process.env.AUTH_SECRET || 'tang30-dev-secret-change-in-prod';
const DATABASE_URL = process.env.DATABASE_URL || '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

// ---------------- Storage Layer (PostgreSQL or Local JSON Fallback) ----------------

let pool = null;

async function initDatabase() {
  if (DATABASE_URL) {
    const useSsl = !DATABASE_URL.includes('localhost') && !DATABASE_URL.includes('127.0.0.1');
    pool = new pg.Pool({
      connectionString: DATABASE_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false
    });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS saves (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        state_json TEXT NOT NULL,
        updated_at BIGINT NOT NULL
      );
    `);
    console.log('[tang30-server] Connected to PostgreSQL');
    return;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify({ users: [], saves: {} }, null, 2), 'utf8');
  }
  console.log('[tang30-server] DATABASE_URL not set; using local JSON store at data/db.json');
}

function readLocalDb() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_DB_PATH, 'utf8'));
  } catch {
    return { users: [], saves: {} };
  }
}

function writeLocalDb(db) {
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

async function dbFindUserByUsername(username) {
  const key = username.toLowerCase();
  if (pool) {
    const res = await pool.query(
      'SELECT id, username, password_hash FROM users WHERE LOWER(username) = $1 LIMIT 1',
      [key]
    );
    return res.rows[0] || null;
  }
  const db = readLocalDb();
  return db.users.find((u) => u.username.toLowerCase() === key) || null;
}

async function dbCreateUser(id, username, passwordHash) {
  const now = Date.now();
  if (pool) {
    await pool.query(
      'INSERT INTO users (id, username, password_hash, created_at) VALUES ($1, $2, $3, $4)',
      [id, username, passwordHash, now]
    );
    return;
  }
  const db = readLocalDb();
  db.users.push({ id, username, password_hash: passwordHash, created_at: now });
  writeLocalDb(db);
}

async function dbGetSave(userId) {
  if (pool) {
    const res = await pool.query('SELECT state_json FROM saves WHERE user_id = $1 LIMIT 1', [
      userId
    ]);
    return res.rows[0]?.state_json || null;
  }
  const db = readLocalDb();
  return db.saves[userId] || null;
}

async function dbUpsertSave(userId, stateJson) {
  const now = Date.now();
  if (pool) {
    await pool.query(
      `INSERT INTO saves (user_id, state_json, updated_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id)
       DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = EXCLUDED.updated_at`,
      [userId, stateJson, now]
    );
    return;
  }
  const db = readLocalDb();
  db.saves[userId] = stateJson;
  writeLocalDb(db);
}

// ---------------- Auth Helpers ----------------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored).split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

// ---------------- HTTP Helpers ----------------

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getBearerUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

function serveStatic(req, res, urlPath) {
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('dist/index.html not found. Run npm run build first.');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': mime });
  fs.createReadStream(filePath).pipe(res);
}

// ---------------- Server ----------------

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = reqUrl.pathname;

  try {
    if (pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, { ok: true, db: pool ? 'postgres' : 'local_json' });
      return;
    }

    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (username.length <= 6 || /\s/.test(username)) {
        sendJson(res, 400, {
          ok: false,
          message: 'Username phải trên 6 ký tự và không chứa dấu cách!'
        });
        return;
      }
      if (password.length < 8) {
        sendJson(res, 400, {
          ok: false,
          message: 'Mật khẩu phải có ít nhất 8 ký tự!'
        });
        return;
      }
      const existing = await dbFindUserByUsername(username);
      if (existing) {
        sendJson(res, 409, {
          ok: false,
          message: 'Tên tài khoản này đã tồn tại!'
        });
        return;
      }
      const userId = `u_${username.toLowerCase()}`;
      await dbCreateUser(userId, username, hashPassword(password));
      const token = signToken({ id: userId, username });
      sendJson(res, 200, {
        ok: true,
        message: `Đăng ký thành công tài khoản ${username}!`,
        token,
        user: { id: userId, provider: 'username', label: username }
      });
      return;
    }

    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const existing = await dbFindUserByUsername(username);
      if (!existing || !verifyPassword(password, existing.password_hash)) {
        sendJson(res, 401, {
          ok: false,
          message: 'Sai tên tài khoản hoặc mật khẩu!'
        });
        return;
      }
      const token = signToken({ id: existing.id, username: existing.username });
      sendJson(res, 200, {
        ok: true,
        message: `Đăng nhập thành công (${existing.username})!`,
        token,
        user: { id: existing.id, provider: 'username', label: existing.username }
      });
      return;
    }

    if (pathname === '/api/save' && req.method === 'GET') {
      const user = getBearerUser(req);
      if (!user) {
        sendJson(res, 401, { ok: false, message: 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.' });
        return;
      }
      const raw = await dbGetSave(user.id);
      if (!raw) {
        sendJson(res, 200, { ok: false, message: 'Chưa có phiên chơi nào được lưu trên server.' });
        return;
      }
      const state = JSON.parse(raw);
      sendJson(res, 200, {
        ok: true,
        message: `Đã tải phiên chơi Ngày ${state.day ?? 1} từ server!`,
        state
      });
      return;
    }

    if (pathname === '/api/save' && req.method === 'POST') {
      const user = getBearerUser(req);
      if (!user) {
        sendJson(res, 401, { ok: false, message: 'Vui lòng đăng nhập để lưu lên server.' });
        return;
      }
      const body = await readJsonBody(req);
      if (!body || !body.state || typeof body.state !== 'object') {
        sendJson(res, 400, { ok: false, message: 'Dữ liệu save không hợp lệ.' });
        return;
      }
      await dbUpsertSave(user.id, JSON.stringify(body.state));
      sendJson(res, 200, {
        ok: true,
        message: `Đã lưu phiên chơi (Ngày ${body.state.day ?? 1}) lên server!`
      });
      return;
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[tang30-server] Request error:', err);
    sendJson(res, 500, { ok: false, message: 'Lỗi máy chủ nội bộ.' });
  }
});

initDatabase()
  .then(() => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`[tang30-server] Listening on http://0.0.0.0:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('[tang30-server] Failed to initialize database:', err);
    process.exit(1);
  });
