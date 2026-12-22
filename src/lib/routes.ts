/** Every internal path is built here, so pages never hardcode URLs. */
export const routes = {
  home: "/",
  login: "/login",
  browse: "/browse",
  search: "/search",
  videos: "/videos",
  title: (slug: string): string => `/titles/${encodeURIComponent(slug)}`,
} as const;
