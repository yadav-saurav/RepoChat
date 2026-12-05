package repochat.backend.services;

import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import repochat.backend.entity.ChatMessage;
import repochat.backend.entity.ChatSession;
import repochat.backend.entity.IndexStatus;
import repochat.backend.entity.MessageRole;
import repochat.backend.entity.Repository;
import repochat.backend.exceptions.BadRequestException;
import repochat.backend.repository.ChatMessageRepository;
import repochat.backend.repository.ChatSessionRepository;
import repochat.backend.services.ai.ChatPromptBuilder;
import repochat.backend.services.ai.ChatStreamHandler;
import repochat.backend.services.ai.CitationMapper;
import repochat.backend.services.ai.CodeContextRetriever;
import repochat.backend.services.ai.RetrievedContext;

@ExtendWith(MockitoExtension.class)
class ChatServiceTest {

    @Mock
    private ChatSessionRepository chatSessionRepository;

    @Mock
    private ChatMessageRepository chatMessageRepository;

    @Mock
    private RepoService repoService;

    @Mock
    private CodeContextRetriever codeContextRetriever;

    @Mock
    private ChatPromptBuilder chatPromptBuilder;

    @Mock
    private ChatStreamHandler chatStreamHandler;

    @Mock
    private CitationMapper citationMapper;

    @InjectMocks
    private ChatService chatService;

    @Test
    void retryReusesTheExistingUserMessage() {
        UUID userId = UUID.randomUUID();
        UUID repositoryId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        UUID clientMessageId = UUID.randomUUID();
        String content = "What does this service do?";
        ChatSession session = ChatSession.builder()
                .id(sessionId)
                .userId(userId)
                .repositoryId(repositoryId)
                .build();
        Repository repository = Repository.builder()
                .id(repositoryId)
                .userId(userId)
                .fullName("owner/repo")
                .indexStatus(IndexStatus.READY)
                .build();
        ChatMessage existingMessage = ChatMessage.builder()
                .id(UUID.randomUUID())
                .sessionId(sessionId)
                .clientMessageId(clientMessageId)
                .role(MessageRole.USER)
                .content(content)
                .createdAt(Instant.now())
                .build();
        RetrievedContext context = new RetrievedContext(List.of(), "Relevant context");
        SseEmitter emitter = new SseEmitter();

        when(chatSessionRepository.findByIdAndUserId(sessionId, userId)).thenReturn(Optional.of(session));
        when(repoService.requireOwned(repositoryId, userId)).thenReturn(repository);
        when(chatMessageRepository.findByClientMessageId(clientMessageId))
                .thenReturn(Optional.of(existingMessage));
        when(codeContextRetriever.retrieve(repositoryId, content)).thenReturn(context);
        when(chatPromptBuilder.systemPrompt("owner/repo")).thenReturn("system prompt");
        when(chatPromptBuilder.userPrompt("Relevant context", content)).thenReturn("user prompt");
        when(citationMapper.fromJson(null)).thenReturn(List.of());
        when(chatStreamHandler.stream(
                eq(sessionId),
                any(),
                eq(context.citations()),
                eq("system prompt"),
                eq("user prompt")))
                .thenReturn(emitter);

        SseEmitter result = chatService.streamReply(userId, sessionId, content, clientMessageId);

        assertSame(emitter, result);
        verify(chatMessageRepository, never()).save(any(ChatMessage.class));
        verify(chatStreamHandler).stream(
                eq(sessionId),
                any(),
                eq(context.citations()),
                anyString(),
                anyString());
    }

    @Test
    void rejectsReusingAClientMessageIdForDifferentContent() {
        UUID userId = UUID.randomUUID();
        UUID repositoryId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        UUID clientMessageId = UUID.randomUUID();
        ChatSession session = ChatSession.builder()
                .id(sessionId)
                .userId(userId)
                .repositoryId(repositoryId)
                .build();
        Repository repository = Repository.builder()
                .id(repositoryId)
                .userId(userId)
                .fullName("owner/repo")
                .indexStatus(IndexStatus.READY)
                .build();
        ChatMessage existingMessage = ChatMessage.builder()
                .id(UUID.randomUUID())
                .sessionId(sessionId)
                .clientMessageId(clientMessageId)
                .role(MessageRole.USER)
                .content("original content")
                .build();

        when(chatSessionRepository.findByIdAndUserId(sessionId, userId)).thenReturn(Optional.of(session));
        when(repoService.requireOwned(repositoryId, userId)).thenReturn(repository);
        when(chatMessageRepository.findByClientMessageId(clientMessageId))
                .thenReturn(Optional.of(existingMessage));

        assertThrows(
                BadRequestException.class,
                () -> chatService.streamReply(userId, sessionId, "different content", clientMessageId));

        verify(chatMessageRepository, never()).save(any(ChatMessage.class));
        verifyNoInteractions(codeContextRetriever, chatStreamHandler);
    }
}
