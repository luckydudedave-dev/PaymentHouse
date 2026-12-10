import { createFileRoute } from "@tanstack/react-router";
import { Clock, Users } from "lucide-react";

import { UsersPanel } from "@/components/admin/UsersPanel";
import { PageTitle, StatCard } from "@/components/app/ui";
import { useAllUsers } from "@/lib/admin-users";
import { useDemoDepositRequests } from "@/lib/demo-deposit-queue";
import { useAuth } from "@/lib/firebase/auth";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/admin/users")({
  head: () => pageMeta("Users | Admin", "All PaymentHouse user accounts."),
  component: AdminUsersPage,
});

function AdminUsersPage() {
  const { isStaff } = useAuth();
  const allUsers = useAllUsers(isStaff);
  const demoRequests = useDemoDepositRequests();

  const pendingRequests = demoRequests.filter((r) => r.status === "pending").length;

  return (
    <>
      <PageTitle
        title="Users"
        description="Every account on the platform, with profile details and wallet balances."
      />

      {!isStaff ? (
        <p className="text-sm text-destructive">Staff access is required to view users.</p>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard
              label="Total users"
              value={
                allUsers.loading ? "..." : allUsers.error ? "Unavailable" : allUsers.users.length
              }
              icon={<Users className="h-5 w-5" />}
            />
            <StatCard
              label="Pending conversion requests"
              value={pendingRequests}
              icon={<Clock className="h-5 w-5" />}
            />
          </div>

          <UsersPanel
            users={allUsers.users}
            loading={allUsers.loading}
            error={allUsers.error}
            conversions={demoRequests}
          />
        </div>
      )}
    </>
  );
}