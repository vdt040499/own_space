import { PlaceholderCover } from "@/components/placeholder-cover";

/** Made-up posters. This page has no session, so it never shows real covers. */
const POSTERS = [
  "Midnight",
  "Harbor",
  "Orchard",
  "Comet",
  "Tram",
  "Umbrella",
  "Raincoat",
  "Kite",
  "Window",
  "Lantern",
  "Echo",
  "Garden",
  "Violin",
  "Summit",
  "Paper",
  "Ferry",
  "Yarn",
  "Beacon",
] as const;

/** A dim, tilted wall of posters behind the login form. Decorative. */
export function LoginBackdrop() {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
      <div className="wall-drift absolute top-1/2 left-1/2 grid w-[56rem] -translate-1/2 -rotate-6 grid-cols-6 gap-4 md:w-[100rem]">
        {POSTERS.map((name) => (
          <div
            key={name}
            className="aspect-[2/3] overflow-hidden rounded-md opacity-50"
          >
            <PlaceholderCover seed={name} name={name} ratio="2:3" decorative />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 bg-background/70" />
    </div>
  );
}
