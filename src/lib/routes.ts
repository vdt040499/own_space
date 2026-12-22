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

/** Every internal path is built here, so pages never hardcode URLs. */
export const routes = {
  home: "/",
  login: "/login",
  browse: "/browse",
  search: "/search",
  videos: "/videos",
  title: (slug: string): string => `/titles/${encodeURIComponent(slug)}`,
  /** Reader path; `page` adds the anchor the reader scrolls to. */
  chapter: (slug: string, number: number, page?: number): string =>
    `/titles/${encodeURIComponent(slug)}/chapters/${number}${
      page ? `#page-${page}` : ""
    }`,
  browseWith: (filters: {
    type?: string;
    genre?: string;
    cursor?: string;
  }): string => withQuery("/browse", filters),
  searchWith: (q: string, cursor?: string): string =>
    withQuery("/search", { q, cursor }),
} as const;
