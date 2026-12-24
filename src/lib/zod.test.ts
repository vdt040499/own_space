import { expect, it, vi } from "vitest";

it("never probes for eval, which the site's CSP blocks", async () => {
  const probe = vi.fn(function () {});
  vi.stubGlobal("Function", probe);
  try {
    const { uploadFileInfo } = await import("./admin-schemas");
    await import("./catalog-schemas");
    await import("./auth-schemas");
    const file = { name: "a.png", size: 5, type: "image/png" };
    expect(uploadFileInfo.safeParse(file).success).toBe(true);
    expect(probe).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
