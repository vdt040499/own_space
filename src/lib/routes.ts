/** Appends only the query values that are set. */
function withQuery(
  path: string,
  params: Record<string, string | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/** Everything under this path is for the owner only. */
export const ADMIN_BASE = "/admin";

/** True for `/admin` and every path below it. */
export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_BASE || pathname.startsWith(`${ADMIN_BASE}/`);
}

const API_BASE = "/api";

/** True for the JSON endpoints, which answer with a status, not a redirect. */
export function isApiPath(pathname: string): boolean {
  return pathname.startsWith(`${API_BASE}/`);
}

/** True when a navigation link owns the current path. Home owns only itself. */
export function isActivePath(href: string, pathname: string): boolean {
  if (href === "/") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The library page and everything opened from it: titles and chapters. */
export function isAdminLibraryPath(pathname: string): boolean {
  return (
    pathname === ADMIN_BASE ||
    pathname.startsWith(`${ADMIN_BASE}/titles/`) ||
    pathname.startsWith(`${ADMIN_BASE}/chapters/`)
  );
}

/** Every internal path is built here, so pages never hardcode URLs. */
export const routes = {
  home: "/",
  login: "/login",
  admin: {
    home: ADMIN_BASE,
    /** The library with one filter on. */
    library: (show?: string): string => withQuery(ADMIN_BASE, { show }),
    genres: `${ADMIN_BASE}/genres`,
    categories: `${ADMIN_BASE}/categories`,
    devices: `${ADMIN_BASE}/devices`,
    people: `${ADMIN_BASE}/people`,
    newTitle: `${ADMIN_BASE}/titles/new`,
    title: (id: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(id)}`,
    /** The pictures a video's cover can be made from, and its MP4 file. */
    stills: (titleId: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(titleId)}/stills`,
    videoFile: (titleId: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(titleId)}/video-file`,
    newChapter: (titleId: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(titleId)}/chapters/new`,
    chapter: (id: string): string =>
      `${ADMIN_BASE}/chapters/${encodeURIComponent(id)}`,
    preview: (id: string): string =>
      `${ADMIN_BASE}/chapters/${encodeURIComponent(id)}/preview`,
    /** The unedited picture of an album photo, for the editor. */
    photoSource: (photoId: string): string =>
      `${ADMIN_BASE}/photos/${encodeURIComponent(photoId)}/source`,
    /** An image of an owner-only title. */
    albumPreview: (id: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(id)}/preview`,
    image: (key: string): string =>
      `${ADMIN_BASE}/images/${key.split("/").map(encodeURIComponent).join("/")}`,
  },
  browse: "/browse",
  search: "/search",
  videos: "/videos",
  albums: "/albums",
  terms: "/terms",
  account: "/account",
  /** JSON, POST: copies reading progress between a friend's devices. */
  progress: `${API_BASE}/progress`,
  /** JSON: the current cards of the given titles. */
  recentTitles: (slugs: readonly string[]): string =>
    `${API_BASE}/recent-titles?${new URLSearchParams(
      slugs.map((slug) => ["slug", slug]),
    )}`,
  /** Files, for a plain `<a>`: a `<Link>` would download while prefetching. */
  downloads: {
    photo: (id: string): string =>
      `${API_BASE}/downloads/photos/${encodeURIComponent(id)}`,
    album: (slug: string): string =>
      `${API_BASE}/downloads/albums/${encodeURIComponent(slug)}`,
    video: (slug: string): string =>
      `${API_BASE}/downloads/videos/${encodeURIComponent(slug)}`,
  },
  title: (slug: string): string => `/titles/${encodeURIComponent(slug)}`,
  /** Reader path; `page` adds the anchor the reader scrolls to. */
  chapter: (slug: string, number: number, page?: number): string =>
    `/titles/${encodeURIComponent(slug)}/chapters/${number}${
      page ? `#page-${page}` : ""
    }`,
  videosWith: (filters: {
    category?: string;
    tag?: string;
    cursor?: string;
  }): string => withQuery("/videos", filters),
  albumsWith: (filters: { genre?: string; cursor?: string }): string =>
    withQuery("/albums", filters),
  browseWith: (filters: {
    type?: string;
    genre?: string;
    cursor?: string;
  }): string => withQuery("/browse", filters),
  searchWith: (q: string, cursor?: string): string =>
    withQuery("/search", { q, cursor }),
} as const;
