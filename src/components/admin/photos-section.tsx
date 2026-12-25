import { Eye } from "lucide-react";
import Link from "next/link";
import {
  addPhotosAction,
  deletePhotoAction,
  reorderPhotosAction,
  requestPhotoUploadsAction,
  retryPhotoAction,
  setCoverPhotoAction,
} from "@/app/admin/albums/actions";
import { titleImageUrl } from "@/lib/image-url";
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
  thumbKey: string | null;
};

/** An album's photos: upload, order, cover and what went wrong. */
export function PhotosSection({
  titleId,
  ownerOnly,
  coverKey,
  photos,
}: {
  titleId: string;
  ownerOnly: boolean;
  /** The cover shown to readers: the chosen photo's, or the first one's. */
  coverKey: string | null;
  photos: StoredPhoto[];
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
        photos={photos.map(({ id, status, error, sourceKey, thumbKey }) => ({
          id,
          thumbUrl:
            status === "READY" && thumbKey
              ? titleImageUrl({ ownerOnly }, thumbKey)
              : null,
          isCover: thumbKey !== null && thumbKey === coverKey,
          error:
            status === "FAILED"
              ? (parseProcessingError(error)?.code ?? "unknown")
              : null,
          canRetry: sourceKey !== null,
        }))}
        reorderAction={reorderPhotosAction}
        coverAction={setCoverPhotoAction}
        deleteAction={deletePhotoAction}
        retryAction={retryPhotoAction}
      />
    </Panel>
  );
}
