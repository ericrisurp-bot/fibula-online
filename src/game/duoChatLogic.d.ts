export type DuoChatMessageLike = { id: number; senderId: string; body: string; createdAt: string };
export declare const DUO_CHAT_MAX_MESSAGES: number;
export declare function mergeDuoChatMessages<T extends DuoChatMessageLike>(current: T[], incoming: T[], limit?: number): T[];
export declare function classifyDuoChatBatch<T extends DuoChatMessageLike>(existing: T[], incoming: T[], initialized: boolean): { fresh: T[]; notifications: T[] };
