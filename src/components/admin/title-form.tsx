"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AGE_RATINGS } from "@/lib/admin-schemas";
import type { ActionResult } from "@/lib/action-result";
import { TITLE_TYPES, type TitleTypeValue } from "@/lib/title-type";
import { messages } from "@/messages/en";
import { ActionError, fieldErrorText } from "./action-message";
import { NameIdeas } from "./name-ideas";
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
  type: TitleTypeValue;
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
  takenSlugs = [],
}: {
  action: Action;
  values?: TitleFormValues;
  genres: { slug: string; name: string }[];
  categories: { slug: string; name: string }[];
  /** Link names in use, so that a new video is not offered one of them. */
  takenSlugs?: string[];
}) {
  const { state, pending, formProps } = useKeptForm(action);
  const [type, setType] = useState(values.type);
  const [name, setName] = useState(values.name);
  const [genreSlugs, setGenreSlugs] = useState(values.genreSlugs);
  const [categorySlug, setCategorySlug] = useState(values.categorySlug);
  const nameInput = useRef<HTMLInputElement>(null);
  const taken = useMemo(() => new Set(takenSlugs), [takenSlugs]);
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
        // A title never changes its type.
        <input type="hidden" name="type" value={values.type} />
      ) : (
        <fieldset className="flex flex-wrap gap-2 text-sm">
          <legend className="mb-1.5">{messages.admin.fields.type}</legend>
          {TITLE_TYPES.map((option) => (
            <label key={option} className={PILL_CLASS}>
              <input
                type="radio"
                name="type"
                value={option}
                defaultChecked={values.type === option}
                className={CHECK_CLASS}
                onChange={() => setType(option)}
              />
              {messages.card.type[option]}
            </label>
          ))}
        </fieldset>
      )}

      <label className={LABEL_CLASS}>
        {messages.admin.fields.name}
        <input
          ref={nameInput}
          name="name"
          required
          maxLength={200}
          defaultValue={values.name}
          onChange={(event) => setName(event.target.value)}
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
            defaultValue={categorySlug}
            onChange={(event) => setCategorySlug(event.target.value)}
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
                  onChange={({ target }) =>
                    setGenreSlugs((chosen) =>
                      target.checked
                        ? [...chosen, genre.slug]
                        : chosen.filter((slug) => slug !== genre.slug),
                    )
                  }
                />
                {genre.name}
              </label>
            ))}
          </div>
        )}
        {fieldError("genreSlugs")}
      </fieldset>

      {type === "VIDEO" && !values.id ? (
        <NameIdeas
          // Other genres start again from their first names.
          key={[categorySlug, ...genreSlugs].join()}
          slugs={[...genreSlugs, categorySlug].filter(Boolean)}
          taken={taken}
          name={name}
          onPick={(idea) => {
            if (nameInput.current) nameInput.current.value = idea;
            setName(idea);
          }}
        />
      ) : null}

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
