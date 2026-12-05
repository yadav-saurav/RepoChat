package repochat.backend.dto;

import java.util.UUID;

import jakarta.validation.constraints.NotBlank;

public record ChatMessageRequest(
        @NotBlank String content,
        UUID clientMessageId) {
}