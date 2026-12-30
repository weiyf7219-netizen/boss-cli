import { CHAT_LIST_TABS, parseChatListTab, type ChatListTab, type ListCandidatesOptions, type ListFetchMode, type ListResult } from './list.js';
import { type ChatStructuredSummary } from './chat.js';
import { type InterviewInviteStatus, type InterviewInviteDoctor, type InterviewInviteSendResult } from './interview-invite.js';
import { type ChatPageAction } from './action.js';
import { type NormalSearchOptions, type NormalSearchResult } from './normal-search.js';
export { parseFilterLabels, normalizeFilterLabel, parseRangeArg, expTokenToIndex, degreeTokenToIndex, degreeSliderLabel, expSliderLabel, ageTokenToLabel, defaultSearchCityFromEnv, } from './normal-search.js';
export type { NormalSearchOptions };
export { runReload } from './reload.js';
export { runFavorite, type FavoriteCommand } from './favorite.js';
import { type RecommendListOptions, type RecommendCommandResult } from './recommend.js';
import { type BatchGreetOptions } from './greet.js';
export type { ChatPageAction };
export type { DeepSearchGeekItem } from './deep-search.js';
export { CHAT_LIST_TABS, parseChatListTab, type ChatListTab, type ListCandidatesOptions, type ListFetchMode, };
export declare function implLogin(): Promise<string>;
export declare function implListCandidates(opts?: ListCandidatesOptions): Promise<ListResult>;
export declare function implListUnreadCandidates(opts?: ListCandidatesOptions): Promise<ListResult>;
export declare function implOpenChat(candidateName: string, exact: boolean): Promise<string>;
export declare function implOpenChatByIndex(params: {
    index: number;
    unreadOnly?: boolean;
    expectedName?: string;
    exact?: boolean;
}): Promise<string>;
export declare function implOpenChatStructured(candidateName: string, exact: boolean): Promise<ChatStructuredSummary>;
export declare function implOpenChatByIndexStructured(params: {
    index: number;
    unreadOnly?: boolean;
    expectedName?: string;
    exact?: boolean;
}): Promise<ChatStructuredSummary>;
export declare function implInterviewInviteStatus(params: {
    workspace: string;
    name: string;
    job: string;
}): Promise<InterviewInviteStatus>;
export declare function implInterviewInviteDoctor(workspace: string): Promise<InterviewInviteDoctor>;
export declare function implInterviewInviteSend(params: {
    workspace: string;
    name: string;
    job: string;
    confirm: boolean;
}): Promise<InterviewInviteSendResult>;
export declare function implChatAction(params: {
    action: ChatPageAction;
    remark?: string;
}): Promise<string>;
export declare function implSendMessage(params: {
    text: string;
    requestResume?: boolean;
}): Promise<string>;
export declare function implListPositions(): Promise<string>;
export declare function implListPositionsWithOptions(opts: {
    detail?: boolean;
    name?: string;
}): Promise<string>;
export declare function implBossSearch(opts?: {
    jobKeyword?: string;
    coreRequirements?: string[];
    bonusRequirements?: string[];
    match?: boolean;
}): Promise<string>;
export declare function implNormalSearch(opts?: NormalSearchOptions): Promise<NormalSearchResult>;
export declare function implBossSearchSet(opts: {
    jobKeyword?: string;
    coreRequirements?: string[];
    bonusRequirements?: string[];
}): Promise<string>;
export declare function implRecommend(jobKeyword?: string, options?: RecommendListOptions): Promise<string>;
export declare function implRecommendStructured(jobKeyword?: string, options?: RecommendListOptions): Promise<RecommendCommandResult>;
export type { RecommendCommandResult };
export declare function implPreview(opts: {
    candidateTarget: string;
    candidateIndex?: number;
    keepOpen?: boolean;
    closeOnly?: boolean;
}): Promise<string>;
export declare function implRecommendGreet(opts: {
    candidateTarget: string;
    jobKeyword?: string;
    index?: number;
    dryRun?: boolean;
}): Promise<string>;
export declare function implRecommendGreetBatch(opts: BatchGreetOptions): Promise<string>;
export { implSetBaiduCredentials } from './baidu_credentials.js';
export type { InterviewInviteStatus, InterviewInviteDoctor, InterviewInviteDryRun, InterviewInviteConfirmResult, InterviewInviteSendResult, } from './interview-invite.js';
export type { ChatStructuredSummary } from './chat.js';
//# sourceMappingURL=index.d.ts.map