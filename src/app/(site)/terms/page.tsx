import { routes } from "@/lib/routes";
import { messages } from "@/messages/en";
import { requireUser } from "@/server/auth/require";
import { env } from "@/server/env";

export default async function TermsPage() {
  await requireUser(routes.terms);
  const text = messages.terms;

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 md:px-8">
      <h1 className="font-heading text-3xl font-bold">{text.title}</h1>
      <div className="mt-6 flex flex-col gap-4 text-base leading-relaxed">
        {text.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        {/* Optional in development; production refuses to start without it. */}
        {env.CONTACT_EMAIL ? (
          <p>
            {text.contact}{" "}
            <a
              href={`mailto:${env.CONTACT_EMAIL}`}
              className="break-all text-primary underline underline-offset-4"
            >
              {env.CONTACT_EMAIL}
            </a>
          </p>
        ) : null}
      </div>
    </div>
  );
}
