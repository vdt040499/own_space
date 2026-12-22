"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookieOptions } from "@/server/auth/cookie";
import { attemptLogin } from "@/server/auth/login";
import { messages } from "@/messages/vi";

export type LoginState = { error: string | null };

const UNKNOWN_IP = "unknown";

/** Server action behind the login form. Failures return one generic message. */
export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const forwarded = (await headers()).get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || UNKNOWN_IP;

  const result = await attemptLogin(
    {
      email: formData.get("email"),
      password: formData.get("password"),
      next: formData.get("next") ?? undefined,
    },
    ip,
  );

  if (!result.ok) {
    return {
      error:
        result.error === "rate_limited"
          ? messages.auth.rateLimited
          : messages.auth.invalid,
    };
  }

  (await cookies()).set({
    ...sessionCookieOptions(result.expiresAt),
    value: result.token,
  });
  redirect(result.redirectTo);
}
