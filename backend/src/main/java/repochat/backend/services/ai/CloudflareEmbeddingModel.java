package repochat.backend.services.ai;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.ai.document.Document;
import org.springframework.ai.embedding.Embedding;
import org.springframework.ai.embedding.EmbeddingModel;
import org.springframework.ai.embedding.EmbeddingRequest;
import org.springframework.ai.embedding.EmbeddingResponse;
import org.springframework.ai.embedding.EmbeddingResponseMetadata;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.Assert;
import org.springframework.web.client.RestClient;

@Component
@ConditionalOnProperty(prefix = "spring.ai.model", name = "embedding", havingValue = "cloudflare")
public class CloudflareEmbeddingModel implements EmbeddingModel {

    private final RestClient restClient;
    private final URI embeddingUri;
    private final String model;
    private final int dimensions;

    public CloudflareEmbeddingModel(
            RestClient.Builder restClientBuilder,
            @Value("${CLOUDFLARE_ACCOUNT_ID:}") String accountId,
            @Value("${CLOUDFLARE_API_TOKEN:}") String apiToken,
            @Value("${CLOUDFLARE_EMBEDDING_MODEL:@cf/baai/bge-base-en-v1.5}") String model,
            @Value("${spring.ai.vectorstore.pgvector.dimensions:768}") int dimensions) {
        Assert.hasText(accountId, "CLOUDFLARE_ACCOUNT_ID must be configured");
        Assert.hasText(apiToken, "CLOUDFLARE_API_TOKEN must be configured");
        Assert.hasText(model, "CLOUDFLARE_EMBEDDING_MODEL must be configured");
        Assert.isTrue(dimensions > 0, "Embedding dimensions must be positive");

        this.restClient = restClientBuilder.clone()
                .defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + apiToken)
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .build();
        this.embeddingUri = URI.create(
                "https://api.cloudflare.com/client/v4/accounts/"
                        + accountId
                        + "/ai/run/"
                        + model);
        this.model = model;
        this.dimensions = dimensions;
    }

    @Override
    public EmbeddingResponse call(EmbeddingRequest request) {
        Assert.notNull(request, "Embedding request must not be null");
        List<String> inputs = request.getInstructions();
        Assert.notEmpty(inputs, "Embedding request must contain at least one input");

        CloudflareResponse response = restClient.post()
                .uri(embeddingUri)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("text", inputs))
                .retrieve()
                .body(CloudflareResponse.class);

        if (response == null || !response.success()) {
            String details = response == null || response.errors() == null
                    ? "No response details were returned"
                    : response.errors().stream()
                            .map(CloudflareError::message)
                            .filter(message -> message != null && !message.isBlank())
                            .reduce((first, next) -> first + "; " + next)
                            .orElse("Cloudflare returned an unsuccessful response");
            throw new IllegalStateException("Cloudflare embedding request failed: " + details);
        }

        if (response.result() == null || response.result().data() == null) {
            throw new IllegalStateException("Cloudflare embedding response did not contain vectors");
        }

        List<List<Double>> vectors = response.result().data();
        if (vectors.size() != inputs.size()) {
            throw new IllegalStateException(
                    "Cloudflare returned " + vectors.size() + " vectors for " + inputs.size() + " inputs");
        }

        List<Embedding> embeddings = new ArrayList<>(vectors.size());
        for (int index = 0; index < vectors.size(); index++) {
            List<Double> values = vectors.get(index);
            if (values == null || values.size() != dimensions) {
                throw new IllegalStateException(
                        "Cloudflare returned an embedding with an unexpected dimension at index " + index);
            }

            float[] output = new float[values.size()];
            for (int dimension = 0; dimension < values.size(); dimension++) {
                Double value = values.get(dimension);
                if (value == null || !Double.isFinite(value)) {
                    throw new IllegalStateException(
                            "Cloudflare returned an invalid embedding value at index " + index);
                }
                output[dimension] = value.floatValue();
            }
            embeddings.add(new Embedding(output, index));
        }

        EmbeddingResponseMetadata metadata = new EmbeddingResponseMetadata();
        metadata.setModel(model);
        return new EmbeddingResponse(embeddings, metadata);
    }

    @Override
    public float[] embed(Document document) {
        Assert.notNull(document, "Document must not be null");
        EmbeddingResponse response = call(new EmbeddingRequest(List.of(getEmbeddingContent(document)), null));
        return response.getResults().get(0).getOutput();
    }

    @Override
    public int dimensions() {
        return dimensions;
    }

    public record CloudflareResponse(boolean success, CloudflareResult result, List<CloudflareError> errors) {
    }

    public record CloudflareResult(
            List<Integer> shape,
            List<List<Double>> data,
            String pooling) {
    }

    public record CloudflareError(Integer code, String message) {
    }
}
