"use server";

import { revalidatePath } from "next/cache";
import { idInput } from "@/lib/admin-schemas";
import { personInput } from "@/lib/auth-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import {
  addPerson,
  blockPerson,
  deletePerson,
  resetPassword,
  setCanDownload,
  unblockPerson,
} from "@/server/admin/people";
import { db } from "@/server/db/client";

export const addPersonAction = adminAction(personInput, async (input) => {
  const result = await addPerson(input, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const resetPasswordAction = adminAction(idInput, async (input) => {
  const result = await resetPassword(input, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const blockPersonAction = adminAction(idInput, async (input) => {
  const result = await blockPerson(input, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const unblockPersonAction = adminAction(idInput, async (input) => {
  const result = await unblockPerson(input, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const allowDownloadsAction = adminAction(idInput, async (input) => {
  const result = await setCanDownload(input, true, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const stopDownloadsAction = adminAction(idInput, async (input) => {
  const result = await setCanDownload(input, false, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});

export const deletePersonAction = adminAction(idInput, async (input) => {
  const result = await deletePerson(input, db);
  if (result.ok) revalidatePath(routes.admin.people);
  return result;
});
