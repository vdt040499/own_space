import type { PrismaClient } from "../src/generated/prisma/client";
import {
  SEED_GENRES,
  SEED_PAGE_WIDTH,
  SEED_RIGHTS_NOTE,
  SEED_TITLES,
  seedPageCount,
  seedPageHeight,
  slugify,
} from "./seed-data";

export type SeedSummary = {
  titles: number;
  chapters: number;
  pages: number;
  episodes: number;
};

const MS_PER_HOUR = 60 * 60 * 1000;

/**
 * Writes the original sample content. Safe to run repeatedly: rows are
 * matched by natural keys (genre slug, title slug, title + number), so a
 * second run updates in place and never duplicates. Titles whose slugs are
 * not in the seed data are never read or changed.
 *
 * @param db - A connected Prisma client (the dev database, or a test one).
 * @returns How many titles, chapters, pages and episodes the seed covers.
 */
export async function seed(db: PrismaClient): Promise<SeedSummary> {
  const summary: SeedSummary = {
    titles: 0,
    chapters: 0,
    pages: 0,
    episodes: 0,
  };

  const genreIds = new Map<string, string>();
  for (const genre of SEED_GENRES) {
    const row = await db.genre.upsert({
      where: { slug: genre.slug },
      update: { name: genre.name },
      create: genre,
    });
    genreIds.set(genre.slug, row.id);
  }

  for (const [titleIndex, t] of SEED_TITLES.entries()) {
    const isPublished = t.status === "PUBLISHED";
    const fields = {
      type: t.type,
      name: t.name,
      description: t.description,
      status: t.status,
      // Drafts keep no rating or rights note, like a real unfinished title.
      ageRating: isPublished ? ("ALL" as const) : null,
      rightsNote: isPublished ? SEED_RIGHTS_NOTE : null,
      publishedAt: isPublished ? t.publishedAt : null,
    };
    const title = await db.title.upsert({
      where: { slug: t.slug },
      update: fields,
      create: { slug: t.slug, ...fields },
    });
    summary.titles++;

    await db.titleGenre.deleteMany({ where: { titleId: title.id } });
    await db.titleGenre.createMany({
      data: t.genres.map((name) => {
        const genreId = genreIds.get(slugify(name));
        if (!genreId)
          throw new Error(`Seed genre "${name}" is not in SEED_GENRES`);
        return { titleId: title.id, genreId };
      }),
    });

    for (const c of t.chapters) {
      const chapterIsPublished = c.status === "PUBLISHED";
      const chapterFields = {
        name: `Chapter ${c.number}`,
        status: c.status,
        error: null,
        publishedAt: chapterIsPublished
          ? new Date(t.publishedAt.getTime() + c.number * MS_PER_HOUR)
          : null,
      };
      const chapter = await db.chapter.upsert({
        where: { titleId_number: { titleId: title.id, number: c.number } },
        update: chapterFields,
        create: { titleId: title.id, number: c.number, ...chapterFields },
      });
      summary.chapters++;

      // Only finished chapters have page images.
      await db.page.deleteMany({ where: { chapterId: chapter.id } });
      if (chapterIsPublished) {
        const count = c.pageCount ?? seedPageCount(titleIndex, c.number);
        await db.page.createMany({
          data: Array.from({ length: count }, (_, i) => ({
            chapterId: chapter.id,
            position: i + 1,
            // Keys only; the files are not in storage until Phase 4 uploads.
            imageKey: `seed/${t.slug}/${c.number}/${i + 1}.webp`,
            width: SEED_PAGE_WIDTH,
            height: seedPageHeight(c.number, i + 1),
          })),
        });
        summary.pages += count;
      }
    }

    for (let number = 1; number <= t.episodes; number++) {
      const episodeFields = {
        name: `Part ${number}`,
        status: "PUBLISHED" as const,
        error: null,
        // Not a real video: only the local provider can "play" it.
        bunnyVideoId: `seed-${t.slug}-${number}`,
        durationSec: 60,
        publishedAt: new Date(t.publishedAt.getTime() + number * MS_PER_HOUR),
      };
      await db.episode.upsert({
        where: { titleId_number: { titleId: title.id, number } },
        update: episodeFields,
        create: { titleId: title.id, number, ...episodeFields },
      });
      summary.episodes++;
    }
  }

  return summary;
}
