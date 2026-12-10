import { GameState } from '../types';
import { LocalAccountUser } from './accountStore';

const TOKEN_KEY = 'tang30_api_token_v1';

export function getApiToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setApiToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function apiAuthUsername(
  username: string,
  password: string,
  isRegister: boolean
): Promise<{ ok: boolean; message: string; user?: LocalAccountUser; offline?: boolean }> {
  try {
    const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, message: '', offline: true };
    }
    const data = (await res.json()) as {
      ok: boolean;
      message?: string;
      token?: string;
      user?: LocalAccountUser;
    };
    if (data.ok && data.token && data.user) {
      setApiToken(data.token);
      try {
        window.localStorage.setItem('tang30_current_account_v1', JSON.stringify(data.user));
      } catch {
        // ignore
      }
    }
    return {
      ok: Boolean(data.ok),
      message: data.message || (data.ok ? 'Thành công!' : 'Thất bại!'),
      user: data.user
    };
  } catch {
    return { ok: false, message: '', offline: true };
  }
}

export async function apiSaveGame(
  state: GameState
): Promise<{ ok: boolean; message: string; offline?: boolean }> {
  const token = getApiToken();
  if (!token) return { ok: false, message: '', offline: true };
  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ state })
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, message: '', offline: true };
    }
    const data = (await res.json()) as { ok: boolean; message?: string };
    return { ok: Boolean(data.ok), message: data.message || '' };
  } catch {
    return { ok: false, message: '', offline: true };
  }
}

export async function apiLoadGame(): Promise<{
  ok: boolean;
  message: string;
  state?: GameState;
  offline?: boolean;
}> {
  const token = getApiToken();
  if (!token) return { ok: false, message: '', offline: true };
  try {
    const res = await fetch('/api/save', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { ok: false, message: '', offline: true };
    }
    const data = (await res.json()) as { ok: boolean; message?: string; state?: GameState };
    return { ok: Boolean(data.ok), message: data.message || '', state: data.state };
  } catch {
    return { ok: false, message: '', offline: true };
  }
}
