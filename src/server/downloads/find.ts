import "server-only";
import type { PrismaClient } from "@/generated/prisma/client";
import type { SessionUser } from "@/server/auth/session";
import { readyPhotos, visibleTitle } from "@/server/catalog/visibility";
import { imageBucket } from "@/server/storage/image-bucket";
import type { Bucket } from "@/server/storage/types";

type Downloader = Pick<SessionUser, "role">;

/** The ADMIN also downloads drafts and owner-only titles. */
const visibleTo = ({ role }: Downloader) =>
  role === "ADMIN" ? {} : visibleTitle;

export type AlbumFiles = {
  slug: string;
  bucket: Bucket;
  /** At least one, in album order. */
  keys: string[];
};

/** The processed photos of an album, or null when there is nothing to send. */
export async function findAlbum(
  slug: string,
  user: Downloader,
  db: PrismaClient,
): Promise<AlbumFiles | null> {
  const album = await db.title.findFirst({
    where: { ...visibleTo(user), type: "ALBUM", slug },
    select: {
      ownerOnly: true,
      photos: { ...readyPhotos, select: { imageKey: true } },
    },
  });
  if (!album) return null;
  const keys = album.photos.flatMap(({ imageKey }) => imageKey ?? []);
  return keys.length > 0 ? { slug, bucket: imageBucket(album), keys } : null;
}

/** One processed photo and its place in the album, from 1. */
export async function findPhoto(
  id: string,
  user: Downloader,
  db: PrismaClient,
): Promise<{
  slug: string;
  bucket: Bucket;
  key: string;
  number: number;
} | null> {
  const photo = await db.photo.findFirst({
    where: {
      id,
      status: "READY",
      title: { ...visibleTo(user), type: "ALBUM" },
    },
    select: {
      imageKey: true,
      title: {
        select: {
          slug: true,
          ownerOnly: true,
          photos: { ...readyPhotos, select: { id: true } },
        },
      },
    },
  });
  if (!photo?.imageKey) return null;
  const { title, imageKey } = photo;
  return {
    slug: title.slug,
    bucket: imageBucket(title),
    key: imageKey,
    number: title.photos.findIndex((other) => other.id === id) + 1,
  };
}

/** The provider's id of a video whose file is ready. */
export async function findVideo(
  slug: string,
  user: Downloader,
  db: PrismaClient,
): Promise<{ slug: string; videoId: string } | null> {
  const title = await db.title.findFirst({
    where: { ...visibleTo(user), type: "VIDEO", slug },
    select: { video: { select: { status: true, bunnyVideoId: true } } },
  });
  const video = title?.video;
  return video?.status === "READY" && video.bunnyVideoId
    ? { slug, videoId: video.bunnyVideoId }
    : null;
}
