import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { splitQuestion } from "../confirm-dialog";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__tests__" || f === "node_modules" ? [] : files(p);
    return /\.(tsx?)$/.test(f) ? [p] : [];
  });
}

describe("confirmation dialog", () => {
  it("splits an older one-string confirmation into a title and a message", () => {
    expect(splitQuestion("Delete this note?")).toEqual({ title: "Delete this note?" });
    expect(splitQuestion("Disconnect this login? Syncing stops. Data is kept.")).toEqual({ title: "Disconnect this login?", message: "Syncing stops. Data is kept." });
    expect(splitQuestion("Archive")).toEqual({ title: "Archive" });
  });

  it("is the only way the app asks for confirmation: no browser confirm() left", () => {
    const src = join(__dirname, "../../..");
    const offenders = files(src).filter((f) => {
      const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      // window.confirm anywhere, or a bare confirm(…) in a file that doesn't take `confirm` from useConfirm().
      return /window\.confirm\s*\(/.test(code) || (!/useConfirm\(\)/.test(code) && /(^|[^\w.])confirm\s*\(/.test(code));
    });
    expect(offenders).toEqual([]);
  });
});
