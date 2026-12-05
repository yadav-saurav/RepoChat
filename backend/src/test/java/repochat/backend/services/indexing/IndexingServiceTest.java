package repochat.backend.services.indexing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.ai.vectorstore.VectorStore;

import repochat.backend.entity.IndexStatus;
import repochat.backend.entity.Repository;
import repochat.backend.entity.User;
import repochat.backend.repository.RepositoryRepository;
import repochat.backend.services.UserService;
import repochat.backend.services.github.GitHubRateLimiter;
import repochat.backend.services.github.GithubApiClient;

@ExtendWith(MockitoExtension.class)
class IndexingServiceTest {

    @Mock
    private RepositoryRepository repositoryRepository;

    @Mock
    private UserService userService;

    @Mock
    private GithubApiClient gitHubApiClient;

    @Mock
    private CodeFileFilter fileFilter;

    @Mock
    private CodeChunker codeChunker;

    @Mock
    private GitHubRateLimiter rateLimiter;

    @Mock
    private VectorStore vectorStore;

    @InjectMocks
    private IndexingService indexingService;

    @Test
    void skipsEmbeddingWhenRepositoryTreeHasNotChanged() {
        UUID repoId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Repository repo = Repository.builder()
                .id(repoId)
                .userId(userId)
                .owner("owner")
                .name("repo")
                .fullName("owner/repo")
                .defaultBranch("main")
                .indexedTreeSha("unchanged-tree")
                .indexStatus(IndexStatus.READY)
                .filesTotal(4)
                .filesProcessed(4)
                .chunkCount(9)
                .build();
        User user = User.builder().accessToken("encrypted-token").build();

        when(repositoryRepository.findByIdAndUserId(repoId, userId)).thenReturn(Optional.of(repo));
        when(repositoryRepository.save(repo)).thenReturn(repo);
        when(repositoryRepository.findById(repoId)).thenReturn(Optional.of(repo));
        when(userService.requiredById(userId)).thenReturn(user);
        when(userService.decryptAccessToken(user)).thenReturn("github-token");
        when(gitHubApiClient.getRepoTree("github-token", "owner", "repo", "main"))
                .thenReturn(Map.of("sha", "unchanged-tree", "tree", List.of()));

        indexingService.startIndexing(repoId, userId);
        indexingService.indexAsync(repoId, userId);

        assertEquals(IndexStatus.READY, repo.getIndexStatus());
        assertEquals(4, repo.getFilesTotal());
        assertEquals(4, repo.getFilesProcessed());
        assertEquals(9, repo.getChunkCount());
        verifyNoInteractions(vectorStore);
    }
}
