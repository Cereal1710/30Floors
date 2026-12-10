import {
  decodeSessionCode,
  encodeSessionCode,
  getCurrentAccount,
  loadSessionFromAccount,
  LocalAccountUser,
  loginOrRegisterUsername,
  logoutAccount,
  saveExternalLogin,
  saveSessionToAccount
} from '../core/accountStore';
import { apiAuthUsername, apiLoadGame, apiSaveGame, setApiToken } from '../core/cloudApi';
import { loginWithRealApple, loginWithRealGoogle } from '../core/realAuth';
import { GameState } from '../types';

export interface AccountBridge {
  getSessionToSave: () => GameState | null;
  applyLoadedSession: (state: GameState) => void;
}

export class AccountOverlay {
  private btn = document.getElementById('account-btn') as HTMLButtonElement | null;
  private backdrop = document.getElementById('account-modal-backdrop') as HTMLDivElement | null;
  private bodyEl = document.getElementById('account-body') as HTMLDivElement | null;
  private statusEl = document.getElementById('account-status') as HTMLParagraphElement | null;
  private closeBtn = document.getElementById('account-close') as HTMLButtonElement | null;

  public currentUser: LocalAccountUser | null = getCurrentAccount();
  private bridge: AccountBridge;

  constructor(bridge: AccountBridge) {
    this.bridge = bridge;
    this.updateButtonLabel();

    this.btn?.addEventListener('click', () => {
      this.backdrop?.classList.add('open');
      this.setStatus('');
      this.render();
    });
    this.closeBtn?.addEventListener('click', () => {
      this.backdrop?.classList.remove('open');
    });
    this.backdrop?.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.backdrop?.classList.remove('open');
      }
    });
  }

  private static readonly DEFAULT_AVATAR_SVG = `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
      <circle cx="12" cy="8" r="4"></circle>
      <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6"></path>
    </svg>
  `;

  private updateButtonLabel(): void {
    if (!this.btn) return;
    if (this.currentUser) {
      this.btn.classList.add('logged-in');
      this.btn.title = `Tài khoản: ${this.currentUser.label}`;
      this.btn.setAttribute('aria-label', `Tài khoản: ${this.currentUser.label}`);
      if (this.currentUser.picture) {
        this.btn.innerHTML = `<img src="${this.currentUser.picture}" alt="" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:3px;display:block;" />`;
      } else {
        this.btn.innerHTML = AccountOverlay.DEFAULT_AVATAR_SVG;
      }
    } else {
      this.btn.classList.remove('logged-in');
      this.btn.title = 'Đăng nhập / Tài khoản';
      this.btn.setAttribute('aria-label', 'Đăng nhập / Tài khoản');
      this.btn.innerHTML = AccountOverlay.DEFAULT_AVATAR_SVG;
    }
  }

  private setStatus(msg: string, isError = false): void {
    if (!this.statusEl) return;
    this.statusEl.textContent = msg;
    this.statusEl.style.color = isError ? '#ff9f1c' : '#74c69d';
  }

  public autoSaveToAccount(state: GameState): void {
    if (!this.currentUser) return;
    saveSessionToAccount(this.currentUser.id, state);
    if (this.currentUser.provider === 'username') {
      void apiSaveGame(state);
    }
  }

  private render(): void {
    if (!this.bodyEl) return;

    if (!this.currentUser) {
      this.bodyEl.innerHTML = `
        <p>Đăng nhập bằng Google, Apple hoặc tạo tài khoản Username để lưu phiên chơi.</p>
        <div class="acc-row" style="margin-top:8px;">
          <button id="acc-google" class="acc-btn primary" type="button">Đăng nhập Google</button>
          <button id="acc-apple" class="acc-btn" type="button">Đăng nhập Apple</button>
        </div>
        <div style="margin-top:10px; display:flex; flex-direction:column; gap:6px;">
          <input id="acc-username" class="acc-input" type="text" placeholder="Username (trên 6 ký tự, không dấu cách)..." autocomplete="username" />
          <input id="acc-pass" class="acc-input" type="password" placeholder="Mật khẩu (tối thiểu 8 chữ số)..." autocomplete="current-password" />
          <div class="acc-row">
            <button id="acc-login-user" class="acc-btn" type="button">Đăng nhập</button>
            <button id="acc-reg-user" class="acc-btn" type="button">Đăng ký mới</button>
          </div>
        </div>
      `;

      const googleBtn = document.getElementById('acc-google') as HTMLButtonElement | null;
      const appleBtn = document.getElementById('acc-apple') as HTMLButtonElement | null;
      const usernameEl = document.getElementById('acc-username') as HTMLInputElement;
      const passEl = document.getElementById('acc-pass') as HTMLInputElement;

      googleBtn?.addEventListener('click', async () => {
        googleBtn.disabled = true;
        this.setStatus('Đang mở cửa sổ đăng nhập Google...');
        const res = await loginWithRealGoogle();
        googleBtn.disabled = false;
        this.setStatus(res.message, !res.ok);
        if (res.ok && res.user) {
          this.currentUser = saveExternalLogin('google', res.user);
          this.updateButtonLabel();
          this.render();
        }
      });
      appleBtn?.addEventListener('click', async () => {
        appleBtn.disabled = true;
        this.setStatus('Đang mở cửa sổ đăng nhập Apple...');
        const res = await loginWithRealApple();
        appleBtn.disabled = false;
        this.setStatus(res.message, !res.ok);
        if (res.ok && res.user) {
          this.currentUser = saveExternalLogin('apple', res.user);
          this.updateButtonLabel();
          this.render();
        }
      });
      document.getElementById('acc-login-user')?.addEventListener('click', async () => {
        this.setStatus('Đang đăng nhập...');
        const apiRes = await apiAuthUsername(usernameEl.value, passEl.value, false);
        const res = apiRes.offline
          ? loginOrRegisterUsername(usernameEl.value, passEl.value, false)
          : apiRes;
        this.setStatus(res.message, !res.ok);
        if (res.ok && res.user) {
          this.currentUser = res.user;
          this.updateButtonLabel();
          this.render();
        }
      });
      document.getElementById('acc-reg-user')?.addEventListener('click', async () => {
        this.setStatus('Đang đăng ký...');
        const apiRes = await apiAuthUsername(usernameEl.value, passEl.value, true);
        const res = apiRes.offline
          ? loginOrRegisterUsername(usernameEl.value, passEl.value, true)
          : apiRes;
        this.setStatus(res.message, !res.ok);
        if (res.ok && res.user) {
          this.currentUser = res.user;
          this.updateButtonLabel();
          this.render();
        }
      });
      return;
    }

    this.bodyEl.innerHTML = `
      <p>Tài khoản: <strong style="color:#f2f0ff;">${this.currentUser.label}</strong></p>
      <div style="display:flex; flex-direction:column; gap:6px; margin-top:8px;">
        <button id="acc-save" class="acc-btn primary" type="button">Lưu phiên hiện tại vào tài khoản</button>
        <button id="acc-load" class="acc-btn" type="button">Tải phiên chơi từ tài khoản</button>
        <hr style="border:0; border-top:1px solid #4a4766; width:100%; margin:4px 0;" />
        <p style="font-size:11px;">Chuyển sang thiết bị khác bằng Mã phiên:</p>
        <div class="acc-row">
          <button id="acc-export" class="acc-btn" type="button">Xuất & Copy Mã phiên</button>
          <button id="acc-import-btn" class="acc-btn" type="button">Tải từ Mã đã dán</button>
        </div>
        <input id="acc-code" class="acc-input" type="text" placeholder="Dán mã TANG30:... vào đây để chơi trên thiết bị này" />
        <button id="acc-logout" class="acc-btn danger" type="button" style="margin-top:4px;">Đăng xuất</button>
      </div>
    `;

    const codeEl = document.getElementById('acc-code') as HTMLInputElement;

    document.getElementById('acc-save')?.addEventListener('click', async () => {
      if (!this.currentUser) return;
      const st = this.bridge.getSessionToSave();
      if (!st) {
        this.setStatus('Chưa có phiên chơi nào đang mở hoặc đã lưu trên máy!', true);
        return;
      }
      const localRes = saveSessionToAccount(this.currentUser.id, st);
      if (this.currentUser.provider === 'username') {
        this.setStatus('Đang lưu lên server...');
        const cloudRes = await apiSaveGame(st);
        if (!cloudRes.offline) {
          this.setStatus(cloudRes.message, !cloudRes.ok);
          return;
        }
      }
      this.setStatus(localRes.message, !localRes.ok);
    });

    document.getElementById('acc-load')?.addEventListener('click', async () => {
      if (!this.currentUser) return;
      if (this.currentUser.provider === 'username') {
        this.setStatus('Đang tải từ server...');
        const cloudRes = await apiLoadGame();
        if (!cloudRes.offline) {
          this.setStatus(cloudRes.message, !cloudRes.ok);
          if (cloudRes.ok && cloudRes.state) {
            saveSessionToAccount(this.currentUser.id, cloudRes.state);
            this.bridge.applyLoadedSession(cloudRes.state);
            this.backdrop?.classList.remove('open');
          }
          return;
        }
      }
      const res = loadSessionFromAccount(this.currentUser.id);
      this.setStatus(res.message, !res.ok);
      if (res.ok && res.state) {
        this.bridge.applyLoadedSession(res.state);
        this.backdrop?.classList.remove('open');
      }
    });

    document.getElementById('acc-export')?.addEventListener('click', () => {
      const st = this.bridge.getSessionToSave();
      if (!st) {
        this.setStatus('Chưa có phiên chơi nào để xuất mã!', true);
        return;
      }
      const code = encodeSessionCode(st);
      codeEl.value = code;
      codeEl.select();
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(code).catch(() => {});
      }
      this.setStatus('Đã tạo & sao chép mã phiên! Dán mã này ở thiết bị khác để chơi tiếp.');
    });

    document.getElementById('acc-import-btn')?.addEventListener('click', () => {
      const res = decodeSessionCode(codeEl.value);
      this.setStatus(res.message, !res.ok);
      if (res.ok && res.state) {
        if (this.currentUser) {
          saveSessionToAccount(this.currentUser.id, res.state);
        }
        this.bridge.applyLoadedSession(res.state);
        this.backdrop?.classList.remove('open');
      }
    });

    document.getElementById('acc-logout')?.addEventListener('click', () => {
      logoutAccount();
      setApiToken(null);
      this.currentUser = null;
      this.updateButtonLabel();
      this.setStatus('Đã đăng xuất.');
      this.render();
    });
  }
}
