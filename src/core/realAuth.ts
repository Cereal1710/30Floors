export interface ExternalProfile {
  id: string;
  label: string;
  email?: string;
  picture?: string;
}

export interface ExternalAuthResult {
  ok: boolean;
  message: string;
  user?: ExternalProfile;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string; error_description?: string }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
    AppleID?: {
      auth: {
        init: (config: {
          clientId: string;
          scope: string;
          redirectURI: string;
          usePopup: boolean;
        }) => void;
        signIn: () => Promise<{
          authorization?: { id_token?: string; code?: string };
          user?: { email?: string; name?: { firstName?: string; lastName?: string } };
        }>;
      };
    };
  }
}

const loadedScripts = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Không thể tải SDK từ ${src}`));
    document.head.appendChild(script);
  });
  loadedScripts.set(src, promise);
  return promise;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = decodeURIComponent(
      Array.from(atob(padded), (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    );
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function loginWithRealGoogle(): Promise<ExternalAuthResult> {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  if (!clientId) {
    return {
      ok: false,
      message: 'Thiếu VITE_GOOGLE_CLIENT_ID trong .env. Hãy tạo OAuth Client ID trên Google Cloud Console và thêm vào .env.'
    };
  }

  try {
    if (!window.google?.accounts?.oauth2) {
      await loadExternalScript('https://accounts.google.com/gsi/client');
    }
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      return { ok: false, message: 'Không khởi tạo được Google Identity Services.' };
    }

    const accessToken = await new Promise<string>((resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: 'openid email profile',
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            reject(new Error(resp.error_description || resp.error || 'Đăng nhập Google bị hủy.'));
            return;
          }
          resolve(resp.access_token);
        },
        error_callback: (err) => {
          reject(new Error(err.message || err.type || 'Cửa sổ đăng nhập Google bị đóng hoặc chặn popup.'));
        }
      });
      client.requestAccessToken({ prompt: 'select_account' });
    });

    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) {
      return { ok: false, message: `Lỗi lấy thông tin Google (${res.status}).` };
    }
    const info = (await res.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };
    if (!info.sub) {
      return { ok: false, message: 'Không nhận được định danh tài khoản Google.' };
    }

    return {
      ok: true,
      message: 'Đăng nhập Google thành công!',
      user: {
        id: `google_${info.sub}`,
        label: info.name || info.email || 'Google User',
        email: info.email,
        picture: info.picture
      }
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Đăng nhập Google thất bại.'
    };
  }
}

export async function loginWithRealApple(): Promise<ExternalAuthResult> {
  const clientId = (import.meta.env.VITE_APPLE_CLIENT_ID || '').trim();
  if (!clientId) {
    return {
      ok: false,
      message: 'Thiếu VITE_APPLE_CLIENT_ID trong .env. Hãy cấu hình Apple Services ID (HTTPS domain) và thêm vào .env.'
    };
  }

  const redirectURI = (import.meta.env.VITE_APPLE_REDIRECT_URI || window.location.origin).trim();

  try {
    if (!window.AppleID?.auth) {
      await loadExternalScript('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js');
    }
    const appleAuth = window.AppleID?.auth;
    if (!appleAuth) {
      return { ok: false, message: 'Không khởi tạo được Sign in with Apple SDK.' };
    }

    appleAuth.init({
      clientId,
      scope: 'name email',
      redirectURI,
      usePopup: true
    });

    const data = await appleAuth.signIn();
    const idToken = data.authorization?.id_token;
    const claims = idToken ? decodeJwtPayload(idToken) : null;
    const sub = typeof claims?.sub === 'string' ? claims.sub : '';
    const email =
      data.user?.email || (typeof claims?.email === 'string' ? claims.email : undefined);
    const fullName = [data.user?.name?.firstName, data.user?.name?.lastName]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (!sub && !email) {
      return { ok: false, message: 'Không nhận được thông tin tài khoản từ Apple.' };
    }

    return {
      ok: true,
      message: 'Đăng nhập Apple thành công!',
      user: {
        id: `apple_${sub || email}`,
        label: fullName || email || 'Apple User',
        email
      }
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Đăng nhập Apple bị hủy hoặc thất bại.'
    };
  }
}
