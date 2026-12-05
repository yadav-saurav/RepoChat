"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/providers/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

function OverviewContent() {
  const repositoriesQuery = useQuery({
    queryKey: queryKeys.repos.list(),
    queryFn: () => api.listRepos(true),
    retry: false,
  });
  const repositories = repositoriesQuery.data ?? [];
  const indexedCount = repositories.filter(
    (repository) => repository.indexStatus === "READY",
  ).length;
  const indexingCount = repositories.filter(
    (repository) => repository.indexStatus === "INDEXING",
  ).length;

  return (
    <div className="space-y-6 p-4 md:p-6">
      {repositoriesQuery.isError && (
        <p
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          Could not load repository overview: {repositoriesQuery.error.message}
        </p>
      )}

      {repositoriesQuery.isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading your workspace…
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Total repositories</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                {repositories.length}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Indexed</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                {indexedCount}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Indexing</CardTitle>
              </CardHeader>
              <CardContent className="text-2xl font-semibold">
                {indexingCount}
              </CardContent>
            </Card>
          </div>

          <section className="space-y-3">
            <div>
              <h2 className="font-heading text-lg font-medium">
                Recently updated repositories
              </h2>
              <p className="text-sm text-muted-foreground">
                Select a repository from the list to start indexing it.
              </p>
            </div>
            {repositories.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No repositories are available yet.
              </p>
            ) : (
              <ul className="divide-y rounded-md border">
                {repositories.slice(0, 5).map((repository) => (
                  <li
                    className="flex items-center justify-between gap-4 p-3"
                    key={repository.id}
                  >
                    <a
                      className="truncate font-medium underline-offset-4 hover:underline"
                      href={repository.htmlUrl ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {repository.fullName}
                    </a>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {repository.indexStatus}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Button render={<Link href="/dashboard" />}>
            View repositories
          </Button>
        </>
      )}
    </div>
  );
}

export default function OverviewPage() {
  return (
    <RequireAuth>
      <AppShell
        title="Overview"
        description="A summary of your connected GitHub repositories."
      >
        <OverviewContent />
      </AppShell>
    </RequireAuth>
  );
}
