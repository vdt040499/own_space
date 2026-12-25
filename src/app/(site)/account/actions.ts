"use server";

import { cookies } from "next/headers";
import { messages } from "@/messages/en";
import {
  changePassword,
  type ChangePasswordResult,
} from "@/server/auth/change-password";
import { SESSION_COOKIE } from "@/server/auth/config";
import { requireUser } from "@/server/auth/require";

export type ChangePasswordState = { saved: boolean; error: string | null };

type ChangePasswordError = Extract<
  ChangePasswordResult,
  { ok: false }
>["error"];

const ERROR_TEXT: Record<ChangePasswordError, string> = {
  invalid: messages.account.tooShort,
  shared: messages.account.shared,
  wrong_password: messages.account.wrongPassword,
  rate_limited: messages.auth.rateLimited,
};

/** Server action behind the change-password form. */
export async function changePasswordAction(
  _previous: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const user = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value ?? "";
  const result = await changePassword(user.id, token, {
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
  });
  return result.ok
    ? { saved: true, error: null }
    : { saved: false, error: ERROR_TEXT[result.error] };
}
