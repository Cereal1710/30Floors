import {
  BRIDGE_FLOOR,
  FLOOR_TILES_WIDTH,
  GAME_MIN_PER_REAL_SEC,
  HOTEL_F1_LOCKED_DOOR_X,
  HOTEL_MAX_FLOOR,
  HOTEL_OFFSET_TILES,
  HOTEL_ROOF_FLOOR,
  HOTEL_STAIRS_TILE_X,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  MAX_FLOOR,
  MIN_FLOOR,
  PALETTE,
  PLAYER_BASE_SPEED,
  PLAYER_RUN_SPEED,
  PLAYER_SNEAK_SPEED,
  POLICE_CAR_X,
  ROOF_FLOOR,
  STAIRS_TILE_X,
  STREET_MIN_X,
  SURVIVOR_BASE_MAX,
  TILE_SIZE,
  TIME_NIGHT_MIN,
  TIME_START_MIN,
  TIME_SUNSET_MIN,
  WORLD_TOTAL_TILES_WIDTH
} from './config';
import { AudioEngine } from './core/audio';
import { InputManager } from './core/input';
import {
  clearSavedGame,
  hasSavedGame,
  loadGame,
  loadSettings,
  saveGame,
  saveSettings,
  storageWarning
} from './core/save';
import {
  applyNpcNightSurvival,
  createDefaultPoliceChest,
  createNewGameState,
  getBuildingAtX,
  getHotelLockerPositions,
  getNearestDoor,
  getRoomAt,
  isDoorBlockingAt,
  isNpcCritical,
  rollHanhQuest,
  rollHanhReward,
  spawnDailySupplies,
  spawnDayZombies,
  spawnSingleZombie
} from './systems/building';
import { executeCraft } from './systems/crafting';
import {
  addItem,
  agePerishables,
  countItem,
  dedupeSingleStackItems,
  findSingleStackDuplicates,
  moveSlot,
  removeItem,
  sortSlots,
  swapOrStackSlot
} from './systems/inventory';
import { NoiseSystem } from './systems/noise';
import { clampStat, updateStatsContinuous, useInventorySlot } from './systems/stats';
import {
  applyJournalChoice,
  applyMorningEventEffects,
  evaluateGameEnding,
  getDailyRadioReport,
  RadioReport,
  rollDailyEvent
} from './systems/story';
import { updateZombies } from './systems/zombies';
import {
  BulletTracer,
  Difficulty,
  EndingType,
  FloatingText,
  GameData,
  GameState,
  KeyBindings,
  Particle,
  SettingsState,
  ThrownDecoy
} from './types';
import { renderHud } from './ui/hud';
import {
  InventoryUiState,
  renderBedsideRadioModal,
  renderDebugModal,
  renderEndingScreen,
  renderInventoryModal,
  renderModeSelectScreen,
  renderMorningModal,
  renderNpcModal,
  renderPoliceChestModal,
  renderSettingsModal,
  renderSummaryModal,
  renderSurvivalGuideModal,
  renderTitleScreen,
  renderTutorialModal,
  renderWorldMapModal,
  uiButton,
  wrapText
} from './ui/overlays';
import { floorToBaseY, renderWorld } from './ui/worldRenderer';

type ScreenMode =
  | 'mode_select'
  | 'title'
  | 'tutorial'
  | 'morning'
  | 'play'
  | 'rescue_cutscene'
  | 'summary'
  | 'ending';

export class Floor30Game {
  private ctx: CanvasRenderingContext2D;
  private data: GameData;
  private input: InputManager;
  private settings: SettingsState;
  private audio: AudioEngine;
  private noise = new NoiseSystem();

  private screen: ScreenMode = 'mode_select';
  private showMpNotice = false;
  private difficulty: Difficulty = 'normal';
  private state: GameState | null = null;

  private animTime = 0;
  private camX = 0;
  private camY = 0;
  private screenShake = 0;
  private stepNoiseTimer = 0;
  private stairCooldown = 0;
  private movingThisFrame = false;

  // Modals & UI states
  private showSettings = false;
  private rebindingKey: keyof KeyBindings | null = null;
  private tutorialSlide = 0;
  private showInventory = false;
  private invUi: InventoryUiState = {
    tab: 'craft',
    craftPage: 0,
    storageCompartment: 0,
    activeHotelLocker: null,
    hoverInfo: '',
    trashMode: false,
    dragCandidate: null,
    isDragging: false,
    confirm: null
  };
  private showNpc = false;
  private activeNpcId: string | null = null;
  private showGuide = false;
  private guidePage = 0;
  private showRadio = false;
  private showMap = false;
  private showPoliceChest = false;
  private policeChestPage = 0;
  private sleepLocation: 'home' | 'hotel_base' = 'home';
  private showPause = false;
  private showDebug = false;
  private debugTargetDay = 20;
  private backquoteTimes: number[] = [];
  private activeNotePopup: { title: string; text: string } | null = null;
  private quietOpenProgress = 0;
  private quietOpenRoomId: string | null = null;

  private morningReport: RadioReport = { title: '', body: '', isSignal7: false };
  private morningEventText = '';
  private endingResult: { ending: EndingType; title: string; description: string } | null = null;
  private cutsceneTimer = 0;
  private cutsceneMode: 'rescue' | 'signal7_ambush' = 'rescue';
  private ambushZombieSpawned = false;
  private ambushBiteDone = false;
  private ambushBiteTimer = 0;
  private heliX = 660;
  private heliYOffset = -110;
  private boardedIds = new Set<string>();
  private playerBoarded = false;

  private decoys: ThrownDecoy[] = [];
  private tracers: BulletTracer[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private toastText: string | null = null;
  private toastTimer = 0;
  private promptText: string | null = null;
  private criticalNpcAlertedIds = new Set<string>();
  public onCloudSave: ((state: GameState) => void) | null = null;

  constructor(ctx: CanvasRenderingContext2D, data: GameData, input: InputManager) {
    this.ctx = ctx;
    this.data = data;
    this.input = input;
    this.settings = loadSettings();
    this.audio = new AudioEngine(this.settings);
  }

  public getSessionToSave(): GameState | null {
    return this.state ?? loadGame();
  }

  public applyLoadedSession(loaded: GameState): void {
    while (loaded.home.storage.length < 200) {
      loaded.home.storage.push(null);
    }
    if (loaded.player.hasBackpack === undefined) {
      loaded.player.hasBackpack = loaded.player.inventory.length >= 30;
    }
    if (loaded.player.freeCraft === undefined) {
      loaded.player.freeCraft = false;
    }
    if (loaded.flags.roofSignaledDay30 === undefined) {
      loaded.flags.roofSignaledDay30 = false;
    }
    loaded.npcs.forEach((n) => {
      if (n.foodCansToday === undefined) n.foodCansToday = 0;
      if (n.foodCansNeeded === undefined) n.foodCansNeeded = 2;
    });
    if (!loaded.supplyCrates) {
      loaded.supplyCrates = [];
    }

    this.state = loaded;
    this.noise = new NoiseSystem();
    this.decoys = [];
    this.tracers = [];
    this.particles = [];
    this.floatingTexts = [];
    this.showInventory = false;
    this.showNpc = false;
    this.showGuide = false;
    this.showRadio = false;
    this.showPause = false;
    this.showSettings = false;
    saveGame(loaded);

    if (loaded.phase === 'morning') {
      this.enterMorningPhase();
    } else {
      this.morningReport = getDailyRadioReport(loaded);
      this.screen = 'play';
      this.audio.setAmbient('day');
      this.snapCamera();
      this.showToast(`Đã tải phiên chơi Ngày ${loaded.day} từ Cloud!`);
    }
  }

  private showToast(msg: string, duration = 2.6): void {
    this.toastText = msg;
    this.toastTimer = duration;
  }

  private startNewGame(): void {
    const state = createNewGameState(this.data, Date.now() & 0x7fffffff, this.difficulty);
    this.state = state;
    this.noise = new NoiseSystem();
    this.decoys = [];
    this.tracers = [];
    this.particles = [];
    this.floatingTexts = [];
    this.enterMorningPhase();
  }

  private continueGame(): void {
    const loaded = loadGame();
    if (!loaded) {
      this.showToast('Không tìm thấy bản lưu hợp lệ.');
      return;
    }
    while (loaded.home.storage.length < 200) {
      loaded.home.storage.push(null);
    }
    if (loaded.player.hasBackpack === undefined) {
      loaded.player.hasBackpack = loaded.player.inventory.length >= 30;
    }
    if (loaded.player.freeCraft === undefined) {
      loaded.player.freeCraft = false;
    }
    if (loaded.flags.roofSignaledDay30 === undefined) {
      loaded.flags.roofSignaledDay30 = false;
    }
    loaded.npcs.forEach((n) => {
      if (n.foodCansToday === undefined) n.foodCansToday = 0;
      if (n.foodCansNeeded === undefined) n.foodCansNeeded = 2;
    });
    if (!loaded.supplyCrates) {
      loaded.supplyCrates = [];
    }
    this.state = loaded;
    this.noise = new NoiseSystem();
    this.decoys = [];
    this.tracers = [];
    this.particles = [];
    this.floatingTexts = [];
    this.enterMorningPhase();
  }

  private enterMorningPhase(): void {
    if (!this.state) return;
    const state = this.state;
    state.phase = 'morning';
    state.clock = TIME_START_MIN;
    state.noise.level = 0;
    state.noise.dayTotal = 0;
    state.noise.peak = 0;
    state.flags.journalDoneToday = false;
    state.flags.radioCheckedToday = false;
    if (this.sleepLocation === 'hotel_base') {
      state.player.floor = HOTEL_ROOF_FLOOR;
      state.player.x = HOTEL_OFFSET_TILES * TILE_SIZE + 554;
    } else {
      state.player.x = 72;
      state.player.floor = 30;
    }
    if (!state.policeChest) {
      state.policeChest = createDefaultPoliceChest(this.data.items);
    }

    state.activeEvent = rollDailyEvent(state, this.data);
    this.morningEventText = applyMorningEventEffects(state, this.data, state.activeEvent);
    this.morningReport = getDailyRadioReport(state);
    spawnDayZombies(state, this.data);
    spawnDailySupplies(state, this.data);

    // Reset daily NPC care tracking & replenish rooftop rain basins
    this.criticalNpcAlertedIds.clear();
    for (const npc of state.npcs) {
      npc.waterBottlesToday = 0;
      npc.foodCansToday = 0;
      npc.caredToday = false;
    }
    const isRain = state.activeEvent?.effects.some((e) => e.type === 'rain') ?? false;
    const rainGain = isRain ? 4 + state.roof.rainBasins * 4 : 1 + state.roof.rainBasins * 2;
    state.roof.basinWaterUnits = Math.min(20, state.roof.basinWaterUnits + rainGain);

    this.screen = 'morning';
    this.audio.setAmbient('day');
    this.snapCamera();
  }

  private snapCamera(): void {
    if (!this.state) return;
    const py = floorToBaseY(this.state.player.floor) - 12;
    this.camX = Math.max(
      0,
      Math.min(FLOOR_TILES_WIDTH * TILE_SIZE - LOGICAL_WIDTH, this.state.player.x - LOGICAL_WIDTH / 2)
    );
    this.camY = py - LOGICAL_HEIGHT * 0.55;
  }

  public update(dt: number): void {
    this.animTime += dt;
    this.audio.update(dt);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 2.5);
    }
    if (this.stairCooldown > 0) {
      this.stairCooldown = Math.max(0, this.stairCooldown - dt);
    }

    if (this.screen === 'rescue_cutscene' && this.state) {
      this.updateRescueCutscene(dt, this.state);
      this.input.clearKeyPresses();
      return;
    }

    if (this.screen !== 'play' || !this.state) {
      this.input.clearKeyPresses();
      return;
    }

    const state = this.state;
    this.promptText = null;

    // Toggle debug (~) & 5-tap cheat (` x5 within 2s)
    if (this.input.wasPressed('Backquote')) {
      const now = performance.now();
      this.backquoteTimes = this.backquoteTimes.filter((t) => now - t <= 2000);
      this.backquoteTimes.push(now);
      if (this.backquoteTimes.length >= 5) {
        this.backquoteTimes = [];
        this.showDebug = false;
        this.activateFiveTapCheat(state);
      } else {
        this.showDebug = !this.showDebug;
        this.audio.play('ui');
      }
    }

    // Esc handling
    if (this.input.wasPressed('Escape')) {
      if (this.activeNotePopup) this.activeNotePopup = null;
      else if (this.showPoliceChest) this.showPoliceChest = false;
      else if (this.showMap) this.showMap = false;
      else if (this.showGuide) this.showGuide = false;
      else if (this.showRadio) this.showRadio = false;
      else if (this.showInventory) {
        if (this.invUi.confirm) {
          this.invUi.confirm = null;
        } else {
          this.showInventory = false;
          this.invUi.trashMode = false;
          this.invUi.dragCandidate = null;
          this.invUi.isDragging = false;
        }
      } else if (this.showNpc) this.showNpc = false;
      else if (this.showSettings) this.showSettings = false;
      else this.showPause = !this.showPause;
      this.audio.play('ui');
    }

    // M toggles 2-building world map
    if (
      this.input.wasPressed(this.settings.bindings.map ?? 'KeyM') &&
      !this.showPause &&
      !this.showSettings &&
      !this.showGuide &&
      !this.showRadio &&
      !this.showInventory &&
      !this.showNpc
    ) {
      this.showMap = !this.showMap;
      this.audio.play('ui');
    }

    // Tab toggles inventory/craft (storage available at Home or Hotel Floor 1 warehouse)
    if (
      this.input.wasPressed(this.settings.bindings.inventory) &&
      !this.showPause &&
      !this.showSettings &&
      !this.showGuide &&
      !this.showRadio &&
      !this.showMap
    ) {
      this.showInventory = !this.showInventory;
      const atHome = state.player.floor === 30 && state.player.x <= 176;
      const atHotelWarehouse =
        state.player.floor === 1 && state.player.x >= HOTEL_OFFSET_TILES * TILE_SIZE;
      if (this.showInventory && atHotelWarehouse) {
        if (this.invUi.activeHotelLocker === null || this.invUi.activeHotelLocker === undefined) {
          this.invUi.activeHotelLocker = 0;
        }
      } else if (this.showInventory && !atHome && this.invUi.tab === 'storage') {
        this.invUi.tab = 'craft';
      }
      this.invUi.hoverInfo = '';
      this.invUi.trashMode = false;
      this.invUi.dragCandidate = null;
      this.invUi.isDragging = false;
      this.invUi.confirm = null;
      this.audio.play('ui');
    }

    // Pause updates if modal open
    const modalOpen =
      this.showInventory ||
      this.showNpc ||
      this.showGuide ||
      this.showRadio ||
      this.showMap ||
      this.showPoliceChest ||
      this.showPause ||
      this.showSettings ||
      this.activeNotePopup !== null;

    if (modalOpen) {
      this.input.clearKeyPresses();
      return;
    }

    // Hotbar 1-8 selection
    for (let i = 0; i < 8; i++) {
      if (this.input.wasPressed(`Digit${i + 1}`)) {
        state.player.selectedSlot = i;
        this.audio.play('ui');
      }
    }

    // Flashlight toggle (skip if standing on a supply crate or in an unlooted room so [F] opens/loots cleanly)
    const atSupplyCrate = state.supplyCrates.some(
      (c) => c.floor === state.player.floor && Math.abs(c.x - state.player.x) <= 22
    );
    const curRoom = getRoomAt(state, state.player.floor, state.player.x);
    const inUnlootedRoom =
      curRoom !== null &&
      !curRoom.looted &&
      curRoom.kind !== 'home' &&
      curRoom.kind !== 'npc_room';
    if (!atSupplyCrate && !inUnlootedRoom && this.input.wasPressed(this.settings.bindings.flashlight)) {
      if (countItem(state.player.inventory, 'flashlight') === 0) {
        this.showToast('Bạn không mang Đèn pin trong túi.');
      } else if (state.player.batteryCharge <= 0) {
        this.showToast('Đèn pin đã hết pin!');
      } else {
        state.player.flashlightOn = !state.player.flashlightOn;
        this.audio.play('ui');
      }
    }

    // Headlamp toggle on [R] (requires picking up headlamp from Security Room 101 on Floor 1)
    if (this.input.wasPressed('KeyR')) {
      if (countItem(state.player.inventory, 'headlamp') === 0) {
        this.showToast('Chưa có Đèn pin mũ! Hãy ra Quầy bảo vệ Tầng 1 (101) để lấy.');
      } else if (state.player.batteryCharge <= 0) {
        this.showToast('Đèn pin mũ đã hết pin!');
      } else {
        state.player.headlampOn = !state.player.headlampOn;
        this.audio.play('ui');
        this.showToast(state.player.headlampOn ? 'Đã bật Đèn pin mũ [R]' : 'Đã tắt Đèn pin mũ');
      }
    }

    // Use selected item (Q) — skip when standing near an unrecruited NPC so [Q] rescues them
    const nearUnrecruitedNpc = state.npcs.some(
      (n) =>
        n.alive &&
        !n.recruited &&
        n.floor === state.player.floor &&
        Math.abs(n.x - state.player.x) <= 26
    );
    if (!nearUnrecruitedNpc && this.input.wasPressed(this.settings.bindings.use)) {
      const res = useInventorySlot(state, this.data, state.player.selectedSlot);
      this.showToast(res.message);
      if (res.used) {
        this.audio.play('consume');
        if (res.noise && res.noise > 0) {
          this.noise.emit(state, state.player.x, state.player.floor, res.noise, 6);
        }
      }
    }

    // Day/Evening phase (no door-banging minigame since zombies cannot enter 29-30)
    this.updateDayPhase(dt, state);

    // Rooftop furnace & water boiler (180s burn/corpse, 20s/bottle)
    if (state.roof.furnaceBurnSeconds > 0) {
      state.roof.furnaceBurnSeconds = Math.max(0, state.roof.furnaceBurnSeconds - dt);
      if (state.roof.boilQueue > 0) {
        state.roof.boilTimer += dt;
        while (state.roof.boilTimer >= 20 && state.roof.boilQueue > 0) {
          state.roof.boilTimer -= 20;
          state.roof.boilQueue -= 1;
          state.roof.readyCleanWater += 1;
          this.showToast('Nồi đun trên mái đã xong 1 chai Nước sạch!');
        }
      }
    }

    // Update decoys
    for (const d of this.decoys) {
      d.ttl -= dt;
      d.pingTimer -= dt;
      if (d.pingTimer <= 0) {
        d.pingTimer = 1.6;
        this.noise.emit(state, d.x, d.floor, 20, 14, PALETTE.danger);
        const pan = Math.max(-1, Math.min(1, (d.x - state.player.x) / 200));
        this.audio.play('radio', pan, 0.5, 'Tiếng loa nghi binh');
      }
    }
    this.decoys = this.decoys.filter((d) => d.ttl > 0);

    for (const tr of this.tracers) tr.age += dt;
    this.tracers = this.tracers.filter((tr) => tr.age < tr.duration);

    for (const p of this.particles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.yOffset += p.vy * dt;
      p.vy += 120 * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.duration);

    for (const ft of this.floatingTexts) ft.age += dt;
    this.floatingTexts = this.floatingTexts.filter((ft) => ft.age < ft.duration);

    // Noise decay
    this.noise.update(dt, state, this.movingThisFrame);

    // Smooth camera follow across Street + Main Building + Skybridge + Hotel
    const minCamX = state.player.floor === 1 && state.player.x < 220 ? STREET_MIN_X : 0;
    const targetCamX = Math.max(
      minCamX,
      Math.min(WORLD_TOTAL_TILES_WIDTH * TILE_SIZE - LOGICAL_WIDTH, state.player.x - LOGICAL_WIDTH / 2)
    );
    const targetCamY = floorToBaseY(state.player.floor) - 12 - LOGICAL_HEIGHT * 0.55;
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 8);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 8);

    // Check immediate death/ending conditions (only while still in active play, not during cutscenes)
    if (this.screen === 'play') {
      const ended = evaluateGameEnding(state);
      if (ended) {
        this.endingResult = ended;
        this.screen = 'ending';
        this.audio.setAmbient('none');
        clearSavedGame();
      }
    }

    this.input.clearKeyPresses();
  }

  private updateDayPhase(dt: number, state: GameState): void {
    // Alert player whenever a recruited NPC drops below 15 hunger & 5 water
    for (const npc of state.npcs) {
      if (isNpcCritical(npc)) {
        if (!this.criticalNpcAlertedIds.has(npc.id)) {
          this.criticalNpcAlertedIds.add(npc.id);
          this.showToast(
            `CẢNH BÁO: ${npc.name} đang đói (<15) & khát (<5)! Hãy cho ăn uống trước tối!`,
            4
          );
        }
      } else {
        this.criticalNpcAlertedIds.delete(npc.id);
      }
    }

    // Advance clock (no auto night popup; player sleeps between 20:30 and 05:30)
    state.clock += GAME_MIN_PER_REAL_SEC * dt;
    if (state.clock >= 1440) {
      state.clock -= 1440;
    }
    if (state.clock >= TIME_SUNSET_MIN && state.phase === 'day') {
      state.phase = 'evening';
      const criticalNames = state.npcs.filter(isNpcCritical).map((n) => n.name);
      if (criticalNames.length > 0) {
        this.showToast(
          `18:00 — Trời đã tối! Mau cho ${criticalNames.join(', ')} ăn uống nếu không sẽ chết!`,
          4.2
        );
      } else {
        this.showToast('18:00 — Trời đã tối! Ngủ được từ 20:30 đến 05:30.');
      }
    }
    if (state.clock >= TIME_NIGHT_MIN && state.phase === 'evening') {
      state.phase = 'night';
      this.audio.setAmbient('night');
    } else if (state.clock >= TIME_START_MIN && state.clock < TIME_SUNSET_MIN && state.phase === 'night') {
      state.phase = 'day';
      this.audio.setAmbient('day');
    }

    // Recruited NPCs gently wander around their current home/base
    for (const npc of state.npcs) {
      if (!npc.alive || !npc.recruited) continue;
      npc.wanderTimer = (npc.wanderTimer ?? 0) - dt;
      if ((npc.wanderTimer ?? 0) <= 0) {
        npc.wanderTimer = 1.6 + Math.random() * 2.6;
        const roll = Math.random();
        npc.wanderDir = roll < 0.36 ? -1 : roll < 0.72 ? 1 : 0;
        if (npc.wanderDir !== 0) npc.facing = npc.wanderDir;
      }
      if (npc.wanderDir) {
        const isBase = npc.location === 'hotel_base';
        const minX = isBase ? HOTEL_OFFSET_TILES * TILE_SIZE + 50 : 340;
        const maxX = isBase ? HOTEL_OFFSET_TILES * TILE_SIZE + 650 : 650;
        npc.x += npc.wanderDir * 14 * dt;
        if (npc.x <= minX) {
          npc.x = minX;
          npc.wanderDir = 1;
          npc.facing = 1;
        } else if (npc.x >= maxX) {
          npc.x = maxX;
          npc.wanderDir = -1;
          npc.facing = -1;
        }
      }
    }

    // Player movement
    const b = this.settings.bindings;
    const moveLeft = this.input.isDown(b.left);
    const moveRight = this.input.isDown(b.right);
    const wantSneak = this.input.isDown(b.sneak);
    const wantRun = this.input.isDown(b.run) && !wantSneak && state.player.stats.stamina > 8;

    state.player.sneaking = wantSneak;
    state.player.running = wantRun && (moveLeft || moveRight);

    let dx = 0;
    if (moveLeft) dx -= 1;
    if (moveRight) dx += 1;
    this.movingThisFrame = dx !== 0;

    if (dx !== 0) {
      state.player.facing = dx < 0 ? -1 : 1;
      const speed = state.player.running
        ? PLAYER_RUN_SPEED
        : state.player.sneaking
          ? PLAYER_SNEAK_SPEED
          : PLAYER_BASE_SPEED;
      const nextX = state.player.x + dx * speed * dt;
      const blockedDoor =
        state.player.floor <= MAX_FLOOR
          ? isDoorBlockingAt(state, state.player.floor, state.player.x, nextX)
          : null;

      if (!blockedDoor) {
        const inHotel = getBuildingAtX(state.player.x) === 'hotel';
        if (state.player.floor === BRIDGE_FLOOR) {
          state.player.x = Math.max(
            20,
            Math.min((WORLD_TOTAL_TILES_WIDTH - 2) * TILE_SIZE, nextX)
          );
        } else if (inHotel) {
          state.player.x = Math.max(
            (HOTEL_OFFSET_TILES + 1) * TILE_SIZE + 4,
            Math.min((WORLD_TOTAL_TILES_WIDTH - 2) * TILE_SIZE, nextX)
          );
        } else {
          const minMainX = state.player.floor === 1 ? STREET_MIN_X + 18 : 20;
          state.player.x = Math.max(minMainX, Math.min((FLOOR_TILES_WIDTH - 2) * TILE_SIZE, nextX));
        }
      }

      // Footstep noise
      this.stepNoiseTimer -= dt;
      if (this.stepNoiseTimer <= 0) {
        this.stepNoiseTimer = state.player.running ? 0.28 : state.player.sneaking ? 0.55 : 0.42;
        if (state.player.running) {
          this.noise.emit(state, state.player.x, state.player.floor, 9, 8);
          this.audio.play('step', 0, 0.7);
        } else if (state.player.sneaking) {
          this.noise.emit(state, state.player.x, state.player.floor, 0.5, 1.5);
        } else {
          this.noise.emit(state, state.player.x, state.player.floor, 2, 3.5);
          this.audio.play('step', 0, 0.35);
        }
      }
    }

    // Exterior Roof-to-Roof staircase (Hotel Roof left edge x=860 <-> Main Roof right edge x=676)
    const hotelRoofStairX = HOTEL_OFFSET_TILES * TILE_SIZE + 28; // 860
    const mainRoofStairX = FLOOR_TILES_WIDTH * TILE_SIZE - 28; // 676
    if (this.stairCooldown <= 0) {
      const wantUp = this.input.wasPressed(b.up) || this.input.isDown(b.up);
      const wantDown = this.input.wasPressed(b.down) || this.input.isDown(b.down);
      if (
        state.player.floor === HOTEL_ROOF_FLOOR &&
        Math.abs(state.player.x - hotelRoofStairX) <= 22 &&
        wantUp
      ) {
        this.stairCooldown = 0.45;
        state.player.floor = ROOF_FLOOR;
        state.player.x = mainRoofStairX;
        state.player.stats.stamina = Math.max(0, state.player.stats.stamina - 2);
        this.audio.play('step', 0, 0.5);
      } else if (
        state.player.floor === ROOF_FLOOR &&
        Math.abs(state.player.x - mainRoofStairX) <= 22 &&
        wantDown
      ) {
        this.stairCooldown = 0.45;
        state.player.floor = HOTEL_ROOF_FLOOR;
        state.player.x = hotelRoofStairX;
        state.player.stats.stamina = Math.max(0, state.player.stats.stamina - 1);
        this.audio.play('step', 0, 0.5);
      }
    }

    // Stairs (W / S — 0.4s cooldown between each floor climb/descend)
    const inHotelBuilding = getBuildingAtX(state.player.x) === 'hotel';
    const stairsPx = (inHotelBuilding ? HOTEL_STAIRS_TILE_X : STAIRS_TILE_X) * TILE_SIZE + 8;
    const onStairs = Math.abs(state.player.x - stairsPx) <= 18;
    if (onStairs && this.stairCooldown <= 0) {
      const wantUp = this.input.wasPressed(b.up) || this.input.isDown(b.up);
      const wantDown = this.input.wasPressed(b.down) || this.input.isDown(b.down);
      const buildingMax = inHotelBuilding ? HOTEL_MAX_FLOOR : MAX_FLOOR;
      const buildingRoof = inHotelBuilding ? HOTEL_ROOF_FLOOR : ROOF_FLOOR;

      if (wantUp) {
        this.stairCooldown = 0.4;
        if (state.player.floor < buildingMax) {
          state.player.floor += 1;
          state.player.x = stairsPx;
          state.player.stats.stamina = Math.max(0, state.player.stats.stamina - 1);
          this.noise.emit(state, state.player.x, state.player.floor, 2.5, 3.5);
          this.audio.play('step', 0, 0.45);
        } else if (state.player.floor === buildingMax) {
          state.player.floor = buildingRoof;
          state.player.x = stairsPx;
          this.audio.play('door_open', 0, 0.6);
        }
      } else if (wantDown) {
        this.stairCooldown = 0.4;
        if (state.player.floor > MIN_FLOOR) {
          state.player.floor -= 1;
          state.player.x = stairsPx;
          state.player.stats.stamina = Math.max(0, state.player.stats.stamina - 0.5);
          this.noise.emit(state, state.player.x, state.player.floor, 2, 3);
          this.audio.play('step', 0, 0.4);
        }
      }
    }

    // Combat & Throwing on Left Click
    if (state.player.attackCooldown > 0) {
      state.player.attackCooldown = Math.max(0, state.player.attackCooldown - dt);
    }
    if (state.player.hurtFlash > 0) {
      state.player.hurtFlash = Math.max(0, state.player.hurtFlash - dt);
    }

    const selItem = state.player.inventory[state.player.selectedSlot];
    const selDefForFire = selItem ? this.data.items[selItem.id] : null;
    const isAutoGun = Boolean(
      selDefForFire?.gun && (selDefForFire.id === 'rifle' || selDefForFire.gun.cooldown <= 0.2)
    );
    const wantsFire = this.input.mouseClicked || (isAutoGun && this.input.mouseDown);

    if (
      wantsFire &&
      state.player.attackCooldown <= 0 &&
      !this.showDebug
    ) {
      this.handleMouseAction(state);
      this.input.mouseClicked = false;
    }

    // Contextual Interact [E]
    this.handleInteractables(dt, state);

    // Continuous survival stats & Zombies AI
    updateStatsContinuous(state, dt, state.player.running, this.movingThisFrame);
    const zRes = updateZombies(state, this.data, this.noise, this.audio, dt);
    if (zRes.playerHitDamage > 0) {
      state.player.stats.health = clampStat(
        state.player.stats.health - zRes.playerHitDamage,
        Math.max(100, state.player.stats.health)
      );
      state.player.hurtFlash = 0.25;
      state.statsLog.damageTaken += zRes.playerHitDamage;
      if (!this.settings.reduceMotion) this.screenShake = 0.45;
    }
    if (zRes.killedNpcs.length > 0) {
      this.showToast(`${zRes.killedNpcs[0]} đã bị zombie tấn công hạ gục!`);
    }
  }

  private handleMouseAction(state: GameState): void {
    const selStack = state.player.inventory[state.player.selectedSlot];
    const selDef = selStack ? this.data.items[selStack.id] : null;

    // Throw decoy / bottle
    if (selDef && selDef.category === 'throwable' && selStack) {
      const worldTargetX = this.input.mouseX + this.camX;
      const throwX = Math.max(
        24,
        Math.min(
          (FLOOR_TILES_WIDTH - 2) * TILE_SIZE,
          state.player.x + Math.max(-140, Math.min(140, worldTargetX - state.player.x))
        )
      );
      if (selDef.id === 'bottle_glass') {
        this.noise.emit(state, throwX, state.player.floor, 28, 14, PALETTE.warmLight);
        this.audio.play('glass', (throwX - state.player.x) / 180, 0.9, 'Tiếng chai thủy tinh vỡ!');
        this.showToast('Đã ném chai thủy tinh đánh lạc hướng!');
      } else {
        this.decoys.push({ x: throwX, y: 0, floor: state.player.floor, ttl: 9, pingTimer: 0.1 });
        this.showToast('Đã ném Loa nghi binh!');
      }
      selStack.count -= 1;
      if (selStack.count <= 0) state.player.inventory[state.player.selectedSlot] = null;
      state.player.attackCooldown = 0.4;
      return;
    }

    // Gun firing
    if (selDef && selDef.gun) {
      const gun = selDef.gun;
      if (!state.player.infiniteAmmo && !removeItem(state.player.inventory, gun.ammoItem, 1)) {
        const ammoName = this.data.items[gun.ammoItem]?.name ?? gun.ammoItem;
        this.showToast(`Hết đạn! Cần ${ammoName}.`);
        this.audio.play('ui', 0, 0.5);
        state.player.attackCooldown = 0.25;
        return;
      }

      const worldMouseX = this.input.mouseX + this.camX;
      const shootDir: -1 | 1 =
        Math.abs(worldMouseX - state.player.x) > 4
          ? worldMouseX >= state.player.x
            ? 1
            : -1
          : state.player.facing;
      state.player.facing = shootDir;
      state.player.attackCooldown = gun.cooldown;

      this.noise.emit(
        state,
        state.player.x,
        state.player.floor,
        gun.noise,
        gun.noiseRadius,
        PALETTE.danger
      );
      this.audio.play('gunshot', 0, 1, 'Tiếng súng nổ vang!');
      if (!this.settings.reduceMotion) this.screenShake = selDef.id === 'shotgun' ? 0.55 : 0.3;

      const maxReachX = Math.max(
        STREET_MIN_X,
        Math.min(WORLD_TOTAL_TILES_WIDTH * TILE_SIZE, state.player.x + shootDir * gun.range)
      );

      // Find all zombies on this floor along line of fire without passing closed doors
      const candidates = state.zombies
        .filter((z) => {
          if (z.floor !== state.player.floor) return false;
          const dist = (z.x - state.player.x) * shootDir;
          if (dist < -4 || dist > gun.range) return false;
          return !isDoorBlockingAt(state, state.player.floor, state.player.x, z.x);
        })
        .sort((a, b) => Math.abs(a.x - state.player.x) - Math.abs(b.x - state.player.x));

      const maxTargets = gun.maxTargets ?? 1;
      let tracerEndX = maxReachX;
      // Stop tracer at closed door if any
      for (const room of Object.values(state.rooms)) {
        if (room.floor !== state.player.floor || state.openDoors[room.id]) continue;
        const doorX = room.doorTileX * TILE_SIZE + 8;
        const dDist = (doorX - state.player.x) * shootDir;
        if (dDist > 0 && dDist < Math.abs(tracerEndX - state.player.x)) {
          tracerEndX = doorX;
        }
      }

      let killed = 0;
      let hitCount = 0;
      const isSteadyCrit = (!this.movingThisFrame || state.player.sneaking) && Math.random() < 0.35;
      for (let k = 0; k < Math.min(maxTargets, candidates.length); k++) {
        const z = candidates[k];
        const dmg = isSteadyCrit ? Math.round(gun.damage * 1.5) : gun.damage;
        z.hp -= dmg;
        z.hitFlash = 0.22;
        z.x += shootDir * (selDef.id === 'shotgun' ? 14 : 7);
        z.state = 'chase';
        tracerEndX = z.x;
        hitCount += 1;
        this.spawnHitEffects(z.x, z.floor, dmg, isSteadyCrit);
        if (z.hp <= 0) {
          const idx = state.zombies.indexOf(z);
          if (idx >= 0) state.zombies.splice(idx, 1);
          state.corpses.push({ uid: z.uid, floor: z.floor, x: z.x });
          state.statsLog.zombiesKilled += 1;
          this.dropZombieSalvage(state);
          killed += 1;
        }
      }

      this.tracers.push({
        x1: state.player.x + shootDir * 7,
        x2: tracerEndX,
        floor: state.player.floor,
        age: 0,
        duration: 0.14,
        isShotgun: selDef.id === 'shotgun'
      });

      if (killed > 0) {
        this.showToast(`Đã bắn hạ ${killed} zombie!`);
      } else if (hitCount > 0) {
        this.showToast(`Bắn trúng mục tiêu (-${gun.damage} HP)!`);
      }
      return;
    }

    // Melee attack (equipped weapon or weak bare hands)
    const weapon = selDef?.weapon ?? { damage: 6, noise: 8, cooldown: 0.55, range: 20 };
    state.player.attackCooldown = weapon.cooldown;
    this.noise.emit(state, state.player.x, state.player.floor, weapon.noise, 8);

    let hitAny = false;
    for (let i = state.zombies.length - 1; i >= 0; i--) {
      const z = state.zombies[i];
      if (z.floor !== state.player.floor) continue;
      const dx = z.x - state.player.x;
      if (Math.abs(dx) <= weapon.range + 6 && (dx === 0 || Math.sign(dx) === state.player.facing)) {
        const isCrit = state.player.sneaking && Math.random() < 0.4;
        const dmg = isCrit ? Math.round(weapon.damage * 1.5) : weapon.damage;
        z.hp -= dmg;
        z.hitFlash = 0.18;
        z.x += state.player.facing * 8;
        z.state = 'chase';
        hitAny = true;
        this.spawnHitEffects(z.x, z.floor, dmg, isCrit);
        if (z.hp <= 0) {
          state.corpses.push({ uid: z.uid, floor: z.floor, x: z.x });
          state.zombies.splice(i, 1);
          state.statsLog.zombiesKilled += 1;
          this.dropZombieSalvage(state);
          this.showToast('Đã hạ gục zombie! Nhấn [E] để nhặt xác.');
        }
        break;
      }
    }
    this.audio.play(hitAny ? 'hit' : 'step', 0, 0.8);
  }

  private handleInteractables(dt: number, state: GameState): void {
    const b = this.settings.bindings;
    const holdingInteract = this.input.isDown(b.interact);
    const pressedInteract = this.input.wasPressed(b.interact);

    // 1. Roof special stations
    if (state.player.floor === ROOF_FLOOR) {
      // 1a. Rain basins & water tank (x=120)
      if (Math.abs(state.player.x - 120) <= 32) {
        const hasBasin = countItem(state.player.inventory, 'rain_basin') > 0;
        const selId = state.player.inventory[state.player.selectedSlot]?.id;
        if (hasBasin && selId === 'rain_basin') {
          this.promptText = '[E] Đặt Chậu hứng mưa lên sân thượng';
          if (pressedInteract) {
            if (state.roof.rainBasins >= 4) {
              this.showToast('Đã đặt tối đa 4 Chậu hứng mưa trên mái!');
            } else if (removeItem(state.player.inventory, 'rain_basin', 1)) {
              state.roof.rainBasins += 1;
              state.roof.basinWaterUnits += 2;
              this.audio.play('hammer', 0, 0.7);
              this.showToast(`Đã đặt Chậu hứng mưa (${state.roof.rainBasins}/4)!`);
            }
          }
          return;
        }

        const hasEmptyBottle = countItem(state.player.inventory, 'bottle_empty') > 0;
        this.promptText = hasEmptyBottle
          ? `[E] Đong Nước bẩn vào Chai rỗng (Còn ${state.roof.basinWaterUnits} đơn vị)`
          : hasBasin
            ? '[E] Đặt Chậu hứng mưa (hoặc lấy nước bẩn)'
            : `[E] Lấy 1 Nước bẩn từ chậu mái (Còn ${state.roof.basinWaterUnits})`;
        if (pressedInteract) {
          if (hasBasin && state.roof.basinWaterUnits <= 0 && state.roof.rainBasins < 4) {
            removeItem(state.player.inventory, 'rain_basin', 1);
            state.roof.rainBasins += 1;
            state.roof.basinWaterUnits += 2;
            this.audio.play('hammer', 0, 0.7);
            this.showToast(`Đã đặt Chậu hứng mưa (${state.roof.rainBasins}/4)!`);
          } else if (state.roof.basinWaterUnits <= 0) {
            this.showToast('Chậu hứng mưa đang cạn! Chờ mưa hoặc đặt thêm Chậu hứng mưa.');
          } else if (hasEmptyBottle) {
            if (removeItem(state.player.inventory, 'bottle_empty', 1)) {
              const left = addItem(state.player.inventory, this.data.items, 'water_dirty', 1);
              if (left === 0) {
                state.roof.basinWaterUnits -= 1;
                this.audio.play('consume', 0, 0.6);
                this.showToast('Đã đong 1 Nước bẩn vào chai!');
              } else {
                addItem(state.player.inventory, this.data.items, 'bottle_empty', 1);
                this.showToast('Túi đồ đầy!');
              }
            }
          } else {
            const left = addItem(state.player.inventory, this.data.items, 'water_dirty', 1);
            if (left === 0) {
              state.roof.basinWaterUnits -= 1;
              this.audio.play('consume', 0, 0.6);
              this.showToast('Đã lấy 1 Nước bẩn từ bồn mái.');
            } else {
              this.showToast('Túi đồ đầy!');
            }
          }
        }
        return;
      }

      // 1b. Zombie Corpse & Charcoal Furnace (x=270)
      if (Math.abs(state.player.x - 270) <= 26) {
        const hasCharcoal = countItem(state.player.inventory, 'charcoal') > 0;
        const selId = state.player.inventory[state.player.selectedSlot]?.id;
        if (selId === 'charcoal' && hasCharcoal) {
          this.promptText = '[E] Cho 1 Than vào Lò nung (+3 phút cháy)';
        } else if (state.player.carriedCorpses > 0) {
          this.promptText = `[E] Nạp ${state.player.carriedCorpses} xác zombie vào Lò nung (+1p30/xác)`;
        } else if (hasCharcoal) {
          this.promptText = '[E] Cho 1 Than vào Lò nung (+3 phút cháy)';
        } else {
          this.promptText = `Lò nung (Cháy: ${Math.ceil(state.roof.furnaceBurnSeconds)}s) — Nạp xác zombie (1p30) hoặc Than (3p)`;
        }
        if (pressedInteract) {
          if (selId === 'charcoal' && removeItem(state.player.inventory, 'charcoal', 1)) {
            state.roof.furnaceBurnSeconds += 180;
            this.audio.play('hammer', 0, 0.7);
            this.showToast('Đã cho 1 Than vào lò nung (+3 phút cháy)!');
          } else if (state.player.carriedCorpses > 0) {
            const count = state.player.carriedCorpses;
            state.roof.furnaceBurnSeconds += count * 90;
            state.player.carriedCorpses = 0;
            this.audio.play('hammer', 0, 0.8);
            this.showToast(`Đã nạp ${count} xác zombie! Lò cháy thêm ${count * 90} giây.`);
          } else if (removeItem(state.player.inventory, 'charcoal', 1)) {
            state.roof.furnaceBurnSeconds += 180;
            this.audio.play('hammer', 0, 0.7);
            this.showToast('Đã cho 1 Than vào lò nung (+3 phút cháy)!');
          } else {
            this.showToast('Cần mang xác zombie (1p30/con) hoặc Than (3p) để đốt lò!');
          }
        }
        return;
      }

      // 1c. Water Boiler Pot (x=340)
      if (Math.abs(state.player.x - 340) <= 26) {
        if (state.roof.readyCleanWater > 0) {
          this.promptText = `[E] Lấy ${state.roof.readyCleanWater} chai Nước sạch đã đun`;
          if (pressedInteract) {
            const take = state.roof.readyCleanWater;
            const left = addItem(state.player.inventory, this.data.items, 'water_clean', take);
            const taken = take - left;
            state.roof.readyCleanWater = left;
            if (taken > 0) {
              this.audio.play('consume', 0, 0.7);
              this.showToast(`Đã lấy ${taken} chai Nước sạch!`);
            } else {
              this.showToast('Túi đồ đầy!');
            }
          }
        } else {
          const boilInfo =
            state.roof.boilQueue > 0
              ? ` | Đang đun: ${Math.ceil(20 - state.roof.boilTimer)}s (${state.roof.boilQueue} chai)`
              : '';
          this.promptText = `[E] Cho 1 Nước bẩn vào Nồi đun (20s/chai)${boilInfo}`;
          if (pressedInteract) {
            if (removeItem(state.player.inventory, 'water_dirty', 1)) {
              state.roof.boilQueue += 1;
              this.audio.play('consume', 0, 0.6);
              if (state.roof.furnaceBurnSeconds <= 0) {
                this.showToast('Đã cho nước vào nồi! Hãy nạp xác zombie vào Lò nung để đun.');
              } else {
                this.showToast(`Đang đun nước (20s/chai, hàng chờ: ${state.roof.boilQueue}).`);
              }
            } else {
              this.showToast('Cần Nước bẩn trong túi để đun!');
            }
          }
        }
        return;
      }

      // 1d. Radio Beacon (x=500)
      if (Math.abs(state.player.x - 500) <= 28) {
        this.promptText =
          state.day >= 30
            ? '[E] Phát tín hiệu cứu hộ BÌNH MINH 30 (Cần Radio)'
            : state.day === 20
              ? '[E] Phát tín hiệu cứu hộ (Cần Radio)'
              : '[E] Kiểm tra trạm phát tín hiệu (Chờ Ngày 30)';
        if (pressedInteract) {
          if (countItem(state.player.inventory, 'radio') === 0) {
            this.showToast('Cần mang theo Radio trong túi đồ!');
          } else if (state.player.batteryCharge < 10) {
            this.showToast('Pin quá yếu! Cần nạp pin cho Radio.');
          } else if (state.day >= 30) {
            this.audio.play('radio', 0, 1);
            this.startRescueCutscene(state);
          } else if (state.day === 20) {
            this.audio.play('radio', 0, 1);
            this.startSignal7AmbushCutscene(state);
          } else {
            this.showToast('Chưa đến Ngày 30! Đội cứu hộ chỉ quét khu vực vào Ngày 30.');
          }
        }
        return;
      }
      if (Math.abs(state.player.x - (STAIRS_TILE_X * TILE_SIZE + 8)) <= 20) {
        this.promptText = '[S] Xuống lại Tầng 30';
      }
      return;
    }

    // 1.2 Hotel Roof Survivor Base interactive stations (Campfire, Cooking Stove, Water Boiler)
    if (
      state.player.floor === HOTEL_ROOF_FLOOR &&
      getBuildingAtX(state.player.x) === 'hotel'
    ) {
      const hotelStartPx = HOTEL_OFFSET_TILES * TILE_SIZE;
      // Campfire (x = hotelStartPx + 236)
      if (Math.abs(state.player.x - (hotelStartPx + 236)) <= 22) {
        this.promptText = '[E] Sưởi ấm bên Lửa trại (+12 Tinh thần, +10 Thể lực)';
        if (pressedInteract) {
          state.player.stats.morale = clampStat(state.player.stats.morale + 12);
          state.player.stats.stamina = clampStat(state.player.stats.stamina + 10);
          this.audio.play('consume', 0, 0.7);
          this.showToast('Bạn sưởi ấm bên lửa trại (+12 Tinh thần, +10 Thể lực)!');
        }
        return;
      }

      // Camp Cooking Stove (x = hotelStartPx + 286)
      if (Math.abs(state.player.x - (hotelStartPx + 286)) <= 22) {
        this.promptText = '[E] Dùng Bếp nấu Căn cứ (Chế tạo / Nấu ăn)';
        if (pressedInteract) {
          this.invUi.activeHotelLocker = null;
          this.invUi.tab = 'craft';
          this.showInventory = true;
          this.audio.play('ui');
        }
        return;
      }

      // Camp Water Boiler (x = hotelStartPx + 338)
      if (Math.abs(state.player.x - (hotelStartPx + 338)) <= 24) {
        const hasDirty = countItem(state.player.inventory, 'water_dirty') > 0;
        if (state.roof.readyCleanWater > 0) {
          this.promptText = `[E] Lấy 1 Nước sạch từ Nồi đun căn cứ (Có ${state.roof.readyCleanWater} chai)`;
        } else if (hasDirty) {
          this.promptText = `[E] Đun 1 Nước bẩn tại Nồi đun căn cứ (Đang đun: ${state.roof.boilQueue})`;
        } else {
          this.promptText = `Nồi đun nước căn cứ (Đang đun: ${state.roof.boilQueue} | Sạch: ${state.roof.readyCleanWater})`;
        }
        if (pressedInteract) {
          if (state.roof.readyCleanWater > 0) {
            const left = addItem(state.player.inventory, this.data.items, 'water_clean', 1);
            if (left === 0) {
              state.roof.readyCleanWater -= 1;
              this.audio.play('consume', 0, 0.7);
              this.showToast('Đã lấy 1 Nước sạch từ Nồi đun căn cứ!');
            } else {
              this.showToast('Túi đồ đầy!');
            }
          } else if (hasDirty) {
            if (removeItem(state.player.inventory, 'water_dirty', 1)) {
              state.roof.boilQueue += 1;
              state.roof.furnaceBurnSeconds = Math.max(state.roof.furnaceBurnSeconds, 180);
              this.audio.play('hammer', 0, 0.7);
              this.showToast('Đã bỏ 1 Nước bẩn vào Nồi đun căn cứ (20 giây xong)!');
            }
          } else {
            this.showToast('Cần mang Nước bẩn để đun tại Nồi đun căn cứ!');
          }
        }
        return;
      }
      // Camp Rest Tent (sleep spot on Hotel Roof, x = hotelStartPx + 554)
      if (Math.abs(state.player.x - (hotelStartPx + 554)) <= 26) {
        const canSleep = this.canSleepNow(state.clock);
        this.promptText = canSleep
          ? '[E] Vào Lều nghỉ đi ngủ (Qua sáng hôm sau tại Căn cứ KS)'
          : 'Lều nghỉ Căn cứ (Chỉ ngủ được từ 20:30 - 05:30)';
        if (pressedInteract) {
          if (canSleep) {
            this.sleepLocation = 'hotel_base';
            this.triggerNightTransition(state);
          } else {
            this.showToast('Chỉ có thể ngủ trong khoảng 20:30 - 05:30!');
          }
        }
        return;
      }
    }

    // 1.5 Nearby NPC: [E] care on Floor 30 / Hotel Base, [Q] rescue unrecruited NPC
    const nearNpc = state.npcs.find(
      (n) => n.alive && n.floor === state.player.floor && Math.abs(n.x - state.player.x) <= 26
    );
    let rescueNpcPrompt: string | null = null;
    if (nearNpc) {
      if (nearNpc.id === 'npc_hanh') {
        if (!state.hanhQuest) state.hanhQuest = rollHanhQuest(0);
        this.promptText = `[E] Nói chuyện & Nhiệm vụ Bà Hạnh (Phòng 2901)`;
        if (pressedInteract || this.input.wasPressed('KeyQ')) {
          this.activeNpcId = nearNpc.id;
          this.showNpc = true;
          this.audio.play('ui');
        }
        return;
      }
      if (nearNpc.recruited) {
        this.promptText =
          nearNpc.location === 'hotel_base'
            ? `[E] Nói chuyện với ${nearNpc.name} (Căn cứ KS — Tự túc / Mời về T.30)`
            : `[E] Chăm sóc ${nearNpc.name} (Đồ hộp: ${nearNpc.foodCansToday}/2 | Nước: ${nearNpc.waterBottlesToday}/5)`;
        if (pressedInteract) {
          this.activeNpcId = nearNpc.id;
          this.showNpc = true;
          this.audio.play('ui');
        }
        return;
      } else {
        rescueNpcPrompt = `[Q] Giải cứu & mời ${nearNpc.name} (T.30 / Căn cứ KS)`;
        if (this.input.wasPressed('KeyQ')) {
          this.activeNpcId = nearNpc.id;
          this.showNpc = true;
          this.audio.play('ui');
        }
      }
    }

    // 1.55 Nearby hallway supply crate or unlooted room ([F] opens chest / loots room)
    let fPrompt: string | null = null;
    const nearCrateIdx = state.supplyCrates.findIndex(
      (c) => c.floor === state.player.floor && Math.abs(c.x - state.player.x) <= 22
    );
    const room = getRoomAt(state, state.player.floor, state.player.x);
    if (nearCrateIdx >= 0) {
      const crate = state.supplyCrates[nearCrateIdx];
      fPrompt = '[F] Mở Hòm tiếp tế hành lang';
      if (this.input.wasPressed('KeyF')) {
        const picked: string[] = [];
        const remaining: typeof crate.loot = [];
        for (const s of crate.loot) {
          const left = addItem(state.player.inventory, this.data.items, s.id, s.count);
          const taken = s.count - left;
          if (taken > 0) {
            state.statsLog.itemsLooted += taken;
            picked.push(`${this.data.items[s.id]?.name ?? s.id} x${taken}`);
          }
          if (left > 0) remaining.push({ ...s, count: left });
        }
        crate.loot = remaining;
        if (remaining.length === 0) state.supplyCrates.splice(nearCrateIdx, 1);
        this.audio.play('consume', 0, 0.7);
        this.showToast(
          picked.length > 0 ? `Hòm tiếp tế: ${picked.join(', ')}` : 'Túi đồ đầy!'
        );
      }
    } else if (room && !room.looted && room.kind !== 'home' && room.kind !== 'npc_room') {
      fPrompt = `[F] Lục soát ${room.name}`;
      if (this.input.wasPressed('KeyF')) {
        this.lootRoom(state, room.id);
      }
    }

    const combinePrompts = (...parts: (string | null)[]): string | null => {
      const active = parts.filter((p): p is string => Boolean(p));
      return active.length > 0 ? active.join('\n') : null;
    };

    // 1.6 Nearby zombie corpse (pick up max 4/8)
    const nearCorpseIdx = state.corpses.findIndex(
      (c) => c.floor === state.player.floor && Math.abs(c.x - state.player.x) <= 22
    );
    if (nearCorpseIdx >= 0) {
      this.promptText = combinePrompts(
        fPrompt,
        rescueNpcPrompt,
        `[E] Nhặt xác zombie (${state.player.carriedCorpses}/${state.player.maxCorpses})`
      );
      if (pressedInteract) {
        if (state.player.carriedCorpses >= state.player.maxCorpses) {
          this.showToast(`Đã mang tối đa ${state.player.maxCorpses} xác! Đem lên Lò nung sân thượng.`);
        } else {
          state.corpses.splice(nearCorpseIdx, 1);
          state.player.carriedCorpses += 1;
          this.audio.play('consume', 0, 0.5);
          this.showToast(
            `Đã nhặt xác zombie (${state.player.carriedCorpses}/${state.player.maxCorpses}).`
          );
        }
      }
      return;
    }

    // 2. Doors (normal open, Shift+E slow quiet open, unlock locked doors)
    const nearDoor = getNearestDoor(state, state.player.floor, state.player.x);
    if (nearDoor) {
      const isOpen = state.openDoors[nearDoor.id];
      if (nearDoor.locked) {
        this.promptText = combinePrompts(
          fPrompt,
          rescueNpcPrompt,
          `[E] Phá khóa ${nearDoor.name} (Cần Kìm cộng lực)`
        );
        if (pressedInteract) {
          if (countItem(state.player.inventory, 'bolt_cutter') > 0) {
            nearDoor.locked = false;
            state.openDoors[nearDoor.id] = true;
            this.noise.emit(state, state.player.x, state.player.floor, 14, 9);
            this.audio.play('metal_drop', 0, 0.8, 'Đã cắt khóa cửa!');
            this.showToast(`Đã mở khóa ${nearDoor.name}!`);
          } else {
            this.showToast('Cửa khóa bằng xích sắt. Cần tìm Kìm cộng lực!');
          }
        }
        return;
      }

      if (!isOpen && state.player.sneaking) {
        let doorPrompt = `[Giữ E] Mở cửa từ từ (êm) — ${nearDoor.name}`;
        if (holdingInteract) {
          if (this.quietOpenRoomId !== nearDoor.id) {
            this.quietOpenRoomId = nearDoor.id;
            this.quietOpenProgress = 0;
          }
          this.quietOpenProgress += dt / 1.4;
          doorPrompt = `Đang mở từ từ... ${Math.round(this.quietOpenProgress * 100)}%`;
          if (this.quietOpenProgress >= 1) {
            state.openDoors[nearDoor.id] = true;
            this.quietOpenProgress = 0;
            this.quietOpenRoomId = null;
            this.noise.emit(state, state.player.x, state.player.floor, 2, 2);
            this.audio.play('door_open', 0, 0.3);
          }
          this.promptText = combinePrompts(fPrompt, rescueNpcPrompt, doorPrompt);
          return;
        } else {
          this.quietOpenProgress = 0;
        }
        this.promptText = combinePrompts(fPrompt, rescueNpcPrompt, doorPrompt);
        return;
      } else {
        this.promptText = combinePrompts(
          fPrompt,
          rescueNpcPrompt,
          `[E] ${isOpen ? 'Đóng' : 'Mở'} cửa ${nearDoor.name}`
        );
        if (pressedInteract) {
          state.openDoors[nearDoor.id] = !isOpen;
          this.noise.emit(state, state.player.x, state.player.floor, 8, 6);
          this.audio.play('door_open', 0, 0.65, 'Tiếng cửa kẽo kẹt');
        }
        return;
      }
    }

    if (fPrompt || rescueNpcPrompt) {
      this.promptText = combinePrompts(fPrompt, rescueNpcPrompt);
      return;
    }

    // 3. Home apartment props (Floor 30, x <= 176)
    if (state.player.floor === 30 && state.player.x <= 176) {
      if (state.player.x <= 26) {
        if (state.home.rainCollector && state.home.rainCollector.waterUnits > 0) {
          this.promptText = `[E] Thu ${state.home.rainCollector.waterUnits} Nước bẩn từ ban công`;
          if (pressedInteract) {
            const take = state.home.rainCollector.waterUnits;
            const left = addItem(state.player.inventory, this.data.items, 'water_dirty', take);
            state.home.rainCollector.waterUnits = left;
            this.showToast(`Đã thu ${take - left} Nước bẩn!`);
          }
        } else if (!state.home.rainCollector) {
          this.promptText = '[E] Đặt Xô/Chai rỗng ra ban công hứng mưa';
          if (pressedInteract) {
            if (removeItem(state.player.inventory, 'bucket', 1)) {
              state.home.rainCollector = { container: 'bucket', waterUnits: 0 };
              this.showToast('Đã đặt Xô nhựa ở ban công để hứng mưa.');
            } else if (removeItem(state.player.inventory, 'bottle_empty', 1)) {
              state.home.rainCollector = { container: 'bottle_empty', waterUnits: 0 };
              this.showToast('Đã đặt Chai rỗng ở ban công.');
            } else {
              this.showToast('Cần Xô nhựa hoặc Chai rỗng trong túi.');
            }
          }
        } else {
          this.promptText = 'Ban công đã đặt đồ hứng mưa. Chờ ngày có mưa!';
        }
        return;
      }
      if (Math.abs(state.player.x - 34) <= 9) {
        this.promptText = '[E] Đọc Sổ tay Hướng dẫn Sống sót (Đầu giường)';
        if (pressedInteract) {
          this.showGuide = true;
          this.audio.play('ui');
        }
        return;
      }
      if (Math.abs(state.player.x - 52) <= 10) {
        const canSleep = this.canSleepNow(state.clock);
        this.promptText = canSleep
          ? '[E] Đi ngủ trên Giường (Qua sáng hôm sau tại Tầng 30)'
          : 'Giường ngủ (Chỉ ngủ được từ 20:30 - 05:30)';
        if (pressedInteract) {
          if (canSleep) {
            this.sleepLocation = 'home';
            this.triggerNightTransition(state);
          } else {
            this.showToast('Chỉ có thể ngủ trong khoảng 20:30 - 05:30!');
          }
        }
        return;
      }
      if (Math.abs(state.player.x - 70) <= 10) {
        this.promptText = '[E] Bật Đài Radio đầu giường (Nghe tin & Phát tín hiệu)';
        if (pressedInteract) {
          state.flags.radioCheckedToday = true;
          this.showRadio = true;
          this.audio.play('radio', 0, 0.7);
        }
        return;
      }
      if (Math.abs(state.player.x - 92) <= 13) {
        this.promptText = '[E] Mở Bếp chế tạo / Đun nước [Tab]';
        if (pressedInteract) {
          this.invUi.tab = 'craft';
          this.showInventory = true;
        }
        return;
      }
      if (Math.abs(state.player.x - 124) <= 18) {
        this.promptText = '[E] Mở Tủ 8 ngăn (Kho nhà 200 ô)';
        if (pressedInteract) {
          this.invUi.activeHotelLocker = null;
          this.invUi.tab = 'storage';
          this.showInventory = true;
        }
        return;
      }
    }

    // 4b. Hotel Floor 1 Warehouse (8 lockers x 120 slots) + Locked Exterior Door
    if (state.player.floor === 1 && getBuildingAtX(state.player.x) === 'hotel') {
      if (Math.abs(state.player.x - HOTEL_F1_LOCKED_DOOR_X) <= 22) {
        this.promptText = '[E] Mở cửa Tầng 1 Khách sạn';
        if (pressedInteract) {
          this.audio.play('ui', 0, 0.7);
          this.showToast('Cửa đã bị khóa và chặn từ bên ngoài!');
        }
        return;
      }
      const lockers = getHotelLockerPositions();
      for (const lk of lockers) {
        if (Math.abs(state.player.x - lk.x) <= 22) {
          const slots = state.hotel?.lockers?.[lk.index] ?? [];
          const used = slots.filter((s) => s !== null).length;
          this.promptText = `[E] Mở Tủ kho KS #${lk.index + 1} (${used}/${slots.length} ô)`;
          if (pressedInteract) {
            this.invUi.activeHotelLocker = lk.index;
            this.invUi.storageCompartment = 0;
            this.invUi.tab = 'storage';
            this.showInventory = true;
          }
          return;
        }
      }
    }

    // 4c. Outdoor Street Police Car Chest (x = POLICE_CAR_X, Floor 1)
    if (state.player.floor === 1 && Math.abs(state.player.x - POLICE_CAR_X) <= 32) {
      if (!state.policeChest) {
        state.policeChest = createDefaultPoliceChest(this.data.items);
      }
      const rem = state.policeChest.filter((s) => s !== null).length;
      this.promptText = `[E] Mở Rương Xe Cảnh Sát (${rem} ô còn lại)`;
      if (pressedInteract) {
        this.policeChestPage = 0;
        this.showPoliceChest = true;
        this.audio.play('door_open', 0, 0.6);
      }
      return;
    }

    // 5. Stairs prompt (including Exterior Roof-to-Roof stairs)
    const extHotelX = HOTEL_OFFSET_TILES * TILE_SIZE + 28;
    const extMainX = FLOOR_TILES_WIDTH * TILE_SIZE - 28;
    if (state.player.floor === HOTEL_ROOF_FLOOR && Math.abs(state.player.x - extHotelX) <= 22) {
      this.promptText = '[W] Leo thang nối lên Nóc Tòa chính (Mái T.30)';
      return;
    }
    if (state.player.floor === ROOF_FLOOR && Math.abs(state.player.x - extMainX) <= 22) {
      this.promptText = '[S] Xuống thang nối về Căn cứ Nóc Khách sạn';
      return;
    }

    const inHotelStairs = getBuildingAtX(state.player.x) === 'hotel';
    const stairsPx = (inHotelStairs ? HOTEL_STAIRS_TILE_X : STAIRS_TILE_X) * TILE_SIZE + 8;
    const maxFl = inHotelStairs ? HOTEL_MAX_FLOOR : MAX_FLOOR;
    if (Math.abs(state.player.x - stairsPx) <= 18) {
      this.promptText =
        state.player.floor === maxFl
          ? `[W] Lên ${inHotelStairs ? 'Căn cứ Nóc KS' : 'Mái'}  |  [S] Xuống Tầng ${maxFl - 1}`
          : state.player.floor === MIN_FLOOR
            ? `[W] Lên Tầng ${state.player.floor + 1}`
            : `[W/S] Cầu thang (${inHotelStairs ? 'KS ' : ''}Tầng ${state.player.floor})`;
    }
  }

  private lootRoom(state: GameState, roomId: string): void {
    const room = state.rooms[roomId];
    if (!room || room.looted) return;

    this.noise.emit(state, state.player.x, state.player.floor, 5, 4);

    // Random small chance of dropping metal if not sneaking
    if (!state.player.sneaking && Math.random() < 0.14) {
      this.noise.emit(state, state.player.x, state.player.floor, 18, 11, PALETTE.danger);
      this.audio.play('metal_drop', 0, 0.8, 'Lỡ làm rơi đồ kim loại!');
    }

    const pickedNames: string[] = [];
    const remaining: typeof room.loot = [];
    for (const stack of room.loot) {
      const leftover = addItem(state.player.inventory, this.data.items, stack.id, stack.count);
      const taken = stack.count - leftover;
      if (taken > 0) {
        state.statsLog.itemsLooted += taken;
        pickedNames.push(`${this.data.items[stack.id]?.name ?? stack.id} x${taken}`);
      }
      if (leftover > 0) {
        remaining.push({ ...stack, count: leftover });
      }
    }

    room.loot = remaining;
    if (remaining.length === 0) {
      room.looted = true;
    }

    if (room.noteId && !state.notesFound.includes(room.noteId)) {
      state.notesFound.push(room.noteId);
      const note = this.data.notes.find((n) => n.id === room.noteId);
      if (note) {
        this.activeNotePopup = { title: note.title, text: note.text };
      }
    }

    if (pickedNames.length > 0) {
      this.audio.play('consume', 0, 0.6);
      this.showToast(`Nhặt được: ${pickedNames.join(', ')}`);
    } else if (remaining.length > 0) {
      this.showToast('Túi đồ đã đầy! Hãy cất bớt vào Kho nhà.');
    } else {
      this.showToast('Phòng này không còn đồ gì.');
    }
  }

  private canSleepNow(clock: number): boolean {
    const c = clock % 1440;
    return c >= 1230 || c <= 330; // 20:30 (1230) .. 05:30 (330)
  }

  private triggerNightTransition(state: GameState): void {
    state.phase = 'night';
    this.finishNightToSummary(state);
  }

  private finishNightToSummary(state: GameState): void {
    state.flags.nightSurvivedCount += 1;

    // Nightly player survival drain
    const waterDrain = 18;
    const foodDrain = 15;
    state.player.stats.water = clampStat(
      state.player.stats.water - waterDrain,
      Math.max(100, state.player.stats.water)
    );
    state.player.stats.food = clampStat(
      state.player.stats.food - foodDrain,
      Math.max(100, state.player.stats.food)
    );

    if (state.player.stats.water <= 0) {
      state.statsLog.daysWaterZero += 1;
      state.player.stats.health = clampStat(
        state.player.stats.health - 15,
        Math.max(100, state.player.stats.health)
      );
    } else {
      state.statsLog.daysWaterZero = 0;
    }

    if (state.player.stats.food <= 0) {
      state.statsLog.daysFoodZero += 1;
      state.player.stats.health = clampStat(
        state.player.stats.health - 12,
        Math.max(100, state.player.stats.health)
      );
    } else {
      state.statsLog.daysFoodZero = 0;
    }

    // Sleep heal if fed & hydrated
    if (state.player.stats.water >= 40 && state.player.stats.food >= 40 && !state.player.infected) {
      state.player.stats.health = clampStat(
        state.player.stats.health + 8,
        Math.max(100, state.player.stats.health)
      );
    }
    state.player.stats.stamina = 100;

    // Update NPCs living on Floor 30 (hunger <15 & water <5 dies at night; otherwise 2 canned foods + 5 water bottles/day)
    const diedTonight = applyNpcNightSurvival(state);

    // Spoilage
    const spoiledInv = agePerishables(state.player.inventory, this.data.items);
    const spoiledSto = agePerishables(state.home.storage, this.data.items);
    const allSpoiled = [...spoiledInv, ...spoiledSto];
    const spoilText = allSpoiled.length > 0 ? ` Đồ bị hỏng: ${allSpoiled.join(', ')}.` : '';
    const aliveRecruited = state.npcs.filter((n) => n.recruited && n.alive).length;
    const npcText =
      aliveRecruited > 0
        ? ` NPC Tầng 30: ${aliveRecruited}/10 người (Giường: ${state.home.restBedsBuilt}/10)${
            diedTonight > 0 ? `, ${diedTonight} người không qua khỏi!` : '.'
          }`
        : '';

    state.nightState.summaryText =
      `Tầng 29–30 an toàn tuyệt đối qua đêm. Tiêu hao: -${waterDrain} Nước, -${foodDrain} Thức ăn.${npcText}${spoilText}`;

    const ended = evaluateGameEnding(state);
    if (ended) {
      this.endingResult = ended;
      this.screen = 'ending';
      this.audio.setAmbient('none');
      clearSavedGame();
      return;
    }

    this.screen = 'summary';
    this.audio.setAmbient('day');
    this.snapCamera();
  }

  public render(): void {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    if (this.screen === 'mode_select') {
      const res = renderModeSelectScreen(ctx, this.input, this.showMpNotice);
      if (res === 'single') {
        this.audio.unlock();
        this.audio.play('ui');
        this.screen = 'title';
      } else if (res === 'multi') {
        this.audio.unlock();
        this.audio.play('ui');
        this.showMpNotice = true;
      } else if (res === 'close_mp') {
        this.audio.play('ui');
        this.showMpNotice = false;
      }
      return;
    }

    if (this.screen === 'title') {
      const res = renderTitleScreen(ctx, this.input, hasSavedGame(), this.difficulty);
      if (!this.showSettings) {
        this.difficulty = res.difficulty;
        if (res.action === 'new') {
          this.audio.unlock();
          this.audio.play('ui');
          this.startNewGame();
        } else if (res.action === 'continue') {
          this.audio.unlock();
          this.audio.play('ui');
          this.continueGame();
        } else if (res.action === 'tutorial') {
          this.audio.unlock();
          this.tutorialSlide = 0;
          this.screen = 'tutorial';
        } else if (res.action === 'settings') {
          this.audio.unlock();
          this.showSettings = true;
        } else if (res.action === 'back') {
          this.audio.play('ui');
          this.screen = 'mode_select';
        }
      }
      if (storageWarning) {
        ctx.font = '7px monospace';
        ctx.fillStyle = PALETTE.warning;
        ctx.fillText('Lưu ý: Trình duyệt chặn localStorage (lưu tạm trong RAM).', 34, 254);
      }
      if (this.showSettings) this.handleSettingsRender();
      return;
    }

    if (this.screen === 'tutorial') {
      const res = renderTutorialModal(ctx, this.input, this.tutorialSlide);
      this.tutorialSlide = res.nextSlide;
      if (res.close) this.screen = 'title';
      return;
    }

    if (!this.state) return;
    const state = this.state;

    if (this.screen === 'morning') {
      const act = renderMorningModal(ctx, this.input, state, this.morningReport, this.morningEventText);
      if (act === 'trust_s7') {
        state.flags.trustedSignal7 = true;
        this.showToast('Bạn chọn tin theo Tín hiệu 7!');
        state.phase = 'day';
        this.screen = 'play';
      } else if (act === 'doubt_s7') {
        state.flags.doubtedSignal7 = true;
        this.showToast('Bạn quyết định chờ đến Ngày 30.');
        state.phase = 'day';
        this.screen = 'play';
      } else if (act === 'start_day') {
        this.audio.play('ui');
        state.phase = 'day';
        this.screen = 'play';
      }
      return;
    }

    if (this.screen === 'rescue_cutscene') {
      renderWorld(
        ctx,
        state,
        this.noise,
        this.decoys,
        this.tracers,
        this.particles,
        this.floatingTexts,
        false,
        this.animTime,
        !this.playerBoarded,
        this.camX,
        this.camY,
        this.screenShake,
        {
          x: this.heliX,
          yOffset: this.heliYOffset,
          rotorPhase: this.animTime,
          variant: this.cutsceneMode === 'signal7_ambush' ? 'black' : 'rescue'
        },
        this.playerBoarded || this.ambushBiteDone
      );

      // Cutscene banner
      ctx.fillStyle = 'rgba(15, 14, 23, 0.85)';
      ctx.fillRect(46, 14, 388, 30);
      ctx.strokeStyle = this.cutsceneMode === 'signal7_ambush' ? PALETTE.danger : PALETTE.cleanWater;
      ctx.strokeRect(46.5, 14.5, 387, 29);
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = this.cutsceneMode === 'signal7_ambush' ? PALETTE.danger : PALETTE.warmLight;
      const phaseText =
        this.cutsceneMode === 'signal7_ambush'
          ? this.ambushBiteDone
            ? 'BẪY TÍN HIỆU 7! ZOMBIE TỪ TRỰC THĂNG ĐEN ĐÃ CẮN BẠN!'
            : this.ambushZombieSpawned
              ? 'CẨN THẬN! CÓ ZOMBIE LAO RA TỪ TRỰC THĂNG ĐEN!'
              : this.cutsceneTimer < 2.2
                ? 'NGÀY 20 — MỘT TRỰC THĂNG MÀU ĐEN ĐANG ĐÁP XUỐNG SÂN THƯỢNG...'
                : 'TRỰC THĂNG ĐEN ĐÃ ĐÁP — BẠN ĐANG TIẾN LẠI GẦN...'
          : this.cutsceneTimer < 2.2
            ? 'TRỰC THĂNG CỨU HỘ BÌNH MINH 30 ĐANG HẠ CÁNH XUỐNG SÂN THƯỢNG...'
            : this.cutsceneTimer < 5.4
              ? 'TOÀN BỘ NGƯỜI SỐNG SÓT TẦNG 30 & BẠN ĐANG LÊN MÁY BAY!'
              : 'MỌI NGƯỜI ĐÃ AN TOÀN — TRỰC THĂNG CẤT CÁNH RỜI KHỎI TẦNG 30!';
      ctx.fillText(phaseText, 58, 32);
      return;
    }

    if (this.screen === 'summary') {
      const choice = renderSummaryModal(ctx, this.input, state);
      if (choice !== 'none') {
        this.audio.play('ui');
        applyJournalChoice(state, choice);
        state.day += 1;
        if (state.day > state.maxDays) {
          const ended = evaluateGameEnding(state);
          if (ended) {
            this.endingResult = ended;
            this.screen = 'ending';
            this.audio.setAmbient('none');
            clearSavedGame();
            return;
          }
        }
        saveGame(state);
        this.onCloudSave?.(state);
        this.enterMorningPhase();
      }
      return;
    }

    if (this.screen === 'ending' && this.endingResult) {
      const act = renderEndingScreen(
        ctx,
        this.input,
        state,
        this.endingResult.ending,
        this.endingResult.title,
        this.endingResult.description
      );
      if (act === 'restart') {
        this.startNewGame();
      } else if (act === 'title') {
        this.screen = 'title';
      }
      return;
    }

    // Play screen (Day / Evening / Night)
    renderWorld(
      ctx,
      state,
      this.noise,
      this.decoys,
      this.tracers,
      this.particles,
      this.floatingTexts,
      this.promptText !== null,
      this.animTime,
      this.movingThisFrame,
      this.camX,
      this.camY,
      this.screenShake
    );

    renderHud(ctx, state, this.data, this.settings, this.audio, this.promptText, this.toastText);

    if (this.showGuide) {
      const gRes = renderSurvivalGuideModal(ctx, this.input, this.guidePage);
      this.guidePage = gRes.nextPage;
      if (gRes.close) this.showGuide = false;
    }

    if (this.showRadio) {
      const rAct = renderBedsideRadioModal(
        ctx,
        this.input,
        state,
        this.morningReport
      );
      if (rAct === 'take_radio') {
        const left = addItem(state.player.inventory, this.data.items, 'radio', 1);
        if (left === 0) {
          this.audio.play('consume', 0, 0.6);
          this.showToast('Đã lấy Đài Radio cầm tay vào túi đồ!');
        } else {
          this.showToast('Túi đồ đang đầy!');
        }
      } else if (rAct === 'trust_s7') {
        state.flags.trustedSignal7 = true;
        state.flags.doubtedSignal7 = false;
        this.showRadio = false;
        this.showToast('Bạn quyết định tin theo Tín hiệu 7!');
      } else if (rAct === 'doubt_s7') {
        state.flags.doubtedSignal7 = true;
        this.showRadio = false;
        this.showToast('Bạn bỏ qua Tín hiệu 7, chờ đến Ngày 30.');
      } else if (rAct === 'close') {
        this.showRadio = false;
      }
    }

    if (this.showMap) {
      if (renderWorldMapModal(ctx, this.input, state)) {
        this.showMap = false;
        this.audio.play('ui');
      }
    }

    if (this.showPoliceChest) {
      if (!state.policeChest) {
        state.policeChest = createDefaultPoliceChest(this.data.items);
      }
      const chest = state.policeChest;
      const pcRes = renderPoliceChestModal(
        ctx,
        this.input,
        state,
        this.data,
        this.policeChestPage
      );
      this.policeChestPage = pcRes.nextPage;
      if (pcRes.close) {
        this.showPoliceChest = false;
        this.audio.play('ui');
      } else if (pcRes.takeIndex !== null) {
        const stack = chest[pcRes.takeIndex];
        if (stack) {
          const def = this.data.items[stack.id];
          const takeCount = pcRes.takeWholeStack
            ? stack.count
            : def?.stackable && stack.count >= 10
              ? 10
              : 1;
          const leftover = addItem(state.player.inventory, this.data.items, stack.id, takeCount);
          const taken = takeCount - leftover;
          if (taken > 0) {
            stack.count -= taken;
            if (stack.count <= 0) chest[pcRes.takeIndex] = null;
            this.audio.play('consume', 0, 0.6);
            this.showToast(`Đã lấy ${def?.name ?? stack.id} x${taken} từ Rương Cảnh sát!`);
          } else {
            this.showToast('Túi đồ đầy!');
          }
        }
      } else if (pcRes.takeAll) {
        let takenAny = 0;
        for (let i = 0; i < chest.length; i++) {
          const stack = chest[i];
          if (!stack) continue;
          const leftover = addItem(state.player.inventory, this.data.items, stack.id, stack.count);
          const taken = stack.count - leftover;
          if (taken > 0) {
            takenAny += taken;
            stack.count -= taken;
            if (stack.count <= 0) chest[i] = null;
          }
        }
        if (takenAny > 0) {
          this.audio.play('consume', 0, 0.7);
          this.showToast(`Đã lấy ${takenAny} vật phẩm vào túi!`);
        } else {
          this.showToast('Túi đồ đầy hoặc rương đã trống!');
        }
      }
    }

    if (this.showInventory) {
      const activeStorage =
        this.invUi.activeHotelLocker !== null &&
        this.invUi.activeHotelLocker !== undefined &&
        state.hotel?.lockers?.[this.invUi.activeHotelLocker]
          ? state.hotel.lockers[this.invUi.activeHotelLocker]
          : state.home.storage;
      const res = renderInventoryModal(ctx, this.input, state, this.data, this.invUi);
      if (res.close) {
        this.showInventory = false;
        this.invUi.trashMode = false;
        this.invUi.dragCandidate = null;
        this.invUi.isDragging = false;
        this.invUi.confirm = null;
      }
      if (res.confirmChoice !== 'none' && this.invUi.confirm) {
        const conf = this.invUi.confirm;
        this.invUi.confirm = null;
        if (conf.kind === 'trash' && res.confirmChoice === 'yes' && conf.index !== undefined) {
          const slots = conf.area === 'storage' ? activeStorage : state.player.inventory;
          slots[conf.index] = null;
          this.audio.play('ui');
          this.showToast(`Đã bỏ ${conf.itemName || 'vật phẩm'}!`.replace('undefined', 'vật phẩm'));
        } else if (conf.kind === 'dedupe') {
          if (res.confirmChoice === 'yes') {
            const removed = dedupeSingleStackItems(activeStorage, this.data.items);
            sortSlots(activeStorage, this.data.items);
            this.audio.play('ui');
            this.showToast(`Đã giữ lại 1 mỗi loại (bỏ ${removed} bản trùng) & sắp xếp tủ!`);
          } else {
            sortSlots(activeStorage, this.data.items);
            this.audio.play('ui');
            this.showToast('Đã giữ tất cả & sắp xếp tủ!');
          }
        }
      }
      if (res.autoSort) {
        sortSlots(state.player.inventory, this.data.items);
        if (this.invUi.tab === 'storage') {
          const dupes = findSingleStackDuplicates(activeStorage, this.data.items);
          if (dupes.length > 0) {
            const listStr = dupes.map((d) => `${d.name} (x${d.count})`).join(', ');
            this.invUi.confirm = {
              kind: 'dedupe',
              title: 'ĐỒ TRÙNG CHỈ STACK 1 TRONG TỦ',
              message: `Phát hiện trong tủ có: ${listStr}. Bạn có muốn chỉ giữ lại 1 cái mỗi loại không?`
            };
          } else {
            sortSlots(activeStorage, this.data.items);
            this.audio.play('ui');
            this.showToast('Đã tự động sắp xếp Túi đồ & Tủ!');
          }
        } else {
          this.audio.play('ui');
          this.showToast('Đã tự động sắp xếp Túi đồ!');
        }
      }
      if (res.trashDrop) {
        const slots = res.trashDrop.area === 'storage' ? activeStorage : state.player.inventory;
        const targetStack = slots[res.trashDrop.index];
        if (targetStack) {
          const itemName = this.data.items[targetStack.id]?.name ?? targetStack.id;
          if (this.input.isDown('ShiftLeft')) {
            slots[res.trashDrop.index] = null;
            this.audio.play('ui');
            this.showToast(`Đã xóa ngay ${itemName}!`);
          } else {
            this.invUi.confirm = {
              kind: 'trash',
              area: res.trashDrop.area,
              index: res.trashDrop.index,
              itemName,
              title: 'XÁC NHẬN VỨT BỎ',
              message: `Bạn có chắc chắn muốn cho ${itemName} (x${targetStack.count}) biến mất không? (Giữ Shift để xóa luôn)`
            };
          }
        }
      }
      if (res.dragMove) {
        const fromSlots =
          res.dragMove.fromArea === 'storage' ? activeStorage : state.player.inventory;
        const toSlots =
          res.dragMove.toArea === 'storage' ? activeStorage : state.player.inventory;
        if (swapOrStackSlot(fromSlots, res.dragMove.fromIdx, toSlots, res.dragMove.toIdx, this.data.items)) {
          this.audio.play('ui');
        }
      }
      if (res.craftRecipeId) {
        const recipe = this.data.recipes.find((r) => r.id === res.craftRecipeId);
        if (recipe) {
          const out = executeCraft(recipe, state, this.data);
          this.showToast(out.message);
          if (out.ok) {
            this.audio.play('hammer', 0, 0.7);
            if (recipe.noise > 0) this.noise.emit(state, state.player.x, state.player.floor, recipe.noise, 5);
          }
        }
      }
      if (res.moveFromInv !== null) {
        moveSlot(state.player.inventory, res.moveFromInv, activeStorage, this.data.items);
        this.audio.play('ui');
      }
      if (res.moveFromStorage !== null) {
        moveSlot(activeStorage, res.moveFromStorage, state.player.inventory, this.data.items);
        this.audio.play('ui');
      }
      if (res.useInvSlot !== null) {
        const out = useInventorySlot(state, this.data, res.useInvSlot);
        this.showToast(out.message);
        if (out.used) this.audio.play('consume');
      }
      if (res.equipSwapSlot !== null) {
        const sel = state.player.selectedSlot;
        const src = res.equipSwapSlot;
        if (sel !== src) {
          const tmp = state.player.inventory[sel];
          state.player.inventory[sel] = state.player.inventory[src];
          state.player.inventory[src] = tmp;
          this.audio.play('ui');
          this.showToast(`Đã đưa vật phẩm vào ô nhanh [${sel + 1}].`);
        }
      }
    }

    if (this.showNpc && this.activeNpcId) {
      const npc = state.npcs.find((n) => n.id === this.activeNpcId && n.alive);
      if (!npc) {
        this.showNpc = false;
      } else {
        if (!state.hanhQuest && npc.id === 'npc_hanh') {
          state.hanhQuest = rollHanhQuest(0);
        }
        const act = renderNpcModal(ctx, this.input, state, npc, this.data);
        if (act === 'complete_hanh_quest' && state.hanhQuest) {
          const q = state.hanhQuest;
          if (removeItem(state.player.inventory, q.itemId, q.count)) {
            state.flags.helpedNeighbor += 1;
            const nextCompleted = q.completedCount + 1;
            state.player.stats.morale = clampStat(state.player.stats.morale + 8);
            const reward = rollHanhReward();
            const leftover = addItem(
              state.player.inventory,
              this.data.items,
              reward.itemId,
              reward.count
            );
            if (leftover > 0) {
              addItem(state.home.storage, this.data.items, reward.itemId, leftover);
            }
            const rewardName = this.data.items[reward.itemId]?.name ?? reward.itemId;
            state.hanhQuest = rollHanhQuest(nextCompleted, q.itemId);
            this.audio.play('consume', 0, 0.8);
            this.showToast(
              `Hoàn thành NV (+1 Giúp Bà Hạnh)! Bà tặng: ${rewardName} x${reward.count}${leftover > 0 ? ' (đã cất kho)' : ''}!`,
              3.5
            );
          }
        } else if (act === 'recruit') {
          npc.recruited = true;
          npc.location = 'home';
          npc.building = 'main';
          npc.floor = 30;
          const slotIdx =
            state.npcs.filter((n) => n.recruited && n.alive && n.location !== 'hotel_base').length -
            1;
          npc.x = 408 + (slotIdx % 5) * 44 + (slotIdx >= 5 ? 16 : 0);
          state.flags.helpedNeighbor += 1;
          state.player.stats.morale = clampStat(state.player.stats.morale + 6);
          addItem(state.home.storage, this.data.items, 'plank', 2);
          addItem(state.home.storage, this.data.items, 'nails', 4);
          this.audio.play('consume');
          this.showToast(`${npc.name} lên Tầng 30 & góp 2 Ván + 4 Đinh vào Kho nhà!`);
          this.showNpc = false;
        } else if (act === 'recruit_base') {
          const baseCount = state.npcs.filter(
            (n) => n.alive && n.location === 'hotel_base'
          ).length;
          if (baseCount >= SURVIVOR_BASE_MAX) {
            this.showToast(`Căn cứ Khách sạn đã đạt tối đa ${SURVIVOR_BASE_MAX} người!`);
          } else {
            npc.recruited = true;
            npc.location = 'hotel_base';
            npc.building = 'hotel';
            npc.floor = HOTEL_ROOF_FLOOR;
            npc.x = HOTEL_OFFSET_TILES * TILE_SIZE + 120 + (baseCount % 10) * 44;
            npc.hp = Math.max(npc.hp, 85);
            state.flags.helpedNeighbor += 1;
            state.player.stats.morale = clampStat(state.player.stats.morale + 6);
            this.audio.play('consume');
            this.showToast(`${npc.name} đã về Căn cứ Nóc Khách sạn (Tự lo ăn uống)!`);
            this.showNpc = false;
          }
        } else if (act === 'move_to_base') {
          const baseCount = state.npcs.filter(
            (n) => n.alive && n.location === 'hotel_base'
          ).length;
          if (baseCount >= SURVIVOR_BASE_MAX) {
            this.showToast(`Căn cứ Khách sạn đã đạt tối đa ${SURVIVOR_BASE_MAX} người!`);
          } else {
            npc.location = 'hotel_base';
            npc.building = 'hotel';
            npc.floor = HOTEL_ROOF_FLOOR;
            npc.x = HOTEL_OFFSET_TILES * TILE_SIZE + 120 + (baseCount % 10) * 44;
            this.audio.play('consume');
            this.showToast(`${npc.name} đã chuyển sang Căn cứ Nóc Khách sạn!`);
            this.showNpc = false;
          }
        } else if (act === 'move_to_home') {
          npc.location = 'home';
          npc.building = 'main';
          npc.floor = 30;
          const slotIdx =
            state.npcs.filter((n) => n.recruited && n.alive && n.location !== 'hotel_base').length -
            1;
          npc.x = 408 + (slotIdx % 5) * 44 + (slotIdx >= 5 ? 16 : 0);
          this.audio.play('consume');
          this.showToast(`${npc.name} đã chuyển từ Căn cứ Khách sạn về Tầng 30!`);
          this.showNpc = false;
        } else if (act === 'give_water' && removeItem(state.player.inventory, 'water_clean', 1)) {
          npc.waterBottlesToday = Math.min(npc.waterBottlesNeeded, npc.waterBottlesToday + 1);
          const leftover = addItem(state.player.inventory, this.data.items, 'bottle_empty', 1);
          if (leftover > 0) addItem(state.home.storage, this.data.items, 'bottle_empty', leftover);
          state.flags.helpedNeighbor += 1;
          state.player.stats.morale = clampStat(state.player.stats.morale + 4);
          this.audio.play('consume');
          this.showToast(
            `${npc.name} đã uống nước (${npc.waterBottlesToday}/5 chai) và trả lại 1 Chai rỗng!`
          );
        } else if (
          act === 'give_food' &&
          npc.foodCansToday < npc.foodCansNeeded &&
          removeItem(state.player.inventory, 'canned_food', 1)
        ) {
          npc.foodCansToday = Math.min(npc.foodCansNeeded, npc.foodCansToday + 1);
          npc.hunger = Math.min(100, npc.hunger + 50);
          state.flags.helpedNeighbor += 1;
          state.player.stats.morale = clampStat(state.player.stats.morale + 6);
          this.audio.play('consume');
          this.showToast(
            `${npc.name} đã ăn 1 Đồ hộp (${npc.foodCansToday}/${npc.foodCansNeeded} hộp hôm nay)!`
          );
        } else if (act === 'give_med' && removeItem(state.player.inventory, 'bandage', 1)) {
          npc.hp = Math.min(100, npc.hp + 40);
          state.flags.helpedNeighbor += 1;
          state.player.stats.morale = clampStat(state.player.stats.morale + 8);
          this.audio.play('consume');
          this.showToast(`Đã băng bó cho ${npc.name} (+40 Máu)!`);
        } else if (act === 'chat' && !npc.caredToday) {
          npc.caredToday = true;
          state.player.stats.morale = clampStat(state.player.stats.morale + 8);
          if (!state.player.hasBackpack) {
            state.player.hasBackpack = true;
            state.player.inventorySize = 30;
            while (state.player.inventory.length < 30) {
              state.player.inventory.push(null);
            }
            state.player.maxCorpses = 8;
            this.audio.play('consume', 0, 0.9);
            this.showToast(
              `${npc.name} và mọi người tặng bạn Balo lớn! (30 ô đồ & mang tối đa 8 xác zombie)`,
              4.0
            );
          } else {
            this.audio.play('ui');
            this.showToast(`Bạn động viên ${npc.name} (+8 Tinh thần).`);
          }
        } else if (act === 'prev' || act === 'next') {
          const isBase = npc.location === 'hotel_base';
          const list = state.npcs.filter(
            (n) => n.recruited && n.alive && (isBase ? n.location === 'hotel_base' : n.location !== 'hotel_base')
          );
          const idx = list.findIndex((n) => n.id === npc.id);
          if (idx >= 0 && list.length > 1) {
            const nextIdx =
              act === 'next' ? (idx + 1) % list.length : (idx - 1 + list.length) % list.length;
            this.activeNpcId = list[nextIdx].id;
          }
        } else if (act === 'close') {
          this.showNpc = false;
        }
      }
    }

    if (this.activeNotePopup) {
      ctx.fillStyle = 'rgba(15, 14, 23, 0.88)';
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      ctx.fillStyle = PALETTE.bgDark;
      ctx.fillRect(80, 54, 320, 150);
      ctx.strokeStyle = PALETTE.warmLight;
      ctx.strokeRect(80.5, 54.5, 319, 149);
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillText(`GHI CHÚ MỚI: ${this.activeNotePopup.title}`, 96, 76);
      ctx.font = '8px monospace';
      ctx.fillStyle = PALETTE.textMain;
      wrapText(ctx, this.activeNotePopup.text, 96, 96, 288, 12);
      if (uiButton(ctx, this.input, 196, 174, 88, 18, 'Cất ghi chú', true)) {
        this.activeNotePopup = null;
      }
    }

    if (this.showPause && !this.showSettings) {
      ctx.fillStyle = 'rgba(15, 14, 23, 0.86)';
      ctx.fillRect(150, 56, 180, 146);
      ctx.strokeStyle = PALETTE.warmLight;
      ctx.strokeRect(150.5, 56.5, 179, 145);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = PALETTE.warmLight;
      ctx.fillText('TẠM DỪNG', 214, 76);

      if (uiButton(ctx, this.input, 170, 90, 140, 20, 'Tiếp tục', true)) this.showPause = false;
      if (uiButton(ctx, this.input, 170, 115, 140, 20, 'Cài đặt')) this.showSettings = true;
      if (uiButton(ctx, this.input, 170, 140, 140, 20, 'Lưu nhanh')) {
        saveGame(state);
        this.onCloudSave?.(state);
        this.showToast('Đã lưu trạng thái hiện tại!');
        this.showPause = false;
      }
      if (uiButton(ctx, this.input, 170, 165, 140, 20, 'Về màn hình chính')) {
        this.showPause = false;
        this.screen = 'title';
        this.audio.setAmbient('none');
      }
    }

    if (this.showSettings) {
      this.handleSettingsRender();
    }

    if (this.showDebug) {
      const dbg = renderDebugModal(ctx, this.input, state, this.debugTargetDay);
      if (dbg.action === 'close') this.showDebug = false;
      else if (dbg.action === 'set_target_day' && dbg.targetDay !== undefined) {
        this.debugTargetDay = dbg.targetDay;
      } else if (dbg.action === 'to_day' && dbg.targetDay !== undefined) {
        state.day = dbg.targetDay;
        this.showDebug = false;
        this.enterMorningPhase();
        this.showToast(`[DEBUG] Đã chuyển đến Ngày ${state.day}.`);
      } else if (dbg.action === 'heal') {
        state.player.stats = { water: 100, food: 100, health: 100, stamina: 100, morale: 100 };
        state.player.infected = false;
        state.player.batteryCharge = 100;
        this.showToast('[DEBUG] Đã hồi đầy chỉ số.');
      } else if (dbg.action === 'give_kit') {
        addItem(state.player.inventory, this.data.items, 'radio', 1);
        addItem(state.player.inventory, this.data.items, 'bolt_cutter', 1);
        addItem(state.player.inventory, this.data.items, 'pistol', 1);
        addItem(state.player.inventory, this.data.items, 'ammo_pistol', 12);
        this.showToast('[DEBUG] Đã thêm Radio, Kìm, Súng ngắn & Đạn.');
      } else if (dbg.action === 'skip_day') {
        this.triggerNightTransition(state);
      } else if (dbg.action === 'to_day30') {
        state.day = 30;
        this.enterMorningPhase();
      } else if (dbg.action === 'clear_zombies') {
        state.zombies = [];
        this.showToast('[DEBUG] Đã xóa hết zombie.');
      }
    }
  }

  private handleSettingsRender(): void {
    const res = renderSettingsModal(this.ctx, this.input, this.settings, this.rebindingKey);
    if (res.changed) {
      saveSettings(this.settings);
      this.audio.updateSettings(this.settings);
    }
    if (res.startRebind) {
      const k = res.startRebind;
      this.rebindingKey = k;
      this.input.captureNextKey((code) => {
        this.settings.bindings[k] = code;
        this.rebindingKey = null;
        saveSettings(this.settings);
      });
    }
    if (res.close) {
      this.showSettings = false;
      this.rebindingKey = null;
    }
  }

  private spawnHitEffects(x: number, floor: number, damage: number, isCrit: boolean): void {
    this.floatingTexts.push({
      x: x - 6,
      yOffset: -28,
      floor,
      text: isCrit ? `CRIT -${damage}!` : `-${damage}`,
      color: isCrit ? PALETTE.warmLight : PALETTE.danger,
      age: 0,
      duration: 0.75
    });
    const count = isCrit ? 7 : 4;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        yOffset: -14,
        vx: (Math.random() - 0.5) * 65,
        vy: -Math.random() * 45 - 10,
        floor,
        color: isCrit && i % 2 === 0 ? PALETTE.warmLight : PALETTE.danger,
        size: isCrit ? 2 : 1,
        age: 0,
        duration: 0.35 + Math.random() * 0.2
      });
    }
  }

  private dropZombieSalvage(state: GameState): void {
    if (Math.random() > 0.55) return;
    const drops: Array<[string, number]> = [
      ['nails', 3],
      ['cloth', 2],
      ['charcoal', 2],
      ['ammo_pistol', 3],
      ['plank', 1],
      ['canned_food', 1]
    ];
    const [itemId, count] = drops[Math.floor(Math.random() * drops.length)];
    const left = addItem(state.player.inventory, this.data.items, itemId, count);
    if (left < count) {
      state.statsLog.itemsLooted += count - left;
      this.showToast(
        `Thu được từ zombie: ${this.data.items[itemId]?.name ?? itemId} x${count - left}`
      );
    }
  }

  private startRescueCutscene(state: GameState): void {
    this.cutsceneMode = 'rescue';
    this.ambushZombieSpawned = false;
    this.ambushBiteDone = false;
    this.ambushBiteTimer = 0;
    this.screen = 'rescue_cutscene';
    this.cutsceneTimer = 0;
    this.heliX = 660;
    this.heliYOffset = -110;
    this.playerBoarded = false;
    this.boardedIds.clear();

    // Bring all living survivors (both Floor 30 and Hotel Survivor Base) onto the Roof to board
    const allSurvivors = state.npcs.filter(
      (n) => n.alive && (n.recruited || n.location === 'hotel_base')
    );
    allSurvivors.forEach((npc, idx) => {
      npc.recruited = true;
      npc.floor = ROOF_FLOOR;
      npc.x = 320 + idx * 9;
    });
    state.player.floor = ROOF_FLOOR;
    state.player.x = 510;
    state.player.facing = 1;
    this.camX = Math.max(0, 560 - LOGICAL_WIDTH / 2);
    this.camY = floorToBaseY(ROOF_FLOOR) - 12 - LOGICAL_HEIGHT * 0.55;
  }

  private startSignal7AmbushCutscene(state: GameState): void {
    this.cutsceneMode = 'signal7_ambush';
    this.ambushZombieSpawned = false;
    this.ambushBiteDone = false;
    this.ambushBiteTimer = 0;
    this.screen = 'rescue_cutscene';
    this.cutsceneTimer = 0;
    this.heliX = 660;
    this.heliYOffset = -110;
    this.playerBoarded = false;
    this.boardedIds.clear();

    state.zombies = state.zombies.filter((z) => z.floor !== ROOF_FLOOR);
    state.player.floor = ROOF_FLOOR;
    state.player.x = 490;
    state.player.facing = 1;
    this.camX = Math.max(0, 560 - LOGICAL_WIDTH / 2);
    this.camY = floorToBaseY(ROOF_FLOOR) - 12 - LOGICAL_HEIGHT * 0.55;
  }

  private updateRescueCutscene(dt: number, state: GameState): void {
    this.cutsceneTimer += dt;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 1.4);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.yOffset += p.vy * dt;
      p.vy += 180 * dt;
      if (p.age >= p.duration) this.particles.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.age += dt;
      f.yOffset -= 14 * dt;
      if (f.age >= f.duration) this.floatingTexts.splice(i, 1);
    }
    const padX = 565;

    if (this.cutsceneMode === 'signal7_ambush') {
      // 1. Black helicopter descends onto roof pad (0..2.2s)
      if (this.cutsceneTimer < 2.2) {
        const t = Math.min(1, this.cutsceneTimer / 2.2);
        const ease = 1 - Math.pow(1 - t, 2);
        this.heliX = 660 + (padX - 660) * ease;
        this.heliYOffset = -110 * (1 - ease);
        return;
      }

      this.heliX = padX;
      this.heliYOffset = 0;

      // 2. Player walks toward the black helicopter; zombie leaps out when player gets close
      if (!this.ambushBiteDone) {
        if (!this.ambushZombieSpawned) {
          state.player.x += 58 * dt;
          if (state.player.x >= 526) {
            this.ambushZombieSpawned = true;
            spawnSingleZombie(state, this.data, ROOF_FLOOR, 35, 'runner');
            const z = state.zombies[state.zombies.length - 1];
            if (z) {
              z.floor = ROOF_FLOOR;
              z.x = padX - 6;
              z.facing = -1;
              z.state = 'chase';
            }
            this.audio.play('zombie_growl', 0, 0.9, 'Zombie lao ra từ trực thăng đen!');
          }
        } else {
          const z = state.zombies.find((zb) => zb.floor === ROOF_FLOOR);
          if (z) {
            z.x -= 82 * dt;
            z.facing = -1;
            if (Math.abs(z.x - state.player.x) <= 14) {
              this.ambushBiteDone = true;
              this.ambushBiteTimer = 0;
              state.player.hurtFlash = 0.7;
              state.player.stats.health = 0;
              this.screenShake = 0.75;
              this.spawnHitEffects(state.player.x, ROOF_FLOOR, 100, true);
              this.audio.play('hit', 0, 1, 'Bạn đã bị zombie cắn chết!');
            }
          } else {
            this.ambushBiteDone = true;
            this.ambushBiteTimer = 0;
            state.player.stats.health = 0;
          }
        }
        return;
      }

      // 3. Wait 2.0s after zombie bites & kills player before showing Bad Ending (Ending B)
      this.ambushBiteTimer += dt;
      if (state.player.hurtFlash > 0) {
        state.player.hurtFlash = Math.max(0, state.player.hurtFlash - dt);
      }
      if (this.ambushBiteTimer >= 2.0) {
        state.flags.trustedSignal7 = true;
        this.endingResult = evaluateGameEnding(state) ?? {
          ending: 'B',
          title: 'KẾT THÚC B — BẪY TÍN HIỆU 7',
          description:
            'Bạn tin theo "Tín hiệu 7" và phát tín hiệu vào Ngày 20. Một chiếc trực thăng màu đen đáp xuống sân thượng — khi bạn tiến lại gần, một con zombie lao ra cắn chết bạn!'
        };
        this.screen = 'ending';
        this.audio.setAmbient('none');
        clearSavedGame();
      }
      return;
    }

    // 1. Helicopter descends onto roof pad (0..2.2s)
    if (this.cutsceneTimer < 2.2) {
      const t = Math.min(1, this.cutsceneTimer / 2.2);
      const ease = 1 - Math.pow(1 - t, 2);
      this.heliX = 660 + (padX - 660) * ease;
      this.heliYOffset = -110 * (1 - ease);
    } else if (this.cutsceneTimer < 5.6) {
      // 2. All survivors (Floor 30 + Hotel Survivor Base) & player walk into helicopter cabin
      this.heliX = padX;
      this.heliYOffset = 0;
      const survivors = state.npcs.filter(
        (n) => n.alive && (n.recruited || n.location === 'hotel_base')
      );
      for (const npc of survivors) {
        if (this.boardedIds.has(npc.id)) continue;
        npc.x += 92 * dt;
        if (npc.x >= padX - 4) {
          this.boardedIds.add(npc.id);
          npc.alive = false; // boarded into cabin visually (restored before ending eval!)
        }
      }
      if (!this.playerBoarded) {
        state.player.x += 58 * dt;
        if (state.player.x >= padX - 2) {
          this.playerBoarded = true;
        }
      }
    } else {
      // 3. Helicopter lifts off forward (nose-first, left & up) until completely off screen
      this.playerBoarded = true;
      for (const npc of state.npcs) {
        if (npc.recruited && this.boardedIds.has(npc.id)) {
          npc.alive = false;
        }
      }
      this.heliX -= 92 * dt;
      this.heliYOffset -= 56 * dt;

      if (this.heliX < this.camX - 65 || this.heliYOffset < -165) {
        // Restore recruited alive flags for accurate ending evaluation & stats
        for (const npc of state.npcs) {
          if (this.boardedIds.has(npc.id)) npc.alive = true;
        }
        state.flags.roofSignaledDay30 = true;
        const ended = evaluateGameEnding(state);
        this.endingResult = ended ?? {
          ending: 'A',
          title: 'KẾT THÚC A — CỨU HỘ THÀNH CÔNG',
          description: 'Trực thăng cứu hộ đưa bạn và mọi người rời khỏi Tầng 30 an toàn!'
        };
        this.screen = 'ending';
        this.audio.setAmbient('none');
        clearSavedGame();
      }
    }
  }

  private activateFiveTapCheat(state: GameState): void {
    state.player.infiniteAmmo = true;
    state.player.freeCraft = true;
    this.audio.play('consume', 0, 0.9);
    this.showToast('CHEAT KÍCH HOẠT: Đạn VÔ HẠN & Chế tạo KHÔNG GIỚI HẠN!', 3.5);
  }
}
