import { describe, expect, it } from "vitest";
import { sourceEmptyKind, type SourceAssetLite } from "../source-state";

const a = (o: Partial<SourceAssetLite>): SourceAssetLite => ({ status: "ACTIVE", lastError: null, lastSuccessfulSyncAt: null, dataCompleteThrough: null, ...o });

describe("sourceEmptyKind", () => {
  it("is not connected with nothing linked", () => {
    expect(sourceEmptyKind([])).toBe("not-connected");
    expect(sourceEmptyKind([a({ status: "DISCONNECTED" })])).toBe("not-connected");
  });
  it("is syncing while the first import runs", () => {
    expect(sourceEmptyKind([a({})])).toBe("syncing");
  });
  it("is a connection error when every linked source failed before any data arrived", () => {
    expect(sourceEmptyKind([a({ lastError: "401" })])).toBe("connection-failed");
    expect(sourceEmptyKind([a({ status: "NEEDS_REAUTH" })])).toBe("connection-failed");
    expect(sourceEmptyKind([a({ lastError: "401" }), a({})])).toBe("syncing");
  });
  it("shows data once any source has some, even if a later sync failed", () => {
    expect(sourceEmptyKind([a({ lastError: "401", dataCompleteThrough: "2026-11-28" })])).toBeNull();
    expect(sourceEmptyKind([a({ status: "DISCONNECTED", lastSuccessfulSyncAt: new Date() })])).toBeNull();
  });
});
