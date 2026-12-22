/** All user-facing text. The site is Vietnamese only. */
export const messages = {
  siteName: "Own Space",
  siteDescription: "Truyện tranh và video của Own Space",
  nav: {
    home: "Trang chủ",
    browse: "Duyệt",
    search: "Tìm kiếm",
    videos: "Video",
  },
  home: {
    featured: "Nổi bật",
    readNow: "Đọc ngay",
    watchNow: "Xem ngay",
    continueReading: "Đọc tiếp",
    newUpdates: "Mới cập nhật",
    newVideos: "Video mới",
    seeAll: "Xem tất cả",
    emptyRow: "Chưa có nội dung nào ở đây.",
  },
  title: {
    chapter: "Chương",
    episode: "Tập",
  },
  auth: {
    title: "Đăng nhập",
    email: "Email",
    password: "Mật khẩu",
    submit: "Đăng nhập",
    submitting: "Đang đăng nhập",
    invalid: "Email hoặc mật khẩu không đúng.",
    rateLimited: "Bạn thử quá nhiều lần. Vui lòng đợi 15 phút.",
    logout: "Đăng xuất",
  },
  error: {
    title: "Có lỗi xảy ra. Vui lòng thử lại.",
    retry: "Thử lại",
  },
  a11y: {
    mainNav: "Điều hướng chính",
    sectionsNav: "Các mục",
    skipToContent: "Bỏ qua, đến nội dung chính",
    loading: "Đang tải",
  },
} as const;
