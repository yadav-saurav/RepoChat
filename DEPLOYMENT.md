# Free Render Deployment

The `render.yaml` Blueprint creates two Render Free web services:

- `repochat-web`: Next.js frontend
- `repochat-api`: Spring Boot API

The database and embedding service use external free tiers so the Blueprint
doesn't create paid Render resources:

- [Neon Free](https://neon.com/pricing) PostgreSQL with pgvector
- [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/)
  for embeddings
- OpenRouter's `particle-ai/particle-1:free` model for chat

## Free-tier limitations

- Render Free web services spin down after 15 minutes without traffic; the next
  request can take about a minute to start. They share 750 free instance-hours
  per workspace per month and have no persistent local disk.
- Neon Free has usage and storage quotas and scales to zero when idle.
- Workers AI provides a daily free inference allocation. When it is exhausted,
  embedding requests can fail until the allocation resets.
- OpenRouter's free chat model can be rate-limited or unavailable.
- Render Free Postgres is intentionally not used because Render states that
  Free Postgres databases expire 30 days after creation.

These are suitable for a hobby deployment, not a production availability
guarantee. Keep an eye on each provider's current quotas.

## Create the external services

### Neon PostgreSQL

1. Create a Neon project on the Free plan in a region close to Render's
   Singapore region.
2. In Neon's SQL Editor, run:

   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   ```

3. Copy the pooled connection host, database name, username, and password.
   For Render's `DB_URL`, use this JDBC form (without username or password):

   ```text
   jdbc:postgresql://<pooled-host>/<database-name>?sslmode=require
   ```

   Set the username and password separately as `DB_USERNAME` and `DB_PASSWORD`.

### Cloudflare Workers AI embeddings

1. Create or sign in to a Cloudflare account and open **Workers AI**.
2. Choose **Use REST API** and create a Workers AI API token. If creating a
   custom token, Cloudflare documents `Workers AI - Read` and
   `Workers AI - Edit` permissions.
3. In Render, set `CLOUDFLARE_ACCOUNT_ID` to your Account ID and
   `CLOUDFLARE_API_TOKEN` to the new API token.

4. The backend calls Cloudflare's native Workers AI endpoint for
   `@cf/baai/bge-base-en-v1.5`. It returns 768 dimensions, matching the
   vector-store configuration. The app's code chunks are smaller than the
   model's 512-token input limit.

For an existing Render deployment, set `EMBEDDING_PROVIDER=cloudflare`, add
the two Cloudflare variables above, remove the old
`CLOUDFLARE_EMBEDDING_BASE_URL` variable if present, and redeploy the API.

Repository chunks are sent to Cloudflare for embedding. This model is listed
with zero data retention, but the code still leaves your application and is
processed by an external provider.

The backend records the Git tree SHA after a successful index. Re-indexing an
unchanged repository skips embedding requests; repositories first indexed
before this check was added will be fully indexed once to record their SHA.

## Deploy to Render

1. Push the project to GitHub and connect the repository to Render.
2. In Render, choose **New → Blueprint**, select the repository, and apply the
   Blueprint from `render.yaml`. Confirm both Render services show the **Free**
   plan.
3. Supply the prompted environment values:
   - `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` from Neon.
   - `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.
   - `OPENROUTER_BASE_URL` must be `https://openrouter.ai/api/v1`.
   - `OPENROUTER_API_KEY` from
     [OpenRouter API keys](https://openrouter.ai/settings/keys).
   - `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` from your GitHub OAuth App.
   - A random 16-character hexadecimal `TOKEN_ENCRYPTOR_SALT`.
     Render generates `TOKEN_ENCRYPTOR_PASSWORD` automatically. Preserve both
     values; changing either makes stored GitHub tokens unreadable.
   For an existing Render service, update `OPENROUTER_BASE_URL` in the
   service's environment settings and redeploy the API.
4. Set the GitHub OAuth App's homepage URL to
   `https://repochat-web-d2uw.onrender.com` and callback URL to:

   ```text
   https://repochat-web-d2uw.onrender.com/login/oauth2/code/github
   ```

   If Render assigns a different service URL, update `FRONTEND_URL`,
   `CORS_ALLOWED_ORIGINS`, `GITHUB_REDIRECT_URI`, the frontend's
   `BACKEND_URL`, and the OAuth App URLs to match.
5. After signing in, connect and index repositories. The database starts empty;
   existing repository metadata and vectors from another database are not
   migrated automatically.

Chat questions and retrieved code context go to OpenRouter. Code chunks also
go to Cloudflare for embeddings. Do not deploy repositories whose contents
must remain exclusively on your own infrastructure.

## Local Docker Compose

Local development continues to use Ollama and PostgreSQL by default:

```sh
docker compose up -d --build
```

Configure local values in `.env` using `.env.example` as a template. The
Cloudflare embedding settings are optional locally.
