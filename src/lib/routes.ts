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

/** Every internal path is built here, so pages never hardcode URLs. */
export const routes = {
  home: "/",
  login: "/login",
  admin: {
    home: ADMIN_BASE,
    genres: `${ADMIN_BASE}/genres`,
    categories: `${ADMIN_BASE}/categories`,
    devices: `${ADMIN_BASE}/devices`,
    newTitle: `${ADMIN_BASE}/titles/new`,
    title: (id: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(id)}`,
    newChapter: (titleId: string): string =>
      `${ADMIN_BASE}/titles/${encodeURIComponent(titleId)}/chapters/new`,
    chapter: (id: string): string =>
      `${ADMIN_BASE}/chapters/${encodeURIComponent(id)}`,
    preview: (id: string): string =>
      `${ADMIN_BASE}/chapters/${encodeURIComponent(id)}/preview`,
    /** An image of an owner-only title. */
    image: (key: string): string =>
      `${ADMIN_BASE}/images/${key.split("/").map(encodeURIComponent).join("/")}`,
  },
  browse: "/browse",
  search: "/search",
  videos: "/videos",
  terms: "/terms",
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
  browseWith: (filters: {
    type?: string;
    genre?: string;
    cursor?: string;
  }): string => withQuery("/browse", filters),
  searchWith: (q: string, cursor?: string): string =>
    withQuery("/search", { q, cursor }),
} as const;
