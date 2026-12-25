import { DeviceManager } from "@/components/admin/device-manager";
import { messages } from "@/messages/vi";
import { listDevices } from "@/server/admin/devices";
import { requireAdmin } from "@/server/auth/require";
import { db } from "@/server/db/client";
import { createDeviceAction, deleteDeviceAction } from "./actions";

const DATE = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export default async function AdminDevicesPage() {
  await requireAdmin();
  const devices = await listDevices(db);
  const text = messages.admin.devicesPage;

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="font-heading text-3xl font-bold">{text.title}</h1>
      <p className="text-sm text-muted-foreground">{text.intro}</p>
      <DeviceManager
        rows={devices.map((device) => ({
          id: device.id,
          name: device.name,
          created: DATE.format(device.createdAt),
          lastUsed: device.lastUsedAt ? DATE.format(device.lastUsedAt) : null,
        }))}
        createAction={createDeviceAction}
        deleteAction={deleteDeviceAction}
      />
    </div>
  );
}
