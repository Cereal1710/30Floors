import { DOOR_MAX_HP, LOGICAL_HEIGHT, LOGICAL_WIDTH, PALETTE } from '../config';
import { InputManager } from '../core/input';
import { drawItemIcon, drawTrashIcon } from '../core/sprites';
import { canCraftRecipe } from '../systems/crafting';
import { countItem } from '../systems/inventory';
import { JOURNAL_OPTIONS, RadioReport } from '../systems/story';
import {
  Difficulty,
  EndingType,
  GameData,
  GameState,
  KeyBindings,
  NpcState,
  SettingsState
} from '../types';

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(' ');
  let line = '';
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

export function uiButton(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  active = false,
  disabled = false
): boolean {
  const hovered = !disabled && input.isMouseIn(x, y, w, h);
  ctx.fillStyle = disabled
    ? '#171622'
    : active
      ? PALETTE.moss
      : hovered
        ? PALETTE.wallLight
        : PALETTE.wall;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = disabled
    ? '#2d2b40'
    : active || hovered
      ? PALETTE.warmLight
      : PALETTE.detailLight;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = disabled ? '#686580' : PALETTE.textMain;
  const tw = ctx.measureText(label).width;
  ctx.fillText(label, Math.round(x + (w - tw) / 2), Math.round(y + h / 2 + 3));
  return hovered && input.mouseClicked;
}

export function renderModeSelectScreen(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  showMpNotice: boolean
): 'none' | 'single' | 'multi' | 'close_mp' {
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Decorative building silhouette
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(300, 28, 145, 224);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(300.5, 28.5, 144, 223);
  for (let fy = 40; fy < 235; fy += 24) {
    ctx.fillStyle = fy === 64 ? PALETTE.warmLight : '#25233a';
    for (let wx = 314; wx < 430; wx += 22) {
      ctx.fillRect(wx, fy, 10, 10);
    }
  }
  ctx.fillStyle = PALETTE.danger;
  ctx.fillRect(370, 18, 4, 10);

  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText('TẦNG 30', 34, 62);

  ctx.font = '9px monospace';
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText('CHỌN CHẾ ĐỘ CHƠI', 34, 82);

  let result: 'none' | 'single' | 'multi' | 'close_mp' = 'none';
  if (!showMpNotice) {
    if (uiButton(ctx, input, 34, 112, 210, 28, '1. SINGLEPLAYER (Chơi đơn)', true)) {
      result = 'single';
    }
    if (uiButton(ctx, input, 34, 150, 210, 28, '2. MULTIPLAYER (Chơi mạng)')) {
      result = 'multi';
    }
  } else {
    uiButton(ctx, input, 34, 112, 210, 28, '1. SINGLEPLAYER (Chơi đơn)', false, true);
    uiButton(ctx, input, 34, 150, 210, 28, '2. MULTIPLAYER (Chơi mạng)', false, true);

    ctx.fillStyle = 'rgba(15, 14, 23, 0.85)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.fillStyle = PALETTE.bgDark;
    ctx.fillRect(92, 72, 296, 126);
    ctx.strokeStyle = PALETTE.warning;
    ctx.strokeRect(92.5, 72.5, 295, 125);

    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = PALETTE.warning;
    ctx.fillText('TÍNH NĂNG CHƯA CHÍNH THỨC', 112, 96);

    ctx.font = '8px monospace';
    ctx.fillStyle = PALETTE.textMain;
    wrapText(
      ctx,
      'Chế độ Multiplayer hiện đang được phát triển và chưa chính thức ra mắt. Vui lòng quay lại menu để chọn Singleplayer.',
      112,
      116,
      256,
      12
    );

    if (uiButton(ctx, input, 168, 164, 144, 20, 'Quay lại Menu', true)) {
      result = 'close_mp';
    }
  }

  return result;
}

export function renderTitleScreen(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  hasSave: boolean,
  difficulty: Difficulty
): {
  action: 'none' | 'new' | 'continue' | 'tutorial' | 'settings' | 'back';
  difficulty: Difficulty;
} {
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  // Decorative building silhouette
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(300, 28, 145, 224);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(300.5, 28.5, 144, 223);
  for (let fy = 40; fy < 235; fy += 24) {
    ctx.fillStyle = fy === 64 ? PALETTE.warmLight : '#25233a';
    for (let wx = 314; wx < 430; wx += 22) {
      ctx.fillRect(wx, fy, 10, 10);
    }
  }
  ctx.fillStyle = PALETTE.danger;
  ctx.fillRect(370, 18, 4, 10);

  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText('TẦNG 30', 34, 58);

  ctx.font = '9px monospace';
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText('FLOOR 30 — SINH TỒN GIỮA NGÀY TẬN THẾ', 34, 74);

  ctx.fillStyle = PALETTE.detailLight;
  wrapText(
    ctx,
    'Ban ngày lục tìm tài nguyên ở các tầng dưới. Chăm sóc những người sống sót trên Tầng 30 và sống sót đến ngày 30 để lên mái chờ trực thăng cứu hộ.',
    34,
    96,
    245,
    12
  );

  // Difficulty buttons
  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText('Độ khó:', 34, 148);
  let nextDiff = difficulty;
  if (uiButton(ctx, input, 82, 138, 48, 16, 'Dễ', difficulty === 'easy')) nextDiff = 'easy';
  if (uiButton(ctx, input, 134, 138, 56, 16, 'Thường', difficulty === 'normal')) nextDiff = 'normal';
  if (uiButton(ctx, input, 194, 138, 48, 16, 'Khó', difficulty === 'hard')) nextDiff = 'hard';

  let action: 'none' | 'new' | 'continue' | 'tutorial' | 'settings' | 'back' = 'none';
  if (uiButton(ctx, input, 34, 166, 150, 20, 'CHƠI MỚI')) action = 'new';
  if (uiButton(ctx, input, 34, 190, 150, 20, 'TIẾP TỤC', false, !hasSave)) action = 'continue';
  if (uiButton(ctx, input, 34, 214, 72, 18, 'CÁCH CHƠI')) action = 'tutorial';
  if (uiButton(ctx, input, 112, 214, 72, 18, 'CÀI ĐẶT')) action = 'settings';
  if (uiButton(ctx, input, 34, 236, 150, 16, '< Đổi chế độ chơi')) action = 'back';

  return { action, difficulty: nextDiff };
}

export function renderTutorialModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  slide: number
): { nextSlide: number; close: boolean } {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.96)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.strokeStyle = PALETTE.warmLight;
  ctx.strokeRect(40.5, 28.5, 400, 214);

  const slides = [
    {
      title: 'HƯỚNG DẪN (1/3) — 30 TẦNG & CỰU QUÂN NHÂN',
      lines: [
        '• Bạn là cựu quân nhân kẹt ở Tầng 30, có sẵn Súng ngắn với 17 viên đạn. Quầy bảo vệ Tầng 1 (101) có thêm Súng săn!',
        '• Tòa nhà gồm 30 tầng: Tầng 29–30 là vùng an toàn (zombie KHÔNG thể lên). Tầng 1–5 zombie rất đông; Sảnh Tầng 1 spawn liên tục!',
        '• Nhấn giữ W/S ở cầu thang giữa để lên xuống nhanh giữa 30 tầng và Sân thượng. Nhấn [F] để mở Rương tiếp tế hành lang.',
        '• MỤC TIÊU: Giải cứu 10 NPC, chăm sóc họ trên Tầng 30 và phát tín hiệu cứu hộ Ngày 30.'
      ]
    },
    {
      title: 'HƯỚNG DẪN (2/3) — LÒ NUNG XÁC & NƯỚC SẠCH',
      lines: [
        '• Khi hạ zombie, nhấn [E] nhặt xác (tối đa 4 xác/lần, 8 xác khi có Balo) đem lên Sân thượng nạp vào Lò nung (xác 1p30, Than 3p).',
        '• Chế tạo Chậu hứng mưa đặt trên nóc để hứng nước bẩn, rồi cho vào Nồi đun (20 giây/chai nước sạch).',
        '• Mỗi người sống sót cần 2 Đồ hộp và 5 chai Nước sạch mỗi ngày để sống. Khi uống xong họ sẽ trả lại bạn Chai rỗng!',
        '• Tiếng súng và chạy gây tiếng ồn rất lớn — cẩn thận khi xuống các tầng thấp.'
      ]
    },
    {
      title: 'HƯỚNG DẪN (3/3) — CHĂM SÓC 10 NPC TẦNG 30',
      lines: [
        '• 10 người sống sót ẩn náu ngẫu nhiên trong các phòng đóng cửa từ Tầng 10–28 (không có ai ở 5 tầng cuối). Cẩn thận: mở cửa phòng có thể khiến zombie tấn công NPC!',
        '• Gặp NPC nhấn [Q] để cứu & mời lên Tầng 30. Nhấn [F] để lục phòng / mở rương, [E] để mở cửa.',
        '• Theo dõi 2 thanh Đói & Khát trên đầu mỗi NPC để cho ăn đủ 2 Đồ hộp + 5 Nước sạch/ngày, và trò chuyện an ủi để nhận Balo 30 ô!',
        '• Ngày 30: Bật Radio đầu giường xác nhận tần số BÌNH MINH 30, rồi lên Mái phát tín hiệu đón trực thăng!'
      ]
    }
  ];

  const cur = slides[Math.max(0, Math.min(2, slide))];
  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText(cur.title, 56, 52);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  let cy = 74;
  for (const line of cur.lines) {
    cy = wrapText(ctx, line, 56, cy, 368, 12) + 8;
  }

  let nextSlide = slide;
  let close = false;
  if (uiButton(ctx, input, 56, 210, 70, 18, '< Trước', false, slide === 0)) {
    nextSlide = Math.max(0, slide - 1);
  }
  if (slide < 2) {
    if (uiButton(ctx, input, 354, 210, 70, 18, 'Tiếp >')) nextSlide = slide + 1;
  } else {
    if (uiButton(ctx, input, 354, 210, 70, 18, 'Vào game', true)) close = true;
  }
  if (uiButton(ctx, input, 200, 210, 80, 18, 'Đóng')) close = true;

  return { nextSlide, close };
}

export function renderMorningModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  report: RadioReport,
  eventText: string
): 'none' | 'start_day' | 'trust_s7' | 'doubt_s7' {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.92)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(36, 22, 408, 226);
  ctx.strokeStyle = PALETTE.warmLight;
  ctx.strokeRect(36.5, 22.5, 407, 225);

  ctx.font = 'bold 11px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText(`BUỔI SÁNG — NGÀY ${state.day}/${state.maxDays}`, 52, 42);

  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = report.isSignal7 ? PALETTE.danger : PALETTE.cleanWater;
  ctx.fillText(report.title, 52, 62);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  let y = wrapText(ctx, report.body, 52, 75, 376, 11);

  y += 8;
  ctx.fillStyle = PALETTE.warning;
  ctx.font = 'bold 8px monospace';
  ctx.fillText('TÌNH HÌNH TÒA NHÀ:', 52, y);
  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textSub;
  y = wrapText(ctx, eventText, 52, y + 12, 376, 11);

  y += 6;
  const recCount = state.npcs.filter((n) => n.recruited && n.alive).length;
  ctx.fillStyle = PALETTE.detailLight;
  ctx.fillText(
    `NPC Tầng 30: ${recCount}/10 (Chỗ nghỉ: ${state.home.restBedsBuilt}/10)  |  Ghi chú: ${state.notesFound.length}/12`,
    52,
    y + 6
  );

  if (uiButton(ctx, input, 165, 214, 150, 20, 'BẮT ĐẦU KHÁM PHÁ', true)) {
    return 'start_day';
  }
  return 'none';
}

export interface InventoryConfirm {
  kind: 'trash' | 'dedupe';
  area?: 'inv' | 'storage';
  index?: number;
  itemName?: string;
  title: string;
  message: string;
}

export interface InventoryUiState {
  tab: 'craft' | 'storage' | 'notes';
  craftPage: number;
  storageCompartment: number;
  hoverInfo: string;
  trashMode: boolean;
  dragCandidate: { area: 'inv' | 'storage'; index: number; startX: number; startY: number } | null;
  isDragging: boolean;
  confirm: InventoryConfirm | null;
}

export interface InventoryUiResult {
  close: boolean;
  autoSort: boolean;
  confirmChoice: 'none' | 'yes' | 'no';
  craftRecipeId: string | null;
  moveFromInv: number | null;
  moveFromStorage: number | null;
  useInvSlot: number | null;
  equipSwapSlot: number | null;
  trashDrop: { area: 'inv' | 'storage'; index: number } | null;
  dragMove: {
    fromArea: 'inv' | 'storage';
    fromIdx: number;
    toArea: 'inv' | 'storage';
    toIdx: number;
  } | null;
}

export function renderInventoryModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  data: GameData,
  ui: InventoryUiState
): InventoryUiResult {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.92)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(16, 14, 448, 242);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(16.5, 14.5, 447, 241);

  const isAtHome = state.player.floor === 30 && state.player.x <= 176;
  if (ui.tab === 'storage' && !isAtHome) ui.tab = 'craft';
  ui.storageCompartment = Math.max(0, Math.min(7, ui.storageCompartment));

  const res: InventoryUiResult = {
    close: false,
    autoSort: false,
    confirmChoice: 'none',
    craftRecipeId: null,
    moveFromInv: null,
    moveFromStorage: null,
    useInvSlot: null,
    equipSwapSlot: null,
    trashDrop: null,
    dragMove: null
  };

  const blockedByConfirm = ui.confirm !== null;

  ctx.font = 'bold 9px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText(state.player.hasBackpack ? 'BALO (30 Ô)' : 'TÚI ĐỒ', 24, 30);

  if (
    uiButton(ctx, input, 134, 19, 54, 15, 'Chế tạo', ui.tab === 'craft', blockedByConfirm) &&
    !blockedByConfirm
  ) {
    ui.tab = 'craft';
  }
  if (
    uiButton(
      ctx,
      input,
      192,
      19,
      58,
      15,
      'Kho nhà',
      ui.tab === 'storage',
      !isAtHome || blockedByConfirm
    ) &&
    !blockedByConfirm
  ) {
    ui.tab = 'storage';
  }
  if (!blockedByConfirm && input.isMouseIn(192, 19, 58, 15) && !isAtHome) {
    ui.hoverInfo = 'Chỉ mở được Kho nhà (Tủ 8 ngăn) khi đứng trong Căn hộ 3001!';
  }
  if (
    uiButton(
      ctx,
      input,
      254,
      19,
      66,
      15,
      `Ghi chú(${state.notesFound.length})`,
      ui.tab === 'notes',
      blockedByConfirm
    ) &&
    !blockedByConfirm
  ) {
    ui.tab = 'notes';
  }
  if (
    uiButton(ctx, input, 324, 19, 68, 15, 'Sắp xếp', false, blockedByConfirm) &&
    !blockedByConfirm
  ) {
    res.autoSort = true;
  }
  if (uiButton(ctx, input, 396, 19, 58, 15, 'Đóng[Tab]', false, blockedByConfirm) && !blockedByConfirm) {
    res.close = true;
  }

  // Left: Backpack (8 slots default, 30 slots with Balo) + Trash Can icon
  const invLen = state.player.inventory.length;
  const hasBigBag = invLen > 8;
  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = ui.trashMode ? PALETTE.danger : PALETTE.textMain;
  ctx.fillText(
    ui.trashMode
      ? 'CHẾ ĐỘ XÓA (Click đồ)'
      : ui.tab === 'storage'
        ? 'Túi (Kéo / Click: Cất)'
        : 'Túi (Kéo / Click: Dùng)',
    24,
    47
  );

  // Trash Can icon button in Backpack panel
  const trashX = 158;
  const trashY = 36;
  const trashW = 22;
  const trashH = 16;
  const trashHovered = !blockedByConfirm && input.isMouseIn(trashX, trashY, trashW, trashH);
  ctx.fillStyle = ui.trashMode || (ui.isDragging && trashHovered) ? '#441d24' : PALETTE.wall;
  ctx.fillRect(trashX, trashY, trashW, trashH);
  ctx.strokeStyle =
    ui.trashMode || trashHovered ? PALETTE.danger : PALETTE.detailLight;
  ctx.strokeRect(trashX + 0.5, trashY + 0.5, trashW - 1, trashH - 1);
  drawTrashIcon(ctx, trashX + 4, trashY + 1, ui.trashMode || trashHovered);
  if (trashHovered) {
    ui.hoverInfo =
      'Thùng rác: Kéo vật phẩm vào đây để vứt bỏ, hoặc click để bật chế độ xóa. Giữ Shift để xóa ngay!';
    if (input.mouseClicked && !ui.isDragging) {
      ui.trashMode = !ui.trashMode;
    }
  }

  const cols = hasBigBag ? 6 : 4;
  const slotW = hasBigBag ? 24 : 32;
  const slotH = hasBigBag ? 24 : 28;
  const stepX = hasBigBag ? 26 : 38;
  const stepY = hasBigBag ? 26 : 34;

  let hoveredTarget: { area: 'inv' | 'storage'; index: number } | null = null;

  for (let i = 0; i < invLen; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const sx = 24 + col * stepX;
    const sy = 55 + row * stepY;
    const stack = state.player.inventory[i];
    const hovered = !blockedByConfirm && input.isMouseIn(sx, sy, slotW, slotH);
    if (hovered) hoveredTarget = { area: 'inv', index: i };

    const isDragOrigin = ui.isDragging && ui.dragCandidate?.area === 'inv' && ui.dragCandidate.index === i;

    ctx.fillStyle =
      i === state.player.selectedSlot ? PALETTE.moss : hovered ? PALETTE.wallLight : PALETTE.wall;
    ctx.fillRect(sx, sy, slotW, slotH);
    ctx.strokeStyle =
      hovered || i === state.player.selectedSlot ? PALETTE.warmLight : PALETTE.detailLight;
    ctx.strokeRect(sx + 0.5, sy + 0.5, slotW - 1, slotH - 1);

    if (stack && !isDragOrigin) {
      drawItemIcon(ctx, stack.id, sx + Math.floor((slotW - 16) / 2), sy + 2);
      ctx.font = '7px monospace';
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText(`x${stack.count}`, sx + slotW - 14, sy + slotH - 3);
      const def = data.items[stack.id];
      if (hovered && def && !ui.isDragging) {
        ui.hoverInfo = `${def.name}: ${def.description}`;
      }
      if (hovered && input.mouseClicked) {
        ui.dragCandidate = { area: 'inv', index: i, startX: input.mouseX, startY: input.mouseY };
        ui.isDragging = false;
      } else if (hovered && input.rightClicked && !ui.isDragging) {
        res.equipSwapSlot = i;
      }
    }
  }

  // Info box bottom left
  const infoY = hasBigBag ? 189 : 130;
  const infoH = hasBigBag ? 59 : 114;
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(24, infoY, 156, infoH);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(24.5, infoY + 0.5, 155, infoH - 1);
  ctx.font = '7px monospace';
  ctx.fillStyle = PALETTE.textSub;
  wrapText(ctx, ui.hoverInfo || 'Kéo thả đồ vật để sắp xếp, hoặc di chuột xem mô tả.', 29, infoY + 11, 146, 10);

  // Right panel
  if (ui.tab === 'craft') {
    const pageSize = 8;
    const totalPages = Math.max(1, Math.ceil(data.recipes.length / pageSize));
    ui.craftPage = Math.max(0, Math.min(totalPages - 1, ui.craftPage));

    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = state.player.freeCraft ? PALETTE.warning : PALETTE.textMain;
    ctx.fillText(
      state.player.freeCraft
        ? `Chế tạo MIỄN PHÍ (${ui.craftPage + 1}/${totalPages})`
        : `Công thức chế tạo (${ui.craftPage + 1}/${totalPages})`,
      190,
      48
    );

    if (
      uiButton(ctx, input, 386, 38, 30, 14, '<', false, ui.craftPage === 0 || blockedByConfirm) &&
      !blockedByConfirm
    ) {
      ui.craftPage -= 1;
    }
    if (
      uiButton(
        ctx,
        input,
        420,
        38,
        34,
        14,
        '>',
        false,
        ui.craftPage >= totalPages - 1 || blockedByConfirm
      ) &&
      !blockedByConfirm
    ) {
      ui.craftPage += 1;
    }

    const slice = data.recipes.slice(ui.craftPage * pageSize, (ui.craftPage + 1) * pageSize);
    let ry = 56;
    for (const r of slice) {
      const check = canCraftRecipe(r, state);
      const reqText = r.inputs
        .map((inp) => `${data.items[inp.item]?.name ?? inp.item}x${inp.count}`)
        .join(' + ');
      const shortReq = r.inputs
        .map((inp) => `${(data.items[inp.item]?.name ?? inp.item).slice(0, 6)}x${inp.count}`)
        .join('+');
      const label = `${r.name} [${shortReq}]`;
      if (
        uiButton(ctx, input, 190, ry, 264, 21, label.slice(0, 44), false, !check.ok || blockedByConfirm) &&
        !blockedByConfirm
      ) {
        res.craftRecipeId = r.id;
      }
      if (!blockedByConfirm && input.isMouseIn(190, ry, 264, 21) && !ui.isDragging) {
        ui.hoverInfo = check.ok
          ? `${r.name}: Cần ${reqText}`
          : `${r.name} (${check.reason}): Cần ${reqText}`;
      }
      ry += 23;
    }
  } else if (ui.tab === 'storage') {
    const usedTotal = state.home.storage.filter((s) => s !== null).length;
    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = PALETTE.cleanWater;
    ctx.fillText(`Tủ 8 ngăn (${usedTotal}/${state.home.storage.length} ô) — Kéo/Click`, 190, 48);

    for (let c = 0; c < 8; c++) {
      const cx = 190 + c * 33;
      if (
        uiButton(
          ctx,
          input,
          cx,
          54,
          30,
          14,
          `Ng${c + 1}`,
          ui.storageCompartment === c,
          blockedByConfirm
        ) &&
        !blockedByConfirm
      ) {
        ui.storageCompartment = c;
      }
    }

    const startIdx = ui.storageCompartment * 25;
    for (let j = 0; j < 25; j++) {
      const idx = startIdx + j;
      const col = j % 5;
      const row = Math.floor(j / 5);
      const sx = 194 + col * 51;
      const sy = 73 + row * 34;
      const stack = state.home.storage[idx];
      const hovered = !blockedByConfirm && input.isMouseIn(sx, sy, 46, 30);
      if (hovered) hoveredTarget = { area: 'storage', index: idx };

      const isDragOrigin =
        ui.isDragging && ui.dragCandidate?.area === 'storage' && ui.dragCandidate.index === idx;

      ctx.fillStyle = hovered ? PALETTE.wallLight : PALETTE.wall;
      ctx.fillRect(sx, sy, 46, 30);
      ctx.strokeStyle = hovered ? PALETTE.warmLight : PALETTE.detailLight;
      ctx.strokeRect(sx + 0.5, sy + 0.5, 45, 29);

      if (stack && !isDragOrigin) {
        drawItemIcon(ctx, stack.id, sx + 6, sy + 7);
        ctx.font = '7px monospace';
        ctx.fillStyle = PALETTE.textMain;
        ctx.fillText(`x${stack.count}`, sx + 25, sy + 20);
        const def = data.items[stack.id];
        if (hovered && def && !ui.isDragging) {
          ui.hoverInfo = `${def.name}: ${def.description}`;
        }
        if (hovered && input.mouseClicked) {
          ui.dragCandidate = { area: 'storage', index: idx, startX: input.mouseX, startY: input.mouseY };
          ui.isDragging = false;
        }
      }
    }
  } else {
    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = PALETTE.warmLight;
    ctx.fillText('Ghi chú đã thu thập', 190, 48);
    let ny = 60;
    if (state.notesFound.length === 0) {
      ctx.font = '8px monospace';
      ctx.fillStyle = PALETTE.textSub;
      ctx.fillText('Chưa tìm thấy ghi chú nào trong các căn hộ.', 190, 70);
    } else {
      const recent = state.notesFound.slice(-4);
      for (const nid of recent) {
        const note = data.notes.find((n) => n.id === nid);
        if (!note) continue;
        ctx.font = 'bold 8px monospace';
        ctx.fillStyle = PALETTE.cleanWater;
        ctx.fillText(note.title, 190, ny);
        ctx.font = '8px monospace';
        ctx.fillStyle = PALETTE.textMain;
        ny = wrapText(ctx, note.text, 190, ny + 10, 260, 10) + 6;
      }
    }
  }

  // Handle Drag & Drop + Single Click resolution
  if (!blockedByConfirm) {
    if (input.mouseDown && ui.dragCandidate) {
      const dist = Math.hypot(
        input.mouseX - ui.dragCandidate.startX,
        input.mouseY - ui.dragCandidate.startY
      );
      if (dist > 4) ui.isDragging = true;
    }

    if (ui.isDragging && ui.dragCandidate) {
      const srcSlots =
        ui.dragCandidate.area === 'inv' ? state.player.inventory : state.home.storage;
      const draggedStack = srcSlots[ui.dragCandidate.index];
      if (draggedStack) {
        const mx = Math.round(input.mouseX - 9);
        const my = Math.round(input.mouseY - 9);
        ctx.fillStyle = 'rgba(27, 26, 42, 0.85)';
        ctx.fillRect(mx - 2, my - 2, 20, 20);
        ctx.strokeStyle = trashHovered ? PALETTE.danger : PALETTE.warmLight;
        ctx.strokeRect(mx - 1.5, my - 1.5, 19, 19);
        drawItemIcon(ctx, draggedStack.id, mx, my);
        if (draggedStack.count > 1) {
          ctx.font = '7px monospace';
          ctx.fillStyle = PALETTE.textMain;
          ctx.fillText(`x${draggedStack.count}`, mx + 8, my + 16);
        }
      }
    }

    if (input.mouseReleased && ui.dragCandidate) {
      const cand = ui.dragCandidate;
      if (ui.isDragging) {
        if (trashHovered) {
          res.trashDrop = { area: cand.area, index: cand.index };
        } else if (hoveredTarget) {
          res.dragMove = {
            fromArea: cand.area,
            fromIdx: cand.index,
            toArea: hoveredTarget.area,
            toIdx: hoveredTarget.index
          };
        }
      } else {
        // Quick click (without dragging)
        if (ui.trashMode) {
          res.trashDrop = { area: cand.area, index: cand.index };
        } else if (cand.area === 'inv') {
          const stack = state.player.inventory[cand.index];
          const def = stack ? data.items[stack.id] : null;
          if (ui.tab === 'storage') res.moveFromInv = cand.index;
          else if (def?.use) res.useInvSlot = cand.index;
          else res.equipSwapSlot = cand.index;
        } else {
          res.moveFromStorage = cand.index;
        }
      }
      ui.dragCandidate = null;
      ui.isDragging = false;
    }
  }

  // Confirmation overlay (Trash confirm or Single-stack duplicate confirm)
  if (ui.confirm) {
    ctx.fillStyle = 'rgba(15, 14, 23, 0.78)';
    ctx.fillRect(16, 14, 448, 242);
    ctx.fillStyle = PALETTE.bgDark;
    ctx.fillRect(92, 68, 296, 134);
    ctx.strokeStyle = ui.confirm.kind === 'trash' ? PALETTE.danger : PALETTE.warmLight;
    ctx.strokeRect(92.5, 68.5, 295, 133);

    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = ui.confirm.kind === 'trash' ? PALETTE.danger : PALETTE.warmLight;
    ctx.fillText(ui.confirm.title, 108, 88);

    ctx.font = '8px monospace';
    ctx.fillStyle = PALETTE.textMain;
    wrapText(ctx, ui.confirm.message, 108, 106, 264, 12);

    if (uiButton(ctx, input, 114, 170, 114, 20, 'Có', true)) {
      res.confirmChoice = 'yes';
    }
    if (uiButton(ctx, input, 252, 170, 114, 20, 'Không')) {
      res.confirmChoice = 'no';
    }
  }

  return res;
}

export function renderNpcModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  npc: NpcState
): 'none' | 'recruit' | 'give_water' | 'give_food' | 'give_med' | 'chat' | 'prev' | 'next' | 'close' {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.9)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(46, 26, 388, 216);
  ctx.strokeStyle = PALETTE.cleanWater;
  ctx.strokeRect(46.5, 26.5, 387, 215);

  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = PALETTE.cleanWater;
  ctx.fillText(`${npc.name.toUpperCase()} — ${npc.role}`, 62, 46);

  const recruitedList = state.npcs.filter((n) => n.recruited && n.alive);
  if (npc.recruited && recruitedList.length > 1) {
    if (uiButton(ctx, input, 342, 34, 34, 15, '<')) return 'prev';
    if (uiButton(ctx, input, 380, 34, 34, 15, '>')) return 'next';
  }

  ctx.font = '8px monospace';
  if (!npc.recruited) {
    ctx.fillStyle = PALETTE.textMain;
    wrapText(
      ctx,
      `"May quá có người tới! Tầng dưới nguy hiểm quá... Hãy đưa tôi lên Tầng 30 an toàn cùng mọi người nhé!"`,
      62,
      68,
      356,
      12
    );
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText(
      `Hiện có ${recruitedList.length}/10 người ở Tầng 30 | Chỗ nghỉ đã xây: ${state.home.restBedsBuilt}/10`,
      62,
      112
    );

    if (uiButton(ctx, input, 62, 140, 356, 24, 'Mời lên Tầng 30 sống cùng (An toàn)', true)) {
      return 'recruit';
    }
    if (uiButton(ctx, input, 190, 206, 100, 18, 'Đóng')) return 'close';
    return 'none';
  }

  // Living on Floor 30: Care UI
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(
    `Máu: ${Math.round(npc.hp)}/100 | Đồ hộp: ${npc.foodCansToday}/${npc.foodCansNeeded} | Nước: ${npc.waterBottlesToday}/${npc.waterBottlesNeeded} chai`,
    62,
    64
  );
  ctx.fillStyle = PALETTE.detailLight;
  ctx.fillText(
    `Chỗ nghỉ Tầng 30: ${recruitedList.length} người / ${state.home.restBedsBuilt} giường (Cần 2 đồ hộp + 5 nước/ngày)`,
    62,
    78
  );

  const hasCleanWater = countItem(state.player.inventory, 'water_clean') >= 1;
  const hasFood = countItem(state.player.inventory, 'canned_food') >= 1;
  const hasBandage = countItem(state.player.inventory, 'bandage') >= 1;

  if (
    uiButton(
      ctx,
      input,
      62,
      92,
      356,
      20,
      `Cho uống 1 Nước sạch (${npc.waterBottlesToday}/${npc.waterBottlesNeeded} chai, nhận 1 Chai rỗng)`,
      false,
      !hasCleanWater || npc.waterBottlesToday >= npc.waterBottlesNeeded
    )
  ) {
    return 'give_water';
  }
  if (
    uiButton(
      ctx,
      input,
      62,
      116,
      356,
      20,
      `Cho ăn 1 Đồ hộp (${npc.foodCansToday}/${npc.foodCansNeeded} hộp hôm nay)`,
      false,
      !hasFood || npc.foodCansToday >= npc.foodCansNeeded
    )
  ) {
    return 'give_food';
  }
  if (
    uiButton(
      ctx,
      input,
      62,
      140,
      356,
      20,
      `Băng bó chữa thương (1 Băng gạc) → +40 Máu`,
      false,
      !hasBandage || npc.hp >= 100
    )
  ) {
    return 'give_med';
  }
  if (
    uiButton(
      ctx,
      input,
      62,
      164,
      356,
      20,
      npc.caredToday
        ? 'Đã trò chuyện an ủi hôm nay'
        : !state.player.hasBackpack
          ? 'Động viên & An ủi (+Tinh thần & Tặng Balo 30 ô / 8 xác!)'
          : 'Trò chuyện & Động viên (+8 Tinh thần)',
      false,
      npc.caredToday
    )
  ) {
    return 'chat';
  }
  if (uiButton(ctx, input, 190, 204, 100, 18, 'Rời đi')) return 'close';

  return 'none';
}

export function renderNightOverlay(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState
): 'none' | 'repair' {
  const maxHp = DOOR_MAX_HP[state.home.doorLevel];
  const pct = Math.max(0, state.home.doorHp / maxHp);

  ctx.fillStyle = 'rgba(15, 14, 23, 0.85)';
  ctx.fillRect(104, 32, 272, 90);
  ctx.strokeStyle = PALETTE.danger;
  ctx.strokeRect(104.5, 32.5, 271, 89);

  ctx.font = 'bold 9px monospace';
  ctx.fillStyle = PALETTE.danger;
  ctx.fillText(`ĐÊM NGÀY ${state.day} — ${state.nightState.attackers} ZOMBIE ĐANG ĐẬP CỬA!`, 116, 49);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  const leftSec = Math.max(0, Math.ceil(state.nightState.duration - state.nightState.elapsed));
  ctx.fillText(`Cửa còn: ${Math.round(state.home.doorHp)}/${maxHp} HP  |  Sáng sau: ${leftSec}s`, 116, 65);

  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(116, 72, 248, 8);
  ctx.fillStyle = pct < 0.3 ? PALETTE.danger : PALETTE.warning;
  ctx.fillRect(117, 73, Math.round(246 * pct), 6);

  if (uiButton(ctx, input, 116, 88, 130, 20, 'Sửa cửa (1 Ván + 2 Đinh)')) {
    return 'repair';
  }
  ctx.font = '7px monospace';
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText('Mẹo: Dùng phím 1-8 + Q để ăn/uống/băng bó', 116, 116);
  return 'none';
}

export function renderSummaryModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState
): 'none' | 'help' | 'selfish' | 'hope' {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.94)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(36, 20, 408, 230);
  ctx.strokeStyle = PALETTE.cleanWater;
  ctx.strokeRect(36.5, 20.5, 407, 229);

  ctx.font = 'bold 11px monospace';
  ctx.fillStyle = PALETTE.cleanWater;
  ctx.fillText(`TỔNG KẾT ĐÊM NGÀY ${state.day}`, 54, 42);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  wrapText(ctx, state.nightState.summaryText, 54, 58, 372, 11);

  ctx.fillStyle = PALETTE.warmLight;
  ctx.font = 'bold 8px monospace';
  ctx.fillText('NHẬT KÝ CUỐI NGÀY (Chọn 1 dòng để lưu tiến trình):', 54, 112);

  let y = 124;
  for (const opt of JOURNAL_OPTIONS) {
    if (uiButton(ctx, input, 54, y, 372, 28, opt.label.slice(0, 56))) {
      return opt.id;
    }
    ctx.font = '7px monospace';
    ctx.fillStyle = PALETTE.textSub;
    ctx.fillText(`→ ${opt.effectText}`, 62, y + 36);
    y += 42;
  }

  return 'none';
}

export function renderEndingScreen(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  ending: EndingType,
  title: string,
  description: string
): 'none' | 'restart' | 'title' {
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(34, 24, 412, 222);
  ctx.strokeStyle = ending === 'A' || ending === 'D' ? PALETTE.cleanWater : PALETTE.danger;
  ctx.strokeRect(34.5, 24.5, 411, 221);

  ctx.font = 'bold 12px monospace';
  ctx.fillStyle = ending === 'A' || ending === 'D' ? PALETTE.cleanWater : PALETTE.danger;
  ctx.fillText(title, 52, 50);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  const nextY = wrapText(ctx, description, 52, 72, 376, 12) + 12;

  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText('THỐNG KÊ CHUYẾN SINH TỒN:', 52, nextY);
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText(`• Số ngày sống sót: ${Math.min(state.day, state.maxDays)}/${state.maxDays}`, 52, nextY + 14);
  ctx.fillText(`• Vật phẩm đã nhặt: ${state.statsLog.itemsLooted}  |  Zombie đã hạ: ${state.statsLog.zombiesKilled}`, 52, nextY + 26);
  ctx.fillText(`• Ghi chú đọc được: ${state.notesFound.length}/12  |  Giúp bà Hạnh: ${state.flags.helpedNeighbor} lần`, 52, nextY + 38);

  if (uiButton(ctx, input, 88, 210, 130, 22, 'CHƠI LẠI', true)) return 'restart';
  if (uiButton(ctx, input, 260, 210, 130, 22, 'MÀN HÌNH CHÍNH')) return 'title';
  return 'none';
}

export function renderSettingsModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  settings: SettingsState,
  rebindingKey: keyof KeyBindings | null
): {
  close: boolean;
  changed: boolean;
  startRebind: keyof KeyBindings | null;
} {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.94)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(48, 20, 384, 230);
  ctx.strokeStyle = PALETTE.warmLight;
  ctx.strokeRect(48.5, 20.5, 383, 229);

  let changed = false;
  let close = false;
  let startRebind: keyof KeyBindings | null = null;

  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText('CÀI ĐẶT & TRỢ NĂNG', 64, 40);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(`Âm lượng SFX: ${Math.round(settings.sfxVolume * 100)}%`, 64, 62);
  if (uiButton(ctx, input, 200, 52, 24, 15, '-')) {
    settings.sfxVolume = Math.max(0, Math.round((settings.sfxVolume - 0.1) * 10) / 10);
    changed = true;
  }
  if (uiButton(ctx, input, 228, 52, 24, 15, '+')) {
    settings.sfxVolume = Math.min(1, Math.round((settings.sfxVolume + 0.1) * 10) / 10);
    changed = true;
  }

  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(`Âm lượng Nhạc: ${Math.round(settings.musicVolume * 100)}%`, 64, 82);
  if (uiButton(ctx, input, 200, 72, 24, 15, '-')) {
    settings.musicVolume = Math.max(0, Math.round((settings.musicVolume - 0.1) * 10) / 10);
    changed = true;
  }
  if (uiButton(ctx, input, 228, 72, 24, 15, '+')) {
    settings.musicVolume = Math.min(1, Math.round((settings.musicVolume + 0.1) * 10) / 10);
    changed = true;
  }

  if (
    uiButton(
      ctx,
      input,
      64,
      96,
      176,
      18,
      `Phụ đề âm thanh: ${settings.subtitles ? 'BẬT' : 'TẮT'}`,
      settings.subtitles
    )
  ) {
    settings.subtitles = !settings.subtitles;
    changed = true;
  }
  if (
    uiButton(
      ctx,
      input,
      250,
      96,
      166,
      18,
      `Chế độ mù màu: ${settings.colorblindMode ? 'BẬT' : 'TẮT'}`,
      settings.colorblindMode
    )
  ) {
    settings.colorblindMode = !settings.colorblindMode;
    changed = true;
  }
  if (
    uiButton(
      ctx,
      input,
      64,
      118,
      176,
      18,
      `Giảm rung màn hình: ${settings.reduceMotion ? 'BẬT' : 'TẮT'}`,
      settings.reduceMotion
    )
  ) {
    settings.reduceMotion = !settings.reduceMotion;
    changed = true;
  }

  // Keybindings
  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText(
    rebindingKey ? `Nhấn phím mới cho [${rebindingKey}]...` : 'Đổi phím (Click nút để gán lại):',
    64,
    152
  );

  const keyList: Array<[keyof KeyBindings, string]> = [
    ['left', 'Trái'],
    ['right', 'Phải'],
    ['up', 'Lên'],
    ['down', 'Xuống'],
    ['interact', 'Tương tác'],
    ['flashlight', 'Đèn pin'],
    ['use', 'Dùng đồ'],
    ['inventory', 'Túi đồ']
  ];
  keyList.forEach(([k, label], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = 64 + col * 180;
    const by = 158 + row * 18;
    const btnText = `${label}: ${settings.bindings[k].replace('Key', '')}`;
    if (uiButton(ctx, input, bx, by, 170, 15, btnText, rebindingKey === k)) {
      startRebind = k;
    }
  });

  if (uiButton(ctx, input, 332, 226, 84, 18, 'Xong', true)) close = true;

  return { close, changed, startRebind };
}

export function renderDebugModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  targetDay: number
): {
  action: 'none' | 'close' | 'heal' | 'give_kit' | 'skip_day' | 'to_day30' | 'to_day' | 'set_target_day' | 'clear_zombies';
  targetDay?: number;
} {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.88)';
  ctx.fillRect(280, 24, 190, 200);
  ctx.strokeStyle = PALETTE.warning;
  ctx.strokeRect(280.5, 24.5, 189, 199);

  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = PALETTE.warning;
  ctx.fillText(`DEBUG (~) | Seed: ${state.seed}`, 290, 38);
  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText(`Zombies: ${state.zombies.length} | FlagHelp: ${state.flags.helpedNeighbor}`, 290, 50);

  if (uiButton(ctx, input, 290, 58, 170, 18, 'Hồi đầy tất cả chỉ số')) return { action: 'heal' };
  if (uiButton(ctx, input, 290, 80, 170, 18, '+ Bộ đồ (Radio/Kìm/Súng/Đạn)'))
    return { action: 'give_kit' };
  if (uiButton(ctx, input, 290, 102, 170, 18, 'Tua nhanh đến Đêm')) return { action: 'skip_day' };

  // Jump to custom day: [-] [Đến ngày N] [+] [Đến]
  if (uiButton(ctx, input, 290, 124, 18, 18, '-')) {
    return { action: 'set_target_day', targetDay: Math.max(1, targetDay - 1) };
  }
  ctx.fillStyle = PALETTE.bgDarkest;
  ctx.fillRect(310, 124, 68, 18);
  ctx.strokeStyle = PALETTE.wallLight;
  ctx.strokeRect(310.5, 124.5, 67, 17);
  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  ctx.fillText(`Ngày ${targetDay}`, 325, 136);
  if (uiButton(ctx, input, 380, 124, 18, 18, '+')) {
    return { action: 'set_target_day', targetDay: Math.min(30, targetDay + 1) };
  }
  if (uiButton(ctx, input, 402, 124, 58, 18, 'Đến', true)) {
    return { action: 'to_day', targetDay };
  }

  if (uiButton(ctx, input, 290, 146, 170, 18, 'Nhảy tới Ngày 30')) return { action: 'to_day30' };
  if (uiButton(ctx, input, 290, 168, 170, 18, 'Xóa hết Zombie hiện tại'))
    return { action: 'clear_zombies' };
  if (uiButton(ctx, input, 290, 194, 170, 18, 'Đóng Debug')) return { action: 'close' };
  return { action: 'none' };
}

export function renderSurvivalGuideModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  page: number
): { nextPage: number; close: boolean } {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.92)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(32, 18, 416, 234);
  ctx.strokeStyle = PALETTE.warmLight;
  ctx.strokeRect(32.5, 18.5, 415, 233);

  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = PALETTE.warmLight;
  ctx.fillText('SỔ TAY HƯỚNG DẪN SỐNG SÓT (ĐẦU GIƯỜNG)', 48, 38);

  let nextPage = Math.max(0, Math.min(3, page));
  const tabs = ['1. Sinh tồn', '2. Mái & Nước', '3. 10 NPC', '4. Chiến đấu'];
  for (let i = 0; i < tabs.length; i++) {
    if (uiButton(ctx, input, 48 + i * 96, 46, 90, 16, tabs[i], nextPage === i)) {
      nextPage = i;
    }
  }

  const sections: string[][] = [
    [
      '• Bạn là cựu quân nhân bị kẹt tại Căn hộ 3001 (Tầng 30) với Súng ngắn và 17 viên đạn. Quầy bảo vệ Tầng 1 (101) có thêm Súng săn!',
      '• Tầng 29 và 30 là vùng an toàn: zombie không thể leo lên. Tầng 1–5 có mật độ zombie rất cao; Sảnh Tầng 1 spawn zombie liên tục! Mục tiêu: sống sót đủ 30 ngày.',
      '• Theo dõi Sơ đồ Tòa nhà 30 tầng ở mép phải màn hình: Xanh lá = NPC chờ cứu, Vàng = Rương tiếp tế hành lang (nhấn [F] để mở), Đỏ = Zombie.',
      '• Nhấn giữ W/S ở cầu thang giữa để lên xuống nhanh giữa 30 tầng và Sân thượng.'
    ],
    [
      '• Hạ zombie → nhấn [E] nhặt xác (tối đa 4 xác/lần, hoặc 8 xác khi có Balo lớn).',
      '• Lên Sân thượng (Mái): nạp xác vào Lò nung (1p30/xác) hoặc cho Than vào đốt (3 phút/viên).',
      '• Chế tạo Chậu hứng mưa đặt trên mái để thu Nước bẩn vào Chai rỗng, rồi cho vào Nồi đun (20 giây/chai Nước sạch).',
      '• Mỗi người sống sót ở Tầng 30 cần 2 Đồ hộp và 5 chai Nước sạch/ngày. Khi uống xong họ sẽ trả lại bạn Chai rỗng!'
    ],
    [
      '• 10 người sống sót ẩn náu trong các phòng đóng cửa từ Tầng 10–28 (không có ai ở 5 tầng cuối). Cẩn thận: mở cửa phòng khi có zombie gần đó sẽ khiến zombie tấn công NPC!',
      '• Nhấn [Q] để cứu NPC mời lên Tầng 30, [F] để lục soát phòng/mở rương. Vào Tab → Chế tạo để xây Chỗ nghỉ NPC (tối đa 10 giường) và theo dõi 2 thanh Đói & Khát trên đầu NPC (2 Đồ hộp + 5 Nước sạch/ngày).',
      '• Đừng quên chọn "Động viên & An ủi" với mọi người ở khu nghỉ Tầng 30 để nhận Balo 30 ô & mang được 8 xác zombie!'
    ],
    [
      '• Click chuột trái để bắn súng hoặc đánh cận chiến. Đứng yên hoặc rón rén (Shift) bắn trúng có tỉ lệ CHÍ MẠNG x1.5!',
      '• Tiếng súng nổ cực ồn, thu hút zombie các tầng kế bên. Hãy tận dụng Chai thủy tinh / Loa nghi binh để đánh lạc hướng.',
      '• Ngày 30: Bật Radio đầu giường xác nhận tần số BÌNH MINH 30, rồi mang Radio lên Sân thượng phát tín hiệu đón trực thăng cho cả đội!'
    ]
  ];

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  let cy = 78;
  for (const line of sections[nextPage]) {
    cy = wrapText(ctx, line, 48, cy, 384, 12) + 8;
  }

  let close = false;
  if (uiButton(ctx, input, 190, 222, 100, 18, 'Đóng sổ tay [Esc]', true)) {
    close = true;
  }
  return { nextPage, close };
}

export function renderBedsideRadioModal(
  ctx: CanvasRenderingContext2D,
  input: InputManager,
  state: GameState,
  report: RadioReport
): 'none' | 'take_radio' | 'trust_s7' | 'doubt_s7' | 'close' {
  ctx.fillStyle = 'rgba(15, 14, 23, 0.92)';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  ctx.fillStyle = PALETTE.bgDark;
  ctx.fillRect(44, 24, 392, 222);
  ctx.strokeStyle = report.isSignal7 ? PALETTE.danger : PALETTE.cleanWater;
  ctx.strokeRect(44.5, 24.5, 391, 221);

  ctx.font = 'bold 10px monospace';
  ctx.fillStyle = PALETTE.cleanWater;
  ctx.fillText('ĐÀI RADIO ĐẦU GIƯỜNG — TẦN SỐ 144.8 MHz', 60, 44);

  ctx.font = 'bold 8px monospace';
  ctx.fillStyle = report.isSignal7 ? PALETTE.danger : PALETTE.warmLight;
  ctx.fillText(report.title, 60, 64);

  ctx.font = '8px monospace';
  ctx.fillStyle = PALETTE.textMain;
  const cy = wrapText(ctx, report.body, 60, 78, 360, 11) + 10;

  ctx.fillStyle = PALETTE.textSub;
  ctx.fillText(
    `Ngày hiện tại: ${state.day}/30  |  Pin: ${Math.round(state.player.batteryCharge)}%  |  Tín hiệu cứu hộ: ${
      state.day >= 30 ? 'ĐANG MỞ (LÊN MÁI!)' : `Còn ${30 - state.day} ngày`
    }`,
    60,
    cy
  );

  const hasPortableRadio = countItem(state.player.inventory, 'radio') > 0;
  if (
    uiButton(
      ctx,
      input,
      60,
      174,
      360,
      20,
      hasPortableRadio ? 'Đã có Radio trong túi' : 'Lấy Radio cầm tay mang đi',
      false,
      hasPortableRadio
    )
  ) {
    return 'take_radio';
  }

  if (uiButton(ctx, input, 190, 214, 100, 18, 'Tắt Radio [Esc]')) return 'close';
  return 'none';
}
