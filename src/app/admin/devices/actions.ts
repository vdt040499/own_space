"use server";

import { revalidatePath } from "next/cache";
import { deviceInput, idInput } from "@/lib/admin-schemas";
import { routes } from "@/lib/routes";
import { adminAction } from "@/server/admin/action";
import { createDevice, deleteDevice } from "@/server/admin/devices";
import { db } from "@/server/db/client";

export const createDeviceAction = adminAction(deviceInput, async (input) => {
  const result = await createDevice(input, db);
  if (result.ok) revalidatePath(routes.admin.devices);
  return result;
});

export const deleteDeviceAction = adminAction(idInput, async (input) => {
  const result = await deleteDevice(input, db);
  if (result.ok) revalidatePath(routes.admin.devices);
  return result;
});
