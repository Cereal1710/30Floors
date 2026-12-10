import { GameState } from '../types';

export type AuthProviderKind = 'google' | 'apple' | 'username';

export interface LocalAccountUser {
  id: string;
  provider: AuthProviderKind;
  label: string;
  email?: string;
  picture?: string;
}

interface UsernameAccountRecord {
  username: string;
  password: string;
}

const CURRENT_ACCOUNT_KEY = 'tang30_current_account_v1';
const USERNAME_USERS_KEY = 'tang30_username_users_v1';
const ACCOUNT_SAVE_PREFIX = 'tang30_acc_save_v1_';

const memoryStore = new Map<string, string>();

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

function writeStore(key: string, val: string): void {
  memoryStore.set(key, val);
  try {
    window.localStorage.setItem(key, val);
  } catch {
    // fallback to memoryStore
  }
}

function removeStore(key: string): void {
  memoryStore.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function getCurrentAccount(): LocalAccountUser | null {
  const raw = readStore(CURRENT_ACCOUNT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LocalAccountUser;
  } catch {
    return null;
  }
}

export function saveExternalLogin(
  provider: 'google' | 'apple',
  profile: { id: string; label: string; email?: string; picture?: string }
): LocalAccountUser {
  const user: LocalAccountUser = {
    id: profile.id,
    provider,
    label: profile.label,
    email: profile.email,
    picture: profile.picture
  };
  writeStore(CURRENT_ACCOUNT_KEY, JSON.stringify(user));
  return user;
}

export function loginOrRegisterUsername(
  username: string,
  password: string,
  isRegister: boolean
): { ok: boolean; message: string; user?: LocalAccountUser } {
  if (/\s/.test(username)) {
    return { ok: false, message: 'Username không được chứa dấu cách.' };
  }
  if (username.length <= 6) {
    return { ok: false, message: 'Username phải có trên 6 ký tự (tối thiểu 7 ký tự).' };
  }
  if (password.length < 8) {
    return { ok: false, message: 'Mật khẩu phải có tối thiểu 8 chữ số / ký tự.' };
  }

  const normUsername = username.toLowerCase();
  let records: Record<string, UsernameAccountRecord> = {};
  const raw = readStore(USERNAME_USERS_KEY);
  if (raw) {
    try {
      records = JSON.parse(raw) as Record<string, UsernameAccountRecord>;
    } catch {
      records = {};
    }
  }

  if (isRegister) {
    if (records[normUsername]) {
      return { ok: false, message: 'Username này đã có người đặt, vui lòng chọn tên khác.' };
    }
    records[normUsername] = { username, password };
    writeStore(USERNAME_USERS_KEY, JSON.stringify(records));
  } else {
    const existing = records[normUsername];
    if (!existing) {
      return { ok: false, message: 'Chưa có tài khoản Username này. Hãy bấm Đăng ký mới.' };
    }
    if (existing.password !== password) {
      return { ok: false, message: 'Sai mật khẩu!' };
    }
  }

  const displayName = records[normUsername]?.username || username;
  const user: LocalAccountUser = {
    id: `user_${normUsername.replace(/[^a-z0-9_]/g, '_')}`,
    provider: 'username',
    label: displayName
  };
  writeStore(CURRENT_ACCOUNT_KEY, JSON.stringify(user));
  return {
    ok: true,
    message: isRegister ? 'Đăng ký & đăng nhập thành công!' : 'Đăng nhập thành công!',
    user
  };
}

export function logoutAccount(): void {
  removeStore(CURRENT_ACCOUNT_KEY);
}

export function saveSessionToAccount(accountId: string, state: GameState): { ok: boolean; message: string } {
  writeStore(`${ACCOUNT_SAVE_PREFIX}${accountId}`, JSON.stringify(state));
  return { ok: true, message: `Đã lưu phiên Ngày ${state.day} vào tài khoản!` };
}

export function loadSessionFromAccount(
  accountId: string
): { ok: boolean; message: string; state?: GameState } {
  const raw = readStore(`${ACCOUNT_SAVE_PREFIX}${accountId}`);
  if (!raw) {
    return { ok: false, message: 'Tài khoản này chưa có phiên chơi nào được lưu.' };
  }
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || parsed.version !== 1) {
      return { ok: false, message: 'Dữ liệu phiên chơi không hợp lệ.' };
    }
    return { ok: true, message: `Đã tải phiên Ngày ${parsed.day} từ tài khoản!`, state: parsed };
  } catch {
    return { ok: false, message: 'Lỗi đọc dữ liệu phiên chơi.' };
  }
}

export function encodeSessionCode(state: GameState): string {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return `TANG30:${btoa(bin)}`;
}

export function decodeSessionCode(code: string): { ok: boolean; message: string; state?: GameState } {
  const trimmed = code.trim();
  if (!trimmed.startsWith('TANG30:')) {
    return { ok: false, message: 'Mã phiên không đúng định dạng (phải bắt đầu bằng TANG30:).' };
  }
  try {
    const b64 = trimmed.slice('TANG30:'.length);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as GameState;
    if (!parsed || parsed.version !== 1) {
      return { ok: false, message: 'Mã phiên không hợp lệ.' };
    }
    return { ok: true, message: `Đã nhập phiên Ngày ${parsed.day}!`, state: parsed };
  } catch {
    return { ok: false, message: 'Không thể giải mã phiên chơi. Kiểm tra lại mã đã dán.' };
  }
}
