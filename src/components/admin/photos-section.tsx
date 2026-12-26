import { Eye } from "lucide-react";
import Link from "next/link";
import {
  addPhotosAction,
  deletePhotoAction,
  movePhotoAction,
  reorderPhotosAction,
  requestPhotoUploadsAction,
  retryPhotoAction,
  setCoverPhotoAction,
} from "@/app/admin/albums/actions";
import type { AlbumChoice } from "@/lib/photo-review";
import { parseProcessingError } from "@/lib/processing-error";
import { routes } from "@/lib/routes";
import { buttonVariants } from "@/components/ui/button";
import { messages } from "@/messages/en";
import { Panel } from "./panel";
import { PhotoManager } from "./photo-manager";
import { PhotoUploader } from "./photo-uploader";
import { ProcessingRefresher } from "./processing-refresher";

type StoredPhoto = {
  id: string;
  status: string;
  error: string | null;
  sourceKey: string | null;
  imageKey: string | null;
  thumbKey: string | null;
  width: number | null;
  height: number | null;
};

/** An album's photos: upload, order, cover and what went wrong. */
export function PhotosSection({
  titleId,
  slug,
  albumName,
  ownerOnly,
  coverKey,
  photos,
  albums,
}: {
  titleId: string;
  /** For the names of downloaded photos. */
  slug: string;
  albumName: string;
  ownerOnly: boolean;
  /** The cover shown to readers: the chosen photo's, or the first one's. */
  coverKey: string | null;
  photos: StoredPhoto[];
  /** Where a photo can go. */
  albums: AlbumChoice[];
}) {
  const processing = photos.some((photo) => photo.status === "PROCESSING");
  return (
    <Panel
      id="photos"
      heading={messages.admin.photos.heading}
      action={
        photos.some((photo) => photo.status === "READY") ? (
          <Link
            href={routes.admin.albumPreview(titleId)}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            <Eye aria-hidden="true" />
            {messages.admin.photos.preview}
          </Link>
        ) : null
      }
    >
      <PhotoUploader
        titleId={titleId}
        requestUploads={requestPhotoUploadsAction}
        addPhotos={addPhotosAction}
      />
      {processing ? (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            {messages.admin.photos.processingNote}
          </p>
          <ProcessingRefresher />
        </>
      ) : null}
      <PhotoManager
        titleId={titleId}
        slug={slug}
        albumName={albumName}
        ownerOnly={ownerOnly}
        photos={photos.map((photo) => {
          const { id, status, error, sourceKey } = photo;
          const { imageKey, thumbKey, width, height } = photo;
          const ready = status === "READY" && imageKey && thumbKey;
          return {
            id,
            file:
              ready && width && height
                ? { id, imageKey, thumbKey, width, height }
                : null,
            isCover: thumbKey !== null && thumbKey === coverKey,
            error:
              status === "FAILED"
                ? (parseProcessingError(error)?.code ?? "unknown")
                : null,
            canRetry: sourceKey !== null,
          };
        })}
        albums={albums}
        reorderAction={reorderPhotosAction}
        coverAction={setCoverPhotoAction}
        deleteAction={deletePhotoAction}
        moveAction={movePhotoAction}
        retryAction={retryPhotoAction}
      />
    </Panel>
  );
}
