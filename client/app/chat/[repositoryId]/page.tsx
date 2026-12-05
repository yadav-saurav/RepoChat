"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Plus, Send } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { RequireAuth } from "@/components/providers/require-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  api,
  streamChatMessage,
  type ChatMessage,
  type Repository,
  type ChatSession,
  type Citation,
} from "@/lib/api";
import { queryKeys } from "@/lib/query-keys";

function appendMessage(
  current: ChatMessage[] | undefined,
  message: ChatMessage,
) {
  if (current?.some((existing) => existing.id === message.id)) {
    return current;
  }
  return [...(current ?? []), message];
}

type FailedMessage = {
  content: string;
  clientMessageId: string;
  sessionId: string | null;
};

function citationUrl(
  repository: Repository,
  citation: Citation,
) {
  if (!repository.htmlUrl) {
    return undefined;
  }

  const filePath = citation.filePath
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const start = citation.startLine ? `#L${citation.startLine}` : "";
  const end =
    citation.startLine && citation.endLine
      ? `-L${citation.endLine}`
      : "";

  return `${repository.htmlUrl.replace(/\/$/, "")}/blob/${encodeURIComponent(repository.defaultBranch)}/${filePath}${start}${end}`;
}

function useRepository(repositoryId: string) {
  return useQuery({
    queryKey: queryKeys.repos.detail(repositoryId),
    queryFn: () => api.getRepo(repositoryId),
    retry: false,
  });
}

function ChatWorkspace({ repositoryId }: { repositoryId: string }) {
  const queryClient = useQueryClient();
  const repositoryQuery = useRepository(repositoryId);
  const sessionsKey = queryKeys.chat.sessions(repositoryId);
  const sessionsQuery = useQuery({
    queryKey: sessionsKey,
    queryFn: () => api.listSessions(repositoryId),
    enabled: Boolean(repositoryQuery.data),
    retry: false,
  });

  const [selectedSessionId, setSelectedSessionId] = useState<
    string | null | undefined
  >(undefined);
  const activeSessionId =
    selectedSessionId === undefined
      ? (sessionsQuery.data?.[0]?.id ?? null)
      : selectedSessionId;
  const messagesKey = queryKeys.chat.messages(activeSessionId ?? "new");
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: () => api.getMessages(activeSessionId!),
    enabled: Boolean(activeSessionId),
    retry: false,
  });

  const [draft, setDraft] = useState("");
  const [streamedReply, setStreamedReply] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [failedMessage, setFailedMessage] = useState<FailedMessage | null>(null);
  const [streamPhase, setStreamPhase] = useState<"context" | "response" | null>(
    null,
  );
  const repository = repositoryQuery.data;
  const messages = messagesQuery.data ?? [];
  const canChat = repository?.indexStatus === "READY";

  const startNewChat = () => {
    setSelectedSessionId(null);
    setSendError(null);
    setStreamedReply("");
    setFailedMessage(null);
    setDraft("");
  };

  const sendMessage = async (
    content: string,
    clientMessageId: string,
    existingSessionId: string | null,
  ) => {
    if (!content || !repository || !canChat || isSending) {
      return;
    }

    setIsSending(true);
    setSendError(null);
    setStreamedReply("");
    setStreamPhase("context");

    let sessionId = existingSessionId;
    try {
      if (!sessionId) {
        const session = await api.createSession(repository.id);
        sessionId = session.id;
        setSelectedSessionId(sessionId);
        queryClient.setQueryData<ChatSession[]>(sessionsKey, (current) => [
          session,
          ...(current ?? []),
        ]);
        queryClient.setQueryData<ChatMessage[]>(
          queryKeys.chat.messages(sessionId),
          [],
        );
      }

      const sessionMessagesKey = queryKeys.chat.messages(sessionId);
      await streamChatMessage(sessionId, content, clientMessageId, (streamEvent) => {
        switch (streamEvent.type) {
          case "user_message":
            setStreamPhase("response");
            queryClient.setQueryData<ChatMessage[]>(
              sessionMessagesKey,
              (current) => appendMessage(current, streamEvent.message),
            );
            break;
          case "token":
            setStreamedReply((current) => current + streamEvent.token);
            break;
          case "assistant_message":
            queryClient.setQueryData<ChatMessage[]>(
              sessionMessagesKey,
              (current) => appendMessage(current, streamEvent.message),
            );
            setStreamedReply("");
            break;
          case "done":
            setStreamedReply("");
            break;
        }
      });

      setDraft((current) => (current.trim() === content ? "" : current));
      setFailedMessage(null);
      await queryClient.invalidateQueries({ queryKey: sessionMessagesKey });
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "Could not send your message.",
      );
      setFailedMessage({ content, clientMessageId, sessionId });
      if (sessionId) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.chat.messages(sessionId),
        });
      }
    } finally {
      setIsSending(false);
      setStreamedReply("");
      setStreamPhase(null);
    }
  };

  const submitMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || !repository || !canChat || isSending) {
      return;
    }

    const retry = failedMessage?.content === content ? failedMessage : null;
    void sendMessage(
      content,
      retry?.clientMessageId ?? crypto.randomUUID(),
      retry ? retry.sessionId : activeSessionId,
    );
  };

  const retryFailedMessage = () => {
    if (failedMessage) {
      void sendMessage(
        failedMessage.content,
        failedMessage.clientMessageId,
        failedMessage.sessionId,
      );
    }
  };

  const title = repository?.fullName ?? "Repository chat";

  return (
    <AppShell
      title={title}
      description="Ask questions about the indexed code."
      actions={
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/dashboard" />}
          >
            <ArrowLeft />
            Repositories
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={startNewChat}
            disabled={!canChat || isSending}
          >
            <Plus />
            New chat
          </Button>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {repositoryQuery.isPending ? (
          <p className="p-6 text-sm text-muted-foreground" role="status">
            Loading repository…
          </p>
        ) : repositoryQuery.isError || !repository ? (
          <p className="m-6 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            Could not load this repository:{" "}
            {repositoryQuery.error?.message ?? "Repository not found."}
          </p>
        ) : !canChat ? (
          <Card className="m-4">
            <CardContent className="space-y-2 py-6">
              <h2 className="font-medium">Index this repository first</h2>
              <p className="text-sm text-muted-foreground">
                Chat becomes available when indexing finishes. Current status:{" "}
                {repository.indexStatus}.
              </p>
              {repository.errorMessage && (
                <p className="text-sm text-destructive" role="alert">
                  {repository.errorMessage}
                </p>
              )}
              <Button render={<Link href="/dashboard" />}>
                Back to repositories
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <section
              aria-label="Chat messages"
              className="flex-1 space-y-4 overflow-y-auto p-4 md:p-6"
            >
              {sessionsQuery.isError && (
                <p className="text-sm text-destructive" role="alert">
                  Could not load chat history: {sessionsQuery.error.message}
                </p>
              )}
              {activeSessionId && messagesQuery.isPending ? (
                <p className="text-sm text-muted-foreground" role="status">
                  Loading conversation…
                </p>
              ) : null}
              {messages.map((message) => (
                <article
                  className={`flex ${message.role === "USER" ? "justify-end" : "justify-start"}`}
                  key={message.id}
                >
                  <div
                    className={`max-w-3xl space-y-2 rounded-lg border p-3 ${
                      message.role === "USER"
                        ? "border-primary/20 bg-primary/5"
                        : "bg-card"
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {message.content}
                    </p>
                    {message.citations.length > 0 && (
                      <ul className="flex flex-wrap gap-2 border-t pt-2">
                        {message.citations.map((citation, index) => {
                          const href = citationUrl(repository, citation);
                          const lines = citation.startLine
                            ? `:${citation.startLine}${citation.endLine && citation.endLine !== citation.startLine ? `-${citation.endLine}` : ""}`
                            : "";
                          const label = `${citation.filePath}${lines}`;

                          return (
                            <li key={`${citation.filePath}-${index}`}>
                              {href ? (
                                <a
                                  className="inline-flex items-center gap-1 text-xs underline underline-offset-4"
                                  href={href}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {label}
                                  <ExternalLink className="size-3" />
                                </a>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  {label}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </article>
              ))}
              {isSending && (
                <article className="flex justify-start">
                  <div
                    className="max-w-3xl whitespace-pre-wrap break-words rounded-lg border bg-card p-3 text-sm"
                    aria-live="polite"
                  >
                    {streamedReply ||
                      (streamPhase === "context"
                        ? "Searching indexed code…"
                        : "Generating response…")}
                  </div>
                </article>
              )}
              {!activeSessionId && messages.length === 0 && !isSending && (
                <p className="text-sm text-muted-foreground">
                  Ask a question to start a new conversation about this
                  repository.
                </p>
              )}
            </section>

            {sendError && (
              <div
                className="mx-4 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive md:mx-6"
                role="alert"
              >
                <p>{sendError}</p>
                {failedMessage && (
                  <Button
                    className="mt-2"
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={retryFailedMessage}
                    disabled={isSending}
                  >
                    Try again
                  </Button>
                )}
              </div>
            )}

            <form
              className="space-y-2 border-t bg-background p-4 md:px-6"
              onSubmit={submitMessage}
            >
              <label className="sr-only" htmlFor="chat-message">
                Message
              </label>
              <textarea
                id="chat-message"
                className="min-h-24 w-full resize-y rounded-md border bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder={`Ask about ${repository.fullName}…`}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={isSending || sessionsQuery.isPending}
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground">
                  Answers use the indexed repository and include source links
                  when available.
                </p>
                <Button
                  type="submit"
                  disabled={
                    isSending ||
                    sessionsQuery.isPending ||
                    !draft.trim()
                  }
                >
                  <Send />
                  {isSending ? "Sending…" : "Send"}
                </Button>
              </div>
            </form>
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function RepositoryChatPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
          Loading chat…
        </div>
      }
    >
      <RepositoryChatRoute />
    </Suspense>
  );
}

function RepositoryChatRoute() {
  const params = useParams<{ repositoryId: string }>();

  return (
    <RequireAuth>
      <ChatWorkspace repositoryId={params.repositoryId} />
    </RequireAuth>
  );
}
