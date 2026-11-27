# WOPI Host code architecture

This document describes how the implementation is organized and how a document moves through the WOPI host. Deployment requirements and the full environment-variable reference remain in the [project README](../README.md).

## What "presign" means here

`POST /internal/presign` does not create an S3 or MinIO presigned URL. It validates a requested object and returns a short-lived, one-use launch URL hosted by this application. The browser receives an HTML form that posts to Office. Office then calls this host's WOPI endpoints, and this host accesses MinIO with its own credentials using the AWS SDK. MinIO credentials and object URLs are not sent to the browser or Office.

## Request flow

```mermaid
sequenceDiagram
    participant App as Main application
    participant Host as WOPI host
    participant DB as MongoDB
    participant S3 as MinIO
    participant Browser
    participant Office as Office Online

    App->>Host: POST /internal/presign (bucket, key, userId, mode)
    Host->>S3: Check bucket/versioning and HEAD object
    Host->>DB: Find or create stable file identity; store launch-token hash
    Host-->>App: One-use /launch/:token URL
    App-->>Browser: Navigate to launch URL
    Browser->>Host: GET /launch/:token
    Host->>DB: Validate launch token; create access-token hash
    Host->>S3: HEAD object (filename / extension)
    Host-->>Browser: Auto-submit form containing WOPISrc and access token
    Browser->>Office: POST launch form to discovered Office action URL
    Office->>Host: WOPI requests with access_token and proof headers
    Host->>DB: Validate token and resolve fileId to current location
    Host->>S3: Read or conditionally replace object
```

### 1. Issue a launch URL

`PresignController` applies `InternalAuthGuard` to the internal endpoint. The guard compares `X-Internal-Service-Token` in constant time with the configured secret. The backend is responsible for authenticating the user and deciding whether they may view or edit the requested document.

`PresignService` checks that the bucket is on the configured allow-list, checks bucket versioning, heads the object, enforces the file-size limit, and calls `FileIdentitiesService.getOrCreate`. A random 256-bit hexadecimal `fileId` is persisted for the current bucket/key pair. `TokensService` generates a random bearer launch token but stores only its SHA-256 hash and its user, mode, file ID, and expiry. The returned URL points to `/launch/:token` on `PUBLIC_WOPI_ORIGIN`.

### 2. Redeem the launch URL

`LaunchService` looks up the launch token and current file location, checks the object and size, selects an Office action from the cached discovery document using the filename extension and requested mode, then creates a time-limited access token. It consumes the launch token with an atomic find-and-delete, so only one concurrent redemption succeeds. If consuming it fails after the access token was created, that access token is revoked.

`LaunchController` returns a no-store HTML page. Its form posts `WOPISrc`, `access_token`, and `access_token_ttl` to Office. Office action URLs must use HTTPS and match one of the exact origins configured in `OFFICE_ALLOWED_ORIGINS`. `LaunchService` forwards only `wd...` query parameters, escapes values inserted into HTML, and uses a nonce-based content security policy.

### 3. Authenticate WOPI calls

`WopiAuthService` validates the file ID, loads the access token by hash and expiry, checks that its file ID matches the route, and resolves the file ID to the current bucket/key. `ProofKeyService` validates Microsoft's proof signature and timestamp against the keys from the Office discovery document. The access token is a bearer credential in the query string; ingress, proxy, application, and tracing logs must redact it.

`DiscoveryService` fetches the configured XML during startup and refreshes it periodically. It caches actions plus current and old proof keys. Readiness remains false until usable discovery data has loaded.

### 4. Serve and save content

`WopiController` implements CheckFileInfo, GetFile, PutFile, and the lock operations. CheckFileInfo uses MinIO metadata for filename, size, content type and version; owner ID comes from the object's `ownerid` metadata or a stable opaque fallback. `UserId` comes from the launch request. View tokens cannot write.

GetFile heads the object and reads the exact MinIO version when available (otherwise it uses the ETag as a conditional read). It streams the body to Office and sets `X-WOPI-ItemVersion`.

PutFile accepts a bounded raw binary request body, requires the active WOPI lock (with the WOPI initial-save exception for an existing zero-byte object), and coordinates against concurrent host operations using a MongoDB lease keyed by immutable `fileId`. It hashes the content for retry reconciliation, copies existing user metadata and HTTP headers, preserves object tags, and writes with the current ETag as a conditional precondition. Bucket versioning is required; a successful write must return a non-null version ID. If the storage write may have committed but its response was lost, the host checks its revision metadata and reports the committed version when it can confirm it.

The raw-body byte limit is configured by `MAX_FILE_SIZE_BYTES`. `WOPI_MAX_CONCURRENT_UPLOADS` is currently present in configuration and deployment examples, but the request path does not apply a concurrency limiter; do not rely on that setting to cap simultaneous uploads.

### 5. Locks and distributed coordination

WOPI locks are stored in `wopi_locks` and keyed by `fileId`, so a document move does not change the lock identity. Lock mutation and saves use `wopi_operation_leases` to serialize work across host replicas. The lease is renewed while active and checked around storage writes; a lease-loss signal aborts an in-flight MinIO request where supported. MongoDB TTL indexes clean up expired records eventually, while application queries also check expiry directly.

## MongoDB state

| Collection | Purpose |
| --- | --- |
| `wopi_tokens` | Hashed launch and access tokens, expiry, user, mode, and file ID. |
| `wopi_file_identities` | Durable mapping from immutable WOPI file ID to current bucket/key, plus prior locations for lifecycle operations. |
| `wopi_locks` | Active WOPI lock ID and expiry per file ID. |
| `wopi_operation_leases` | Cross-replica lease used to serialize lock changes, saves, moves, and identity deletion. |

The file-identity mapping is essential state: back it up with document metadata. Do not move or rename an object behind the host without calling the internal file-identity move endpoint. See the README's lifecycle sections for the required copy, mapping-update, and source-removal order.

Production disables automatic Mongoose index creation. Run `npm run db:indexes` before starting a new deployment or after the documented identity migration. Readiness checks MongoDB connectivity, required indexes, Office discovery, and enabled versioning for every configured bucket.

## Internal endpoints and network boundary

All internal controllers use `InternalAuthGuard`:

| Endpoint | Purpose |
| --- | --- |
| `POST /internal/presign` | Create a one-use Office launch URL for an authorized object. |
| `POST /internal/sessions/revoke` | Revoke launch/access tokens for a current or previous object location. |
| `POST /internal/file-identities/move` | Update the persistent location after the backend copies an object. |
| `POST /internal/file-identities/delete` | Revoke tokens and remove the identity when the backend is deleting/replacing a logical document. |

The service token is defense in depth, not a replacement for network isolation. Only `/wopi` and `/launch` should be exposed publicly. Keep `/internal` and `/health` private; the sample OpenShift setup uses separate public routes for WOPI and launch traffic and the cluster service for backend-to-host calls.

## Source map

| Area | Main files |
| --- | --- |
| Internal launch issuance | `src/presign/presign.controller.ts`, `src/presign/presign.service.ts` |
| Browser-to-Office launch | `src/launch/launch.controller.ts`, `src/launch/launch.service.ts` |
| WOPI endpoints and document behavior | `src/wopi/wopi.controller.ts`, `src/wopi/wopi.service.ts`, `src/wopi/wopi-auth.service.ts` |
| Office discovery and proof verification | `src/discovery/discovery.service.ts`, `src/common/crypto/proof-key.service.ts` |
| MinIO access | `src/storage/minio.service.ts`, `src/storage/storage.module.ts` |
| Tokens and persistent file identity | `src/tokens/`, `src/file-identities/` |
| Locks and operation leases | `src/locks/` |
| Health and readiness | `src/health/health.controller.ts` |
| Runtime configuration and HTTP body limits | `src/config/`, `src/infra/http/`, `src/main.ts` |

## Operational notes

- Enable MinIO bucket versioning before serving documents. The runtime identity needs object read/write and version/tag read permissions, and bucket list/versioning-read permissions; it should not need bucket-administration or object-delete permissions.
- The backend owns authorization. Revoke sessions when access is withdrawn; an operation already authorized and in flight may finish.
- Redact launch URL path tokens, `access_token` query parameters, and `X-Internal-Service-Token` from logs and traces.
- Apply rate limits at the network edge and tune them for Office autosave, proof-key validation, and coauthoring traffic.
- The WOPI endpoint intentionally returns 501 for unsupported PutRelativeFile operations and advertises that relative writes are unavailable.
