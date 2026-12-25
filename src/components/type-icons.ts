import { BookOpen, Images, Play, type LucideIcon } from "lucide-react";
import type { TitleTypeValue } from "@/lib/title-type";

/** The icon for each kind of title, on cards and in the banner. */
export const TYPE_ICONS: Record<TitleTypeValue, LucideIcon> = {
  COMIC: BookOpen,
  VIDEO: Play,
  ALBUM: Images,
};
