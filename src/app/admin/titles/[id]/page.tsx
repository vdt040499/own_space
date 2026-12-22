import { notFound } from "next/navigation";
import { CoverUpload } from "@/components/admin/cover-upload";
import { StatusBadge } from "@/components/admin/status-badge";
import { TitleActions } from "@/components/admin/title-actions";
import { TitleForm } from "@/components/admin/title-form";
import { imageUrl } from "@/lib/image-url";
import { messages } from "@/messages/vi";
import { listGenres } from "@/server/admin/genres";
import { getAdminTitle } from "@/server/admin/titles";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import {
  deleteTitleAction,
  processCoverAction,
  requestCoverUploadAction,
  setTitlePublishedAction,
  updateTitleAction,
} from "../actions";

export default async function AdminTitlePage({
  params,
}: PageProps<"/admin/titles/[id]">) {
  const { id } = await params;
  await requireAdmin();
  const [title, genres] = await Promise.all([
    getAdminTitle(id, db),
    listGenres(db),
  ]);
  if (!title) notFound();

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-3xl font-bold">{title.name}</h1>
        <StatusBadge status={title.status} />
      </div>

      <TitleActions
        id={title.id}
        published={title.status === "PUBLISHED"}
        publishAction={setTitlePublishedAction}
        deleteAction={deleteTitleAction}
      />

      <CoverUpload
        titleId={title.id}
        coverUrl={title.coverKey ? imageUrl(title.coverKey) : null}
        requestUpload={requestCoverUploadAction}
        processCover={processCoverAction}
      />

      <section aria-labelledby="edit-heading" className="flex flex-col gap-4">
        <h2 id="edit-heading" className="font-heading text-xl font-bold">
          {messages.admin.editTitle}
        </h2>
        <TitleForm
          action={updateTitleAction}
          genres={genres}
          values={{
            id: title.id,
            type: title.type,
            name: title.name,
            slug: title.slug,
            description: title.description,
            genreSlugs: title.genres.map((g) => g.genre.slug),
            ageRating: title.ageRating ?? "",
            rightsNote: title.rightsNote ?? "",
          }}
        />
      </section>
    </div>
  );
}
