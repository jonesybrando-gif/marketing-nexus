import { redirect } from "next/navigation";
import { requireAgencyStaff } from "@/server/access";

/** /home was the Agency overview; it is part of Client Overview (/clients) now. Client logins go to their own report. */
export default async function HomeRedirect() {
  await requireAgencyStaff();
  redirect("/clients");
}
