import type { CareKind } from "./use-farm";

// Trò của bò: mở dần theo cấp. ms = diễn trong bao lâu, khớp với farm.css
export const TRICKS = {
  jump: { label: "Nhảy", level: 1, ms: 1900 },
  tongue: { label: "Lè lưỡi", level: 1, ms: 2400 },
  dance: { label: "Nhún nhảy", level: 3, ms: 3200 },
  spin: { label: "Xoay vòng", level: 6, ms: 2200 },
  roll: { label: "Lăn cỏ", level: 10, ms: 2800 },
  stand: { label: "Đứng hai chân", level: 15, ms: 3000 },
  fly: { label: "Bò siêu nhân", level: 25, ms: 4200 },
} as const;
export type Trick = keyof typeof TRICKS;
export const isTrick = (kind: string): kind is Trick => Object.hasOwn(TRICKS, kind);
export const tricksOf = (level: number) => (Object.keys(TRICKS) as Trick[]).filter((trick) => level >= TRICKS[trick].level);

// Đứng cạnh bò thì làm được mấy chuyện này
export const PLAYS = {
  kick: { label: "Sút đít", ms: 1300 },
  pet: { label: "Xoa đầu", ms: 2600 },
  kiss: { label: "Hôn", ms: 2400 },
} as const;
export type Play = keyof typeof PLAYS;
export const isPlay = (kind: string): kind is Play => Object.hasOwn(PLAYS, kind);
export const RIDE_LEVEL = 4;

// {ten} = tên người đang đứng gần
const LINES = {
  pass: [
    "Ê {ten}, đi đâu đó?", "{ten} đi ngang mà không chào tui hả?", "Đi qua đi lại chóng mặt quá {ten} ơi", "Ủa {ten}, có mang cỏ không?",
    "Đi bộ nhiều tốt cho sức khoẻ đó {ten}", "Nhìn gì? Chưa thấy bò đẹp hả?", "{ten} ơi, đứng lại tám chút coi", "Ụm bò! Giật mình chưa?",
    "Trốn việc ra đây chơi phải không {ten}?", "Dáng đi của {ten} nhìn quen lắm nha", "Chạy chậm thôi, bụi bay vô mũi tui", "Lại là {ten} nữa hả, nhớ tui rồi chứ gì",
  ],
  touch: [
    "Á, nhột!", "Đụng nữa là tính tiền à nha", "Coi tui diễn nè!", "Ụm bòoo!", "Tay {ten} rửa chưa đó?", "Đừng chọc, tui là bò chứ bộ",
    "Xem xong nhớ vỗ tay nha", "Nghề chính là làm bò, nghề phụ là diễn viên", "Làm trò con bò thì tui số một", "Chạm nhẹ thôi, tui mong manh lắm",
  ],
  food: ["Cỏ này ngon ghê!", "Nhoàm nhoàm… thêm miếng nữa", "Cỏ tươi vầy mới là cỏ chứ", "Ăn trước đã, giảm cân tính sau", "{ten} là nhất!"],
  water: ["Ực ực… đã quá!", "Mát tới bốn cái bao tử luôn", "Uống nước nhớ nguồn, nhớ cả {ten}", "Có đá không {ten}?"],
  clean: ["Chà chỗ lưng giùm, ngứa quá", "Thơm chưa? Ngửi thử coi", "Ê ê, xà bông vô mắt!", "Tắm xong chắc tui đẹp nhất xóm"],
  joy: ["Hihi, gãi chỗ đó đó", "Thương {ten} ghê", "Gãi nữa đi, đừng ngưng", "Được cưng là tui lớn lẹ lắm nha"],
  milk: ["Nhẹ tay thôi nha", "Sữa sạch 100% luôn đó", "Bán được nhớ chia tui ít cỏ", "Nhẹ cả người!"],
  steal: ["Ê! Trộm sữa bà con ơi!", "Tui nhớ mặt {ten} rồi nha!", "Vắt lén mà tay lạnh ngắt vậy?", "Tui méc chủ tui cho coi!"],
  hungry: ["Đói quá… có ai không?", "Bụng tui kêu to hơn tui luôn rồi", "Cho xin ba bó cỏ đi mà"],
  thirsty: ["Khát khô cả cổ", "Nước… nước…", "Máng cạn rồi kìa"],
  dirty: ["Tui hôi tới mức ruồi cũng quen mặt", "Lâu rồi chưa tắm nha", "Ai dọn giùm mấy bãi này với"],
  lonely: ["Chán quá, vuốt tui cái coi", "Không ai chơi với tui hết…", "Buồn như bò mất cỏ"],
  night: ["Khuya rồi, cho tui vô chuồng ngủ đi", "Oáp… buồn ngủ ghê", "Trăng đẹp vậy mà phải đi ngủ"],
  idle: [
    "Hôm nay trời đẹp ghê", "Nhai lại là một nghệ thuật", "Không biết bên kia hàng rào cỏ có xanh hơn không", "Ụm bò…", "Làm bò cũng nhiều áp lực lắm chứ",
    "Deadline là gì? Ăn được không?", "Mình nhai, mình nghĩ, mình nhai tiếp", "Lớn lên tui muốn làm bò chúa", "Thứ mấy rồi ta?",
  ],
  asleep: ["Zzz… cỏ… nhiều cỏ quá…", "Khò… khò…", "Năm phút nữa thôi…", "Suỵt, tui đang ngủ mà"],
  sleep: ["Ngủ ngon nha {ten}", "Oáp… tui đi ngủ đây"],
  wake: ["Ngủ đã quá!", "Sáng rồi hả? Cỏ đâu?", "Đang mơ đẹp mà kêu…"],
  guest: ["A, {ten} ghé chơi kìa!", "Chào {ten}, có quà không?", "{ten} tới rồi, giữ chặt bình sữa!"],
  kick: ["Ui da! Cái mông tui!", "Ai chơi kỳ vậy {ten}!", "Sút nữa tui giận á!", "Á á á! Bò bay!", "{ten} nhớ mặt tui đó!"],
  kiss: ["Ơ… mắc cỡ quá à", "Chụt! Thơm ghê", "Lỡ dính cỏ rồi kìa {ten}", "Hôn nữa đi, má bên này nè", "Tim tui đập lệch nhịp luôn"],
  ride: ["Bám chặt nha {ten}!", "Nhong nhong nhong…", "{ten} nặng hơn bữa trước đó nha", "Xe ôm bò, đi đâu cũng tới"],
  tooSmall: ["Tui còn nhỏ xíu, lên cấp 4 rồi hãy cưỡi", "Đè tui xẹp lép bây giờ!"],
  taken: ["Đang chở khách rồi, đợi chút", "Từ từ, đang bận chở người ta"],
  fish: ["Cá có đồ ăn mà tui không có hả?", "Mấy con cá ăn khoẻ ghê", "Cho cá ăn xong nhớ tới tui nha"],
  grew: ["Tui lớn thêm rồi nè!", "Lên cấp rồi, nhìn oai chưa?"],
};
export type Topic = keyof typeof LINES;

let last = "";
export const lineFor = (topic: Topic, name = "bạn") => {
  const pool = LINES[topic].filter((line) => line !== last);
  last = pool[Math.floor(Math.random() * pool.length)];
  return last.replaceAll("{ten}", name);
};

/** Không ai chọc thì bò tự than: thiếu gì than nấy */
export const moodTopic = (stats: Record<CareKind, number>, night: boolean): Topic => {
  const worst = (Object.keys(stats) as CareKind[]).sort((a, b) => stats[a] - stats[b])[0];
  if (stats[worst] < 35) return ({ food: "hungry", water: "thirsty", clean: "dirty", joy: "lonely" } as const)[worst];
  return night && Math.random() < 0.6 ? "night" : "idle";
};
