import { describe, expect, it } from "vitest";
import { activeSettingsItem, SETTINGS_HREFS, SETTINGS_NAV } from "../settings-nav";
import { ACTION_LABEL, CONNECTION_ROW_COPY, connectionRowAction, connectionRowStatus } from "../connection-row";
import { deriveOnboarding, milestoneOf, ONBOARDING_MILESTONES, ONBOARDING_STEPS, onboardingMilestones, type OnboardingFacts } from "../onboarding";
import { splitChecklist } from "../setup-checklist";
import { SHARE_OPTIONS, shareOptionFrom } from "../share-options";

describe("settings navigation", () => {
  it("groups every existing settings page under Workspace, Marketing data and Client reporting", () => {
    expect(SETTINGS_NAV.map((g) => g.label)).toEqual(["Workspace", "Marketing data", "Client reporting"]);
    // Every route the old tab bar linked to, plus My account, is still listed (labels only).
    for (const href of ["/settings", "/settings/pacing", "/settings/team", "/settings/reports", "/settings/dashboards", "/settings/alerts", "/settings/email", "/integrations", "/account"]) {
      expect(SETTINGS_HREFS).toContain(href);
    }
    expect(new Set(SETTINGS_HREFS).size).toBe(SETTINGS_HREFS.length);
  });

  it("uses the brief's labels", () => {
    expect(SETTINGS_NAV.flatMap((g) => g.items.map((i) => i.label))).toEqual([
      "Agency branding", "Team and permissions", "API keys", "My account",
      "Connections", "Budget rules", "Alerts",
      "Report schedules", "Dashboard templates", "Email history",
    ]);
  });

  it("highlights nested pages under their section, never under Agency branding", () => {
    expect(activeSettingsItem("/settings")?.label).toBe("Agency branding");
    expect(activeSettingsItem("/settings/dashboards/abc")?.label).toBe("Dashboard templates");
    expect(activeSettingsItem("/integrations/google-ads")?.label).toBe("Connections");
    expect(activeSettingsItem("/integrations/data-sources/x")?.label).toBe("Connections");
    expect(activeSettingsItem("/settings/unknown")).toBeNull();
  });
});

describe("connection rows", () => {
  const status = connectionRowStatus;
  it("never shows an unavailable or pending integration as working", () => {
    expect(status({ available: false, logins: [] })).toBe("coming_soon");
    expect(status({ available: true, logins: [] })).toBe("not_connected");
    expect(status({ available: true, logins: [{ status: "PENDING_APPROVAL" }] })).toBe("awaiting_approval");
    expect(status({ available: true, logins: [{ status: "DISCONNECTED" }] })).toBe("not_connected");
    expect(CONNECTION_ROW_COPY.coming_soon.tone).not.toBe("ok");
    expect(CONNECTION_ROW_COPY.awaiting_approval.tone).not.toBe("ok");
  });

  it("puts problems ahead of healthy logins", () => {
    expect(status({ available: true, logins: [{ status: "ACTIVE" }, { status: "NEEDS_REAUTH" }] })).toBe("reconnect");
    expect(status({ available: true, logins: [{ status: "ACTIVE", expiringSoon: true }] })).toBe("reconnect");
    expect(status({ available: true, logins: [{ status: "ACTIVE" }], failing: 1, syncing: true })).toBe("sync_failing");
    expect(status({ available: true, logins: [{ status: "ACTIVE" }], syncing: true })).toBe("syncing");
    expect(status({ available: true, logins: [{ status: "ACTIVE" }] })).toBe("connected");
  });

  it("keeps an existing login visible even when the server can no longer start new connections", () => {
    expect(status({ available: false, logins: [{ status: "ACTIVE" }] })).toBe("connected");
  });

  it("gives one action, and only admins connect or reconnect", () => {
    expect(connectionRowAction("not_connected", { admin: true, available: true })).toBe("connect");
    expect(connectionRowAction("not_connected", { admin: false, available: true })).toBeNull();
    expect(connectionRowAction("coming_soon", { admin: false, available: false })).toBeNull();
    expect(connectionRowAction("coming_soon", { admin: true, available: false })).toBe("details");
    expect(connectionRowAction("reconnect", { admin: true, available: true })).toBe("reconnect");
    expect(connectionRowAction("reconnect", { admin: true, available: false })).toBe("manage");
    expect(connectionRowAction("reconnect", { admin: false, available: true })).toBe("manage");
    expect(connectionRowAction("connected", { admin: false, available: true })).toBe("manage");
    for (const l of Object.values(ACTION_LABEL)) expect(l.split(" ").length).toBeLessThanOrEqual(3);
  });

  it("labels every status in words with a tone", () => {
    expect(Object.values(CONNECTION_ROW_COPY).map((c) => c.label)).toEqual(["Connected", "Not connected", "Reconnect required", "Syncing", "Coming soon", "Awaiting approval", "Sync failing"]);
  });
});

describe("onboarding milestones", () => {
  const empty: OnboardingFacts = { activeLogins: 0, loginsNeedingAttention: 0, client: null };
  const withClient = (over: Partial<NonNullable<OnboardingFacts["client"]>>): OnboardingFacts => ({ activeLogins: 1, loginsNeedingAttention: 0, client: { id: "c", hasBudget: false, budgetSkipped: false, syncState: "connecting", ...over } });

  it("contains every existing step once, in the same order", () => {
    expect(ONBOARDING_MILESTONES.flatMap((m) => [...m.steps])).toEqual(ONBOARDING_STEPS.map((s) => s.key));
    expect(ONBOARDING_MILESTONES.map((m) => m.title)).toEqual(["Connect", "Configure", "Discover"]);
  });

  it("follows the resumable progress", () => {
    const st = (f: OnboardingFacts) => onboardingMilestones(deriveOnboarding(f)).map((m) => m.status);
    expect(st(empty)).toEqual(["current", "todo", "todo"]);
    expect(st({ ...empty, activeLogins: 1 })).toEqual(["done", "current", "todo"]);
    expect(st(withClient({}))).toEqual(["done", "current", "todo"]);
    // A skipped budget doesn't block Configure.
    expect(st(withClient({ budgetSkipped: true }))).toEqual(["done", "done", "current"]);
    expect(st(withClient({ hasBudget: true, syncState: "connected_with_data" }))).toEqual(["done", "done", "current"]);
  });

  it("numbers steps within their milestone", () => {
    expect(milestoneOf("connect")).toEqual({ title: "Connect", index: 1, count: 1 });
    expect(milestoneOf("budget")).toEqual({ title: "Configure", index: 2, count: 2 });
    expect(milestoneOf("report")).toEqual({ title: "Discover", index: 3, count: 3 });
  });
});

describe("setup checklist order", () => {
  const step = (key: string, done = false) => ({ key, done });
  it("keeps every step and puts the first-insight steps first", () => {
    const steps = ["client", "platform", "accounts", "budgets", "share", "branding", "team"].map((k) => step(k));
    const s = splitChecklist(steps);
    expect([...s.core, ...s.later]).toHaveLength(7);
    expect(s.core.map((x) => x.key)).toEqual(["client", "platform", "accounts", "budgets"]);
    expect(s.later.map((x) => x.key)).toEqual(["share", "branding", "team"]);
    expect(s.coreDone).toBe(false);
    expect(s.next?.key).toBe("client");
  });

  it("offers secondary steps once the core is done, even if one was done early", () => {
    const steps = [step("client", true), step("platform", true), step("accounts", true), step("budgets", true), step("share"), step("branding", true), step("team")];
    const s = splitChecklist(steps);
    expect(s.coreDone).toBe(true);
    expect(s.next?.key).toBe("share");
    expect(splitChecklist([step("client"), step("branding", true)]).next?.key).toBe("client");
  });
});

describe("share options", () => {
  it("has the four choices", () => {
    expect(SHARE_OPTIONS).toEqual(["link", "email", "schedule", "portal", "download"]);
    expect(shareOptionFrom("#download")).toBe("download");
  });
  it("keeps old anchors working", () => {
    expect(shareOptionFrom("#links")).toBe("link");
    expect(shareOptionFrom("#schedule")).toBe("schedule");
    expect(shareOptionFrom("#portal")).toBe("portal");
    expect(shareOptionFrom("email")).toBe("email");
    expect(shareOptionFrom("")).toBeNull();
    expect(shareOptionFrom("#nope")).toBeNull();
  });
});
