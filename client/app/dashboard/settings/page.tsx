"use client";

import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/providers/require-auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCurrentUser, useLogout } from "@/hooks/use-auth";

function SettingsContent() {
  const { data: user } = useCurrentUser();
  const logout = useLogout();

  return (
    <div className="max-w-2xl space-y-4 p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle>GitHub account</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          <Avatar className="size-12">
            <AvatarImage
              src={user?.avatarUrl ?? undefined}
              alt={user?.displayName ?? "GitHub profile"}
            />
            <AvatarFallback>
              {(user?.displayName ?? user?.githubUsername ?? "GH")
                .slice(0, 2)
                .toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium">{user?.displayName}</p>
            <a
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              href={`https://github.com/${user?.githubUsername}`}
              target="_blank"
              rel="noreferrer"
            >
              @{user?.githubUsername}
            </a>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repository access</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            RepoChat requests access to your GitHub repositories so it can list
            and index the repositories you choose.
          </p>
          <a
            className="text-sm underline underline-offset-4"
            href="https://github.com/settings/applications"
            target="_blank"
            rel="noreferrer"
          >
            Manage authorized GitHub applications
          </a>
        </CardContent>
      </Card>

      <Button
        variant="outline"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
      >
        {logout.isPending ? "Signing out…" : "Sign out"}
      </Button>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <RequireAuth>
      <AppShell
        title="Settings"
        description="Manage your connected account and repository access."
      >
        <SettingsContent />
      </AppShell>
    </RequireAuth>
  );
}
