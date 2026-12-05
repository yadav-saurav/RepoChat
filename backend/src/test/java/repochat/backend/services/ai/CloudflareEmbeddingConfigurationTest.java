package repochat.backend.services.ai;

import static org.junit.jupiter.api.Assertions.assertInstanceOf;

import org.junit.jupiter.api.Test;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
        "EMBEDDING_PROVIDER=cloudflare",
        "CLOUDFLARE_ACCOUNT_ID=test-account",
        "CLOUDFLARE_API_TOKEN=test-token"
})
@ActiveProfiles("test")
class CloudflareEmbeddingConfigurationTest {

    @Autowired
    private EmbeddingModel embeddingModel;

    @Test
    void selectsCloudflareModelWhenConfigured() {
        assertInstanceOf(CloudflareEmbeddingModel.class, embeddingModel);
    }
}
