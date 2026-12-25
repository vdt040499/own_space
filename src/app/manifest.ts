import type { MetadataRoute } from "next";
import icon192 from "@/assets/logo/icon-192.png";
import icon512 from "@/assets/logo/icon-512.png";
import maskable512 from "@/assets/logo/icon-maskable-512.png";
import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";

const icon = (
  { src, width, height }: typeof icon192,
  purpose: "any" | "maskable",
) => ({ src, sizes: `${width}x${height}`, type: "image/png", purpose });

/**
 * Gives Android the logo for its home screen. The site still opens in the
 * normal browser, where people are logged in and have a Back button.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: messages.siteName,
    short_name: messages.siteName,
    start_url: routes.home,
    display: "browser",
    icons: [
      icon(icon192, "any"),
      icon(icon512, "any"),
      icon(maskable512, "maskable"),
    ],
  };
}
