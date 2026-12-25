import { z } from "./zod";

export const EMAIL_MAX_LENGTH = 254;
export const NAME_MAX_LENGTH = 100;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 1024;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(EMAIL_MAX_LENGTH));

/** Login form. The password is not length-checked here, only bounded. */
export const loginInput = z.object({
  email,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  next: z.string().optional(),
});
export type LoginInput = z.infer<typeof loginInput>;

/** Input of the `pnpm user:upsert` command. */
export const userUpsertInput = z.object({
  role: z.enum(["ADMIN", "READER"]),
  email,
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});
export type UserUpsertInput = z.infer<typeof userUpsertInput>;

/** The change-password form on the Account page. */
export const changePasswordInput = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

/** "Add a friend" on the People page. The server makes the password. */
export const personInput = userUpsertInput.pick({ name: true, email: true });
export type PersonInput = z.infer<typeof personInput>;

/** What the owner sends to a friend. The password is not stored anywhere. */
export type LoginDetails = PersonInput & { password: string };
