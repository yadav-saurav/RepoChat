"use client";

import Link from "next/link";
import {
  useIsFetching,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ExternalLink, RefreshCw } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/providers/require-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, type Repository } from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

function RepositoryList() {
  const queryClient = useQueryClient();
  const repositoriesQuery = useQuery({
    queryKey: queryKeys.repos.list(),
    queryFn: () => api.listRepos(true),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.some(
        (repository) => repository.indexStatus === "INDEXING",
      )
        ? 3000
        : false,
  });

  const indexMutation = useMutation({
    mutationFn: (repositoryId: string) => api.startIndex(repositoryId),
    onSuccess: (updatedRepository) => {
      queryClient.setQueryData<Repository[]>(
        queryKeys.repos.list(),
        (repositories) =>
          repositories?.map((repository) =>
            repository.id === updatedRepository.id
              ? updatedRepository
              : repository,
          ),
      );
    },
  });

  const repositories = repositoriesQuery.data ?? [];

  return (
    <div className="space-y-4 p-4 md:p-6">
      {repositoriesQuery.isError && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
          Could not load repositories: {repositoriesQuery.error.message}
        </p>
      )}

      {indexMutation.isError && (
        <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
          Could not start indexing: {indexMutation.error.message}
        </p>
      )}

      {repositoriesQuery.isPending ? (
        <p className="text-sm text-muted-foreground" role="status">
          Loading your GitHub repositories…
        </p>
      ) : repositories.length === 0 && !repositoriesQuery.isError ? (
        <Card>
          <CardContent className="space-y-2 py-6">
            <h2 className="font-medium">No repositories found</h2>
            <p className="text-sm text-muted-foreground">
              GitHub returned no repositories for this account. Confirm that
              you authorized RepoChat to access repositories, then refresh.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {repositories.map((repository) => (
            <Card key={repository.id}>
              <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-medium">
                      {repository.fullName}
                    </h2>
                    <Badge variant="outline">
                      {repository.isPrivate ? "Private" : "Public"}
                    </Badge>
                    <Badge variant="secondary">{repository.indexStatus}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {[repository.language, repository.defaultBranch]
                      .filter(Boolean)
                      .join(" · ") || "No repository details"}
                  </p>
                  {repository.description && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {repository.description}
                    </p>
                  )}
                  {repository.errorMessage && (
                    <p className="text-sm text-destructive" role="alert">
                      {repository.errorMessage}
                    </p>
                  )}
                  {repository.htmlUrl && (
                    <a
                      className="inline-flex items-center gap-1 text-sm underline underline-offset-4"
                      href={repository.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View on GitHub <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {repository.indexStatus === "READY" && (
                    <Button render={<Link href={`/chat/${repository.id}`} />}>
                      Open chat
                    </Button>
                  )}
                  <Button
                    variant={repository.indexStatus === "READY" ? "outline" : "default"}
                    disabled={
                      indexMutation.isPending ||
                      repository.indexStatus === "INDEXING"
                    }
                    onClick={() => indexMutation.mutate(repository.id)}
                  >
                    {repository.indexStatus === "INDEXING"
                      ? "Indexing…"
                      : repository.indexStatus === "READY"
                        ? "Re-index"
                        : "Index repository"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <AppShell
        title="Repositories"
        description="Choose a GitHub repository to index and chat with."
        actions={
          <RefreshButton />
        }
      >
        <RepositoryList />
      </AppShell>
    </RequireAuth>
  );
}

function RefreshButton() {
  const queryClient = useQueryClient();
  const isFetching = useIsFetching({
    queryKey: queryKeys.repos.list(),
  }) > 0;

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={isFetching}
      onClick={() =>
        queryClient.invalidateQueries({ queryKey: queryKeys.repos.list() })
      }
    >
      <RefreshCw className="size-4" />
      Refresh
    </Button>
  );
}
