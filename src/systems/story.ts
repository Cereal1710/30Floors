import { SeededRNG } from '../core/rng';
import { EndingType, EventDef, GameData, GameState } from '../types';
import { addItem } from './inventory';

export interface RadioReport {
  title: string;
  body: string;
  isSignal7: boolean;
}

export function rollDailyEvent(state: GameState, data: GameData): EventDef | null {
  const rng = new SeededRNG((state.seed + state.day * 4999) | 0);
  const eligible = data.events.filter((e) => state.day >= e.minDay);
  for (const ev of eligible) {
    if (rng.next() < ev.chance) {
      return ev;
    }
  }
  return null;
}

export function applyMorningEventEffects(state: GameState, data: GameData, ev: EventDef | null): string {
  if (!ev) return 'Không có biến cố đặc biệt nào sáng nay.';
  for (const eff of ev.effects) {
    if (eff.type === 'rain' && state.home.rainCollector) {
      const cap = state.home.rainCollector.container === 'bucket' ? 3 : 1;
      state.home.rainCollector.waterUnits = cap;
      return `${ev.text} (Đã hứng được ${cap} Nước bẩn ở ban công!)`;
    }
    if (eff.type === 'door_gift') {
      addItem(state.home.storage, data.items, 'canned_food', 1);
      addItem(state.home.storage, data.items, 'bandage', 1);
    }
    if (eff.type === 'morale_boost' && eff.amount) {
      state.player.stats.morale = Math.min(100, state.player.stats.morale + eff.amount);
    }
  }
  return ev.text;
}

export function getDailyRadioReport(state: GameState): RadioReport {
  if (
    state.day >= 5 &&
    state.day < 30 &&
    (state.day === 5 || state.day === 10 || state.day === 15 || state.day === 20 || state.day === 25)
  ) {
    state.flags.signal7Appeared = true;
    return {
      title: 'TÍN HIỆU 7 (Không rõ nguồn)',
      body:
        state.day === 5
          ? '"Này người trên tầng 30... Đội cứu hộ sẽ tới sớm vào ngày 20 nếu cậu lên mái phát tín hiệu ngay!"'
          : state.day === 20 || state.day === 25
            ? '"Chúng tôi đang bay ngang khu vực! Đừng chờ ngày 30 nữa, lên mái phát tín hiệu ngay đi — hoặc bỏ lỡ mãi mãi!"'
            : '"Nghe rõ không? Đội cứu hộ chính thức chỉ là tin đồn. Hãy giữ đồ cho riêng mình, đừng tin hàng xóm!"',
      isSignal7: true
    };
  }

  if (state.day >= 30) {
    return {
      title: 'TẦN SỐ KHẨN CẤP 144.8 — BÌNH MINH 30',
      body: '"Đội cứu hộ BÌNH MINH 30 xác nhận đang tiếp cận tòa nhà. Yêu cầu toàn bộ người sống sót lên sân thượng TẦNG 30 và kích hoạt trạm phát tín hiệu bằng Radio ngay hôm nay!"',
      isSignal7: false
    };
  }

  const tips = [
    'Tần số 144.8 lặp lại: "Trực thăng cứu hộ sẽ quét khu vực vào Ngày 30. Cần có tín hiệu Radio từ sân thượng."',
    'Bản tin ngắn: "Nguồn nước thành phố đã nhiễm khuẩn. Luôn đun sôi hoặc lọc trước khi uống."',
    'Nhiễu sóng nặng... chỉ nghe thoáng: "...nhớ mã xác thực BÌNH MINH 30... đừng tin các đài gọi trước ngày 30..."',
    'Dự báo thời tiết: "Áp thấp đang hình thành, có thể có mưa rào giúp thu nước qua chậu hứng mưa trên mái."'
  ];
  return {
    title: `BẢN TIN RADIO — NGÀY ${state.day}`,
    body: tips[(state.day - 1) % tips.length],
    isSignal7: false
  };
}

export interface JournalOption {
  id: 'help' | 'selfish' | 'hope';
  label: string;
  effectText: string;
}

export const JOURNAL_OPTIONS: JournalOption[] = [
  {
    id: 'help',
    label: 'Tôi vẫn sẽ giúp bà Hạnh và những người còn sống nếu có thể.',
    effectText: '+4 Tinh thần, ghi nhận lòng trắc ẩn'
  },
  {
    id: 'selfish',
    label: 'Trong ngày tận thế, giữ lấy tài nguyên cho mình là cách duy nhất.',
    effectText: '+2 Thể lực hồi phục, hướng thực dụng'
  },
  {
    id: 'hope',
    label: 'Chỉ còn vài ngày nữa đến ngày 30. Tôi nhất định sẽ đưa mọi người lên mái.',
    effectText: '+6 Tinh thần, giữ vững hy vọng'
  }
];

export function applyJournalChoice(state: GameState, choice: JournalOption['id']): void {
  state.flags.journalDoneToday = true;
  if (choice === 'help') {
    state.flags.helpedNeighbor += 1;
    state.player.stats.morale = Math.min(100, state.player.stats.morale + 4);
  } else if (choice === 'selfish') {
    state.flags.selfishChoices += 1;
    state.player.stats.stamina = Math.min(100, state.player.stats.stamina + 15);
  } else {
    state.flags.keptHope += 1;
    state.player.stats.morale = Math.min(100, state.player.stats.morale + 6);
  }
}

export function evaluateGameEnding(
  state: GameState
): { ending: EndingType; title: string; description: string } | null {
  if (state.flags.trustedSignal7 && state.day >= 20 && !state.flags.roofSignaledDay30) {
    return {
      ending: 'B',
      title: 'KẾT THÚC B — BẪY TÍN HIỆU 7',
      description:
        'Bạn tin theo "Tín hiệu 7" và phát tín hiệu vào Ngày 20. Một chiếc trực thăng màu đen đáp xuống sân thượng — khi bạn tiến lại gần, một con zombie lao ra cắn chết bạn!'
    };
  }
  if (state.player.stats.health <= 0) {
    return {
      ending: 'C',
      title: 'KẾT THÚC C — THẤT BẠI',
      description: 'Bạn gục ngã trong tòa nhà tối om. Tầng 30 lại chìm vào im lặng.'
    };
  }
  if (state.statsLog.daysWaterZero >= 2 || state.statsLog.daysFoodZero >= 2) {
    return {
      ending: 'C',
      title: 'KẾT THÚC C — KIỆT SỨC',
      description: 'Thiếu nước và lương thực kéo dài hai ngày liên tiếp khiến bạn không thể gắng gượng thêm.'
    };
  }
  if (state.nightState.breached) {
    return {
      ending: 'C',
      title: 'KẾT THÚC C — CỬA BỊ PHÁ',
      description: 'Cánh cửa căn hộ vỡ tung trong đêm. Đàn zombie tràn vào trước khi trời kịp sáng.'
    };
  }

  if (state.flags.roofSignaledDay30) {
    if (
      state.flags.helpedNeighbor >= 3 &&
      state.player.stats.morale >= 65 &&
      state.notesFound.length >= 6
    ) {
      return {
        ending: 'D',
        title: 'KẾT THÚC D (ẨN) — BÌNH MINH & SỰ THẬT',
        description:
          'Trực thăng BÌNH MINH 30 hạ cánh xuống mái ngày thứ 30. Toàn bộ những người sống sót trên Tầng 30 cùng bạn lên khoang an toàn và trao lại tập ghi chú về nguồn gốc dịch bệnh.'
      };
    }
    const rescuedCount = state.npcs.filter((n) => n.recruited && n.alive).length;
    return {
      ending: 'A',
      title: 'KẾT THÚC A — CỨU HỘ THÀNH CÔNG',
      description:
        rescuedCount > 0
          ? `Ánh đèn trực thăng quét qua sân thượng Tầng 30 ngày thứ 30. Bạn cùng ${rescuedCount} người sống sót đã được giải cứu rời khỏi tòa nhà an toàn!`
          : 'Trực thăng cứu hộ đáp xuống sân thượng ngày 30 và đưa bạn rời đi an toàn.'
    };
  }

  if (state.flags.trustedSignal7) {
    return {
      ending: 'B',
      title: 'KẾT THÚC B — BẪY TÍN HIỆU 7',
      description:
        'Bạn tin theo "Tín hiệu 7" và phát tín hiệu sớm trước ngày 30. Một chiếc trực thăng màu đen đáp xuống sân thượng — khi bạn tiến lại gần, một con zombie lao ra cắn chết bạn!'
    };
  }

  if (state.day > state.maxDays) {
    return {
      ending: 'B',
      title: 'KẾT THÚC B — LỠ CHUYẾN BAY',
      description:
        'Ngày thứ 30 trôi qua nhưng bạn chưa kịp phát tín hiệu trên mái. Tiếng trực thăng xa dần sau màn sương.'
    };
  }

  return null;
}
