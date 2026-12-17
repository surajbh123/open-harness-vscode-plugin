# `src/harness/adapters/antigravityMetadataSync.ts`

## Purpose
Optional Connect HTTP+JSON client for Antigravity's local Language Server `product.v1.ConversationService` (`ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`), enabling conversation metadata synchronization (`title`, `pinned`, `starred`, `archived`, `tags`).

## Exports
- `AntigravityConversationMetadata`
- `AntigravityConversationPatch`
- `AntigravityMetadataSyncOptions`
- `AntigravityMetadataSync`

## Key Methods
- `isAvailable(): boolean` — checks whether both `ANTIGRAVITY_LS_ADDRESS` and `ANTIGRAVITY_CSRF_TOKEN` are present.
- `listConversations(): Promise<AntigravityConversationMetadata[]>`
- `getConversation(conversationId: string): Promise<AntigravityConversationMetadata | undefined>`
- `updateConversation(conversationId: string, patch: AntigravityConversationPatch): Promise<boolean>`
- `deleteConversation(conversationId: string): Promise<boolean>`
