"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AGE_RATINGS } from "@/lib/admin-schemas";
import type { ActionResult } from "@/lib/action-result";
import { messages } from "@/messages/en";
import { ActionError, fieldErrorText } from "./action-message";
import {
  CHECK_CLASS,
  ERROR_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
  PILL_CLASS,
  TEXTAREA_CLASS,
} from "@/components/form-styles";
import { useKeptForm } from "./use-kept-form";

type Action = (
  first: unknown,
  second?: unknown,
) => Promise<ActionResult<unknown>>;

export type TitleFormValues = {
  id?: string;
  type: "COMIC" | "VIDEO";
  name: string;
  slug: string;
  description: string;
  genreSlugs: string[];
  categorySlug: string;
  ageRating: string;
  rightsNote: string;
};

export const EMPTY_TITLE: TitleFormValues = {
  type: "COMIC",
  name: "",
  slug: "",
  description: "",
  genreSlugs: [],
  categorySlug: "",
  ageRating: "",
  rightsNote: "",
};

/** Create or edit a title. `action` is a server action chosen by the page. */
export function TitleForm({
  action,
  values = EMPTY_TITLE,
  genres,
  categories,
}: {
  action: Action;
  values?: TitleFormValues;
  genres: { slug: string; name: string }[];
  categories: { slug: string; name: string }[];
}) {
  const { state, pending, formProps } = useKeptForm(action);
  const [type, setType] = useState(values.type);
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  const fieldError = (name: string) => {
    const text = fieldErrorText(fieldErrors?.[name]);
    return text ? (
      <span role="alert" className={ERROR_CLASS}>
        {text}
      </span>
    ) : null;
  };

  return (
    <form {...formProps} className="flex flex-col gap-5">
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}

      {values.id ? (
        // A comic never turns into a video, or the other way round.
        <input type="hidden" name="type" value={values.type} />
      ) : (
        <fieldset className="flex gap-2 text-sm">
          <legend className="mb-1.5">{messages.admin.fields.type}</legend>
          {(["COMIC", "VIDEO"] as const).map((option) => (
            <label key={option} className={PILL_CLASS}>
              <input
                type="radio"
                name="type"
                value={option}
                defaultChecked={values.type === option}
                className={CHECK_CLASS}
                onChange={() => setType(option)}
              />
              {option === "COMIC"
                ? messages.admin.fields.typeComic
                : messages.admin.fields.typeVideo}
            </label>
          ))}
        </fieldset>
      )}

      <label className={LABEL_CLASS}>
        {messages.admin.fields.name}
        <input
          name="name"
          required
          maxLength={200}
          defaultValue={values.name}
          aria-invalid={Boolean(fieldErrors?.name)}
          className={INPUT_CLASS}
        />
        {fieldError("name")}
      </label>

      <label className={LABEL_CLASS}>
        {messages.admin.fields.slug}
        <input
          name="slug"
          maxLength={120}
          defaultValue={values.slug}
          aria-invalid={Boolean(fieldErrors?.slug)}
          className={INPUT_CLASS}
        />
        {fieldError("slug")}
      </label>

      <label className={LABEL_CLASS}>
        {messages.admin.fields.description}
        <textarea
          name="description"
          maxLength={2000}
          defaultValue={values.description}
          className={TEXTAREA_CLASS}
        />
      </label>

      {type === "VIDEO" ? (
        <label className={LABEL_CLASS}>
          {messages.admin.fields.category}
          <select
            name="categorySlug"
            defaultValue={values.categorySlug}
            aria-invalid={Boolean(fieldErrors?.categorySlug)}
            className={INPUT_CLASS}
          >
            <option value="">{messages.admin.fields.categoryNone}</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
          {fieldError("categorySlug")}
        </label>
      ) : null}

      <fieldset className="text-sm">
        <legend className="mb-1.5">{messages.admin.fields.genres}</legend>
        {genres.length === 0 ? (
          <p className="text-muted-foreground">
            {messages.admin.fields.noGenres}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {genres.map((genre) => (
              <label key={genre.slug} className={PILL_CLASS}>
                <input
                  type="checkbox"
                  name="genreSlugs"
                  value={genre.slug}
                  defaultChecked={values.genreSlugs.includes(genre.slug)}
                  className={CHECK_CLASS}
                />
                {genre.name}
              </label>
            ))}
          </div>
        )}
        {fieldError("genreSlugs")}
      </fieldset>

      <label className={LABEL_CLASS}>
        {messages.admin.fields.ageRating}
        <select
          name="ageRating"
          defaultValue={values.ageRating}
          className={INPUT_CLASS}
        >
          <option value="">{messages.admin.fields.ageRatingNone}</option>
          {AGE_RATINGS.map((rating) => (
            <option key={rating} value={rating}>
              {messages.titleDetail.ageRating[rating]}
            </option>
          ))}
        </select>
      </label>

      <label className={LABEL_CLASS}>
        {messages.admin.fields.rightsNote}
        <input
          name="rightsNote"
          maxLength={300}
          defaultValue={values.rightsNote}
          className={INPUT_CLASS}
        />
      </label>

      <ActionError state={state} />
      {state?.ok ? (
        <p role="status" className="text-sm text-muted-foreground">
          {messages.admin.saved}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? messages.admin.saving : messages.admin.save}
      </Button>
    </form>
  );
}
