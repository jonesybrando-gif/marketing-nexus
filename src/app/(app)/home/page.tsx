import { redirect } from "next/navigation";

/** /home is the Agency overview (kept at /dashboard so existing links keep working). */
export default function HomeRedirect() {
  redirect("/dashboard");
}
