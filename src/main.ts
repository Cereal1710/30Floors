import { LOGICAL_HEIGHT, LOGICAL_WIDTH, PALETTE } from './config';
import { loadGameData } from './core/assets';
import { InputManager } from './core/input';
import { Floor30Game } from './game';
import { AccountOverlay } from './ui/accountOverlay';

const RENDER_SCALE = 4; // 1920x1080 backing resolution for crisp vector text + integer pixel art

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Không tìm thấy phần tử #game-canvas');

  canvas.width = LOGICAL_WIDTH * RENDER_SCALE;
  canvas.height = LOGICAL_HEIGHT * RENDER_SCALE;
  const rawCtx = canvas.getContext('2d');
  if (!rawCtx) throw new Error('Không khởi tạo được Canvas 2D context');
  const ctx: CanvasRenderingContext2D = rawCtx;

  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.textMain;
  ctx.font = '10px monospace';
  ctx.fillText('Đang tải dữ liệu Tầng 30...', 156, 136);

  const data = await loadGameData();
  const input = new InputManager(canvas);
  const game = new Floor30Game(ctx, data, input);

  const accountUi = new AccountOverlay({
    getSessionToSave: () => game.getSessionToSave(),
    applyLoadedSession: (st) => game.applyLoadedSession(st)
  });
  game.onCloudSave = (st) => {
    accountUi.autoSaveToAccount(st);
  };

  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;

  function frame(now: number): void {
    acc += Math.min((now - last) / 1000, 0.25);
    last = now;
    while (acc >= STEP) {
      game.update(STEP);
      acc -= STEP;
    }
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    game.render();
    input.endFrame();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrap().catch((err) => {
  console.error(err);
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d');
  if (ctx) {
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    ctx.fillStyle = '#0f0e17';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.fillStyle = '#e63946';
    ctx.font = '9px monospace';
    ctx.fillText(`Lỗi khởi chạy: ${String(err)}`, 16, 40);
  }
});
