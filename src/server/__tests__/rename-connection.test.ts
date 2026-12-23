import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { renamePlatformConnection } from "../integrations/rename";

const hasDb = !!process.env.DATABASE_URL;
const prisma = new PrismaClient();
const SLUGS = ["rename-test", "rename-test-other"];

describe.skipIf(!hasDb)("renaming a platform login (database)", () => {
  let agencyId = "";
  let otherAgencyId = "";
  let id = "";
  const label = async () => (await prisma.platformConnection.findUniqueOrThrow({ where: { id } })).label;

  beforeAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: { in: SLUGS } } });
    agencyId = (await prisma.agency.create({ data: { name: "Rename", slug: SLUGS[0] } })).id;
    otherAgencyId = (await prisma.agency.create({ data: { name: "Other", slug: SLUGS[1] } })).id;
    id = (await prisma.platformConnection.create({ data: { agencyId, platform: "GOOGLE_ADS", label: "Google Ads — Elite", status: "ACTIVE" } })).id;
  });
  afterAll(async () => {
    await prisma.agency.deleteMany({ where: { slug: { in: SLUGS } } });
    await prisma.$disconnect();
  });

  it("saves a tidied name and leaves the status alone", async () => {
    expect(await renamePlatformConnection(agencyId, id, "  Google Ads —  Morether ")).toBe("Google Ads — Morether");
    const c = await prisma.platformConnection.findUniqueOrThrow({ where: { id } });
    expect([c.label, c.status]).toEqual(["Google Ads — Morether", "ACTIVE"]);
  });

  it("rejects empty and overlong names", async () => {
    const before = await label();
    await expect(renamePlatformConnection(agencyId, id, "   ")).rejects.toThrow("Enter a name.");
    await expect(renamePlatformConnection(agencyId, id, "x".repeat(81))).rejects.toThrow("under 81");
    expect(await label()).toBe(before);
  });

  it("can't rename another agency's login", async () => {
    const before = await label();
    await expect(renamePlatformConnection(otherAgencyId, id, "Hijacked")).rejects.toThrow("Connection not found.");
    expect(await label()).toBe(before);
  });
});
