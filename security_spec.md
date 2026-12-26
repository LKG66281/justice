# Sona Phase 2 Security Specification

## Data Invariants
1. **Strict Owner Isolation**: Every document under `/users/{userId}`, `/userPreferences/{userId}`, `/users/{userId}/playlists/*`, `/users/{userId}/likedTracks/*`, and `/users/{userId}/listeningEvents/*` is readable and writable only by the verified authenticated owner matching `userId`.
2. **No PII Exposure**: Email addresses, phone numbers, and tokens are never stored in Firestore profile documents or listable collections.
3. **Unique Username Integrity**: `/usernames/{username}` enforces `^[a-z0-9_]{3,30}$`, forbids `list` queries, and forbids reassignment or deletion by any non-owner.
4. **Temporal & Key Integrity**: All `createdAt`, `updatedAt`, and `timestamp` fields must equal `request.time`. All creates enforce `hasAll` and `hasOnly`. All updates enforce `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.
5. **Bounded Arrays & Strings**: Every string enforces `.size()` limits and every array enforces a hard `.size()` cap plus first-element type checks.

## Dirty Dozen Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/alice`.
2. Unverified token write (`email_verified: false`) to `/users/alice`.
3. Cross-user read of `/users/bob/listeningEvents` by `alice`.
4. Shadow field injection `{ ...validUserProfile, role: "admin" }` on `/users/alice` create.
5. Cross-owner spoofing `{ ownerId: "bob" }` inside `/users/alice/playlists/p1`.
6. Client-forged timestamp `{ createdAt: "2020-01-01T00:00:00Z" }` on playlist create.
7. Oversized ID path poisoning `/users/alice/playlists/<150-char-id>`.
8. Unbounded array attack with 150 `trackIds` in `/users/alice/playlists/p1`.
9. Non-string element attack `favoriteArtists: [12345]` in `/users/alice`.
10. Scraping `/usernames` via `list` query.
11. Hijacking another user's username `/usernames/taken_handle` via `update` or `delete`.
12. Modifying immutable `createdAt` or `ownerId` during a playlist `update`.
