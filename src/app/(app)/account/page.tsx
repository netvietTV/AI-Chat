import { requireUser } from "@/lib/auth";
import { AccountClient } from "./account-client";

export const metadata = { title: "Tài khoản" };

export default async function AccountPage() {
  const user = await requireUser();
  return <AccountClient email={user.email} role={user.role} />;
}
