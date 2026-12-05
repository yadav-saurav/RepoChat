package repochat.backend.services.ai;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class CloudflareEmbeddingModelTest {

    @Test
    void embedsNativeResponseWithoutUsageMetadata() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        CloudflareEmbeddingModel model = new CloudflareEmbeddingModel(
                builder,
                "account-id",
                "test-token",
                "@cf/baai/bge-base-en-v1.5",
                3);

        server.expect(requestTo(
                        "https://api.cloudflare.com/client/v4/accounts/account-id/ai/run/@cf/baai/bge-base-en-v1.5"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer test-token"))
                .andExpect(content().json("{\"text\":[\"source text\"]}"))
                .andRespond(withSuccess(
                        """
                        {"success":true,"result":{"shape":[1,3],"data":[[0.1,0.2,0.3]],"pooling":"mean"},"errors":[]}
                        """,
                        MediaType.APPLICATION_JSON));

        float[] embedding = model.call(new EmbeddingRequest(List.of("source text"), null))
                .getResults()
                .get(0)
                .getOutput();

        assertArrayEquals(new float[] { 0.1f, 0.2f, 0.3f }, embedding);
        server.verify();
    }

    @Test
    void rejectsVectorsWithUnexpectedDimensions() {
        RestClient.Builder builder = RestClient.builder();
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        CloudflareEmbeddingModel model = new CloudflareEmbeddingModel(
                builder,
                "account-id",
                "test-token",
                "@cf/baai/bge-base-en-v1.5",
                3);

        server.expect(requestTo(
                        "https://api.cloudflare.com/client/v4/accounts/account-id/ai/run/@cf/baai/bge-base-en-v1.5"))
                .andRespond(withSuccess(
                        """
                        {"success":true,"result":{"shape":[1,2],"data":[[0.1,0.2]],"pooling":"mean"},"errors":[]}
                        """,
                        MediaType.APPLICATION_JSON));

        assertThrows(
                IllegalStateException.class,
                () -> model.call(new EmbeddingRequest(List.of("source text"), null)));
        server.verify();
    }
}
