import type { Page } from 'puppeteer-core';
export declare function runGetCommunicationHistory(page: Page): Promise<string>;
export type CandidateSummary = {
    name: string;
    active: string;
    basicFacts: string[];
    recentExperience: string[];
    communicationPosition: string;
    expectation: string;
    remark: string;
};
type ChatMessageSnapshot = {
    messages: Array<{
        time: string;
        from: 'friend' | 'myself' | 'system' | 'unknown';
        type?: 'text' | 'resume' | 'card' | 'system' | 'unknown';
        text: string;
    }>;
    hasFriendResumeAttachment: boolean;
};
export type StructuredChatMessage = {
    time: string;
    direction: 'candidate' | 'me' | 'system' | 'unknown';
    type: 'text' | 'resume' | 'card' | 'system' | 'unknown';
    text: string;
};
export type ChatStructuredSummary = {
    candidate: CandidateSummary;
    hasFriendResumeAttachment: boolean;
    candidateReplyCount: number;
    hasIncomingHumanMessage: boolean;
    outgoingMessageCount: number;
    hasOutgoingMessage: boolean;
    lastIncomingMessages: string[];
    lastOutgoingMessages: string[];
    recentMessages: StructuredChatMessage[];
};
export declare function summarizeChatSnapshot(snapshot: ChatMessageSnapshot, candidate: CandidateSummary): ChatStructuredSummary;
export declare function runOpenCandidateChatByIndex(page: Page, params: {
    index: number;
    filter?: 'all' | 'unread';
    expectedName?: string;
    exact?: boolean;
}): Promise<string>;
export declare function runOpenCandidateChat(page: Page, candidateName: string, exact?: boolean): Promise<string>;
export declare function readOpenedCandidateChatStructured(page: Page): Promise<ChatStructuredSummary>;
export declare function runOpenCandidateChatStructured(page: Page, candidateName: string, exact?: boolean): Promise<ChatStructuredSummary>;
export declare function runOpenCandidateChatByIndexStructured(page: Page, params: Parameters<typeof runOpenCandidateChatByIndex>[1]): Promise<ChatStructuredSummary>;
export {};
//# sourceMappingURL=chat.d.ts.map