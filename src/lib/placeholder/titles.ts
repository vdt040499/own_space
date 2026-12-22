/** The fields a card needs. Phase 2 fills this from the database. */
export type CardTitle = {
  slug: string;
  name: string;
  type: "COMIC" | "VIDEO";
  /** Latest chapter (comic) or episode (video) number. */
  latestNumber: number;
  genres: string[];
};

/** One horizontal row on the home page. */
export type HomeRow = {
  id: string;
  heading: string;
  items: CardTitle[];
  /** true: drop the row when empty; false: show the empty-state message. */
  hideWhenEmpty: boolean;
  /** Card shape for the row. */
  variant?: "cover" | "video";
};

/** Rows to render, in order: empty rows are dropped only if they ask to be. */
export function visibleRows(rows: HomeRow[]): HomeRow[] {
  return rows.filter((row) => row.items.length > 0 || !row.hideWhenEmpty);
}

// Original placeholder content (project rule: no real titles or characters).
const comic = (
  slug: string,
  name: string,
  latestNumber: number,
  genres: string[],
): CardTitle => ({ slug, name, type: "COMIC", latestNumber, genres });

const video = (
  slug: string,
  name: string,
  latestNumber: number,
  genres: string[],
): CardTitle => ({ slug, name, type: "VIDEO", latestNumber, genres });

export const featuredTitle: CardTitle & { description: string } = {
  ...comic("truyen-dac-sac-huu-nghi", "Truyện Đặc Sắc Hữu Nghị", 12, [
    "Phiêu lưu",
  ]),
  description:
    "Hai người bạn thất lạc nhau sau trận lũ năm ấy, mỗi người giữ một nửa tấm bản đồ dẫn về ngôi làng cũ.",
};

export const newComics: CardTitle[] = [
  featuredTitle,
  comic("den-long-pho-co", "Đèn Lồng Phố Cổ", 7, ["Kỳ ảo"]),
  comic(
    "nguoi-gac-hai-dang-va-nhung-con-tau-khong-ve",
    "Người Gác Hải Đăng và Những Con Tàu Không Bao Giờ Trở Về",
    3,
    ["Bí ẩn"],
  ),
  comic("meo-mun-tiem-banh", "Mèo Mun Tiệm Bánh", 21, ["Đời thường"]),
  comic("vo-si-gio-bac", "Võ Sĩ Gió Bấc", 15, ["Hành động"]),
  comic("mua-ha-o-da-lat", "Mùa Hạ Ở Đà Lạt", 5, ["Tình cảm"]),
  comic("robot-nho-va-cay-xoai", "Robot Nhỏ và Cây Xoài", 9, ["Khoa học"]),
  comic("chuyen-xom-chai", "Chuyện Xóm Chài", 4, ["Đời thường"]),
  comic("thanh-pho-trong-guong", "Thành Phố Trong Gương", 11, ["Kỳ ảo"]),
];

export const newVideos: CardTitle[] = [
  video("hau-truong-ve-truyen", "Hậu Trường Vẽ Truyện", 6, ["Hậu trường"]),
  video("phac-thao-nhan-vat", "Phác Thảo Nhân Vật Từ Đầu", 3, ["Hướng dẫn"]),
  video("to-mau-den-long", "Tô Màu Đèn Lồng Phố Cổ", 2, ["Hướng dẫn"]),
  video("mot-ngay-cua-tac-gia", "Một Ngày Của Tác Giả", 1, ["Đời thường"]),
  video("am-thanh-xom-chai", "Âm Thanh Xóm Chài", 4, ["Thư giãn"]),
  video("hoat-hinh-meo-mun", "Hoạt Hình Mèo Mun", 2, ["Hoạt hình"]),
];

/** Phase 3 reads this from browser storage; here it is a fixed sample. */
export const continueReading: CardTitle[] = [
  comic("den-long-pho-co", "Đèn Lồng Phố Cổ", 6, ["Kỳ ảo"]),
  comic("meo-mun-tiem-banh", "Mèo Mun Tiệm Bánh", 18, ["Đời thường"]),
  comic("vo-si-gio-bac", "Võ Sĩ Gió Bấc", 14, ["Hành động"]),
];
