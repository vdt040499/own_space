"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

type Slide = { slug: string; name: string; content: React.ReactNode };

const ARROW_CLASS =
  "hidden size-10 place-items-center rounded-full bg-black/60 text-white press hover:bg-black/80 disabled:opacity-40 md:grid";

/**
 * The home banner. Swiping is plain CSS scroll snapping; the buttons only
 * scroll the same track. It never moves by itself, so nothing slides away while
 * someone reads, and slides off screen are inert so Tab skips them.
 */
export function FeaturedCarousel({ slides }: { slides: Slide[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);

  const show = (index: number) => {
    const el = track.current;
    el?.scrollTo({ left: index * el.clientWidth });
  };
  const onScroll = () => {
    const el = track.current;
    if (el) setCurrent(Math.round(el.scrollLeft / el.clientWidth));
  };

  return (
    <section aria-label={messages.home.featured} className="relative -mt-14">
      <ul
        ref={track}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto scroll-smooth [scrollbar-width:none] motion-reduce:scroll-auto"
      >
        {slides.map((slide, index) => (
          <li
            key={slide.slug}
            inert={index !== current}
            className="w-full shrink-0 snap-start"
          >
            {slide.content}
          </li>
        ))}
      </ul>

      {slides.length > 1 ? (
        <div className="absolute inset-x-0 bottom-3 mx-auto flex max-w-6xl items-center gap-3 px-2 md:px-6">
          <div className="flex">
            {slides.map((slide, index) => (
              <button
                key={slide.slug}
                type="button"
                onClick={() => show(index)}
                aria-label={`${messages.home.showSlide} ${slide.name}`}
                aria-current={index === current ? "true" : undefined}
                className="group/dot grid h-8 min-w-6 place-items-center px-1"
              >
                <span
                  className={cn(
                    "h-1.5 rounded-full transition-[width,background-color] duration-300 ease-[var(--ease-soft)] motion-reduce:transition-none",
                    index === current
                      ? "w-8 bg-primary"
                      : "w-1.5 bg-white/50 group-hover/dot:bg-white",
                  )}
                />
              </button>
            ))}
          </div>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => show(current - 1)}
              disabled={current === 0}
              aria-label={messages.home.previousSlide}
              className={ARROW_CLASS}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => show(current + 1)}
              disabled={current === slides.length - 1}
              aria-label={messages.home.nextSlide}
              className={ARROW_CLASS}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
