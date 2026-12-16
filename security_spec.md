# Firestore Security Rules Specification

## 1. Data Invariants
1. `cloud_defaults/{soundId}` documents are publicly readable ONLY when `resource.data.isPublished == true`. Only a verified admin (`mycamry004@gmail.com`) may write or delete `cloud_defaults`.
2. `/users/{userId}` and ALL its subcollections (`players`, `matches`, `settings`, `cloud_overrides`, `sounds`, `sounds/{soundId}/chunks`) are strictly private to `userId`: ONLY `request.auth.uid == userId && request.auth.token.email_verified == true` may read (`get`, `list`) or write (`create`, `update`, `delete`). No other user (including admins) may read or list another user's private collections.
3. Every subcollection write under `/users/{userId}/...` enforces `exists(/databases/$(database)/documents/users/$(userId))` (Master Gate), `ownerUid == userId`, strict `keys().hasAll(...)` + `keys().hasOnly(...)`, type/size limits, immutable `ownerUid`/`createdAt`, and server timestamps (`request.time`).
4. `/users/{userId}` itself disallows `allow list` and `allow delete`, preventing any cross-user enumeration or PII scraping.
5. Every `sounds/{soundId}/chunks/{chunkId}` create enforces atomic parent verification via `getAfter(...)` and strict chunk size (`<= 600000`) and index (`0..29`) limits.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Cross-User Player Read**: User A tries to `get` or `list` `/users/userB/players`.
2. **Cross-User Private Sound Read**: User A tries to `get` or `list` `/users/userB/sounds/snd1/chunks`.
3. **Cross-User Match History Write**: User A tries to create `/users/userB/matches/m1` with `ownerUid: "userA"`.
4. **Unverified Email Access**: User with `email_verified: false` tries to create `/users/{uid}/sounds/s1`.
5. **Users Collection Enumeration**: Signed-in user runs `list` on `/users` to discover other users' emails.
6. **Shadow Field Injection on UserPlayer**: User tries to create `/users/{uid}/players/p1` with extra `role: "admin"` field.
7. **OwnerUid Mutation on Update**: User tries to change `ownerUid` on an existing `/users/{uid}/sounds/s1`.
8. **Client Timestamp Forgery**: User submits `updatedAt` != `request.time` on `/users/{uid}/matches/m1`.
9. **Oversized Array Poisoning**: User sends `boards` array with `> 500` items or `lalPlayers.size() != 2` on `/users/{uid}/matches/m1`.
10. **Non-Admin Cloud Default Mutate**: Non-admin user tries to update `/cloud_defaults/cld_1`.
11. **Oversized Chunk Payload**: User writes `/users/{uid}/sounds/s1/chunks/chunk_0` with `data.size() > 600000`.
12. **Path ID Poisoning**: Request uses invalid characters or >128 chars in `{playerId}` / `{matchId}` / `{soundId}`.
