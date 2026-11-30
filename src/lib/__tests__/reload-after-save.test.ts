import { afterEach, describe, expect, it, vi } from "vitest";
import { withReloadOnSuccess } from "../reload-after-save";

describe("withReloadOnSuccess", () => {
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  afterEach(() => reload.mockClear());

  it("reloads after a successful save and passes the result through", async () => {
    const act = withReloadOnSuccess(async (_prev: { ok?: string; error?: string } | undefined, n: number) => ({ ok: `saved ${n}` }));
    expect(await act(undefined, 2)).toEqual({ ok: "saved 2" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("stays on the page when the save returns an error", async () => {
    const act = withReloadOnSuccess<{ error?: string } | undefined, null>(async () => ({ error: "Couldn't save" }));
    expect(await act(undefined, null)).toEqual({ error: "Couldn't save" });
    expect(reload).not.toHaveBeenCalled();
  });
});
