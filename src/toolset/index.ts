/** 业务实现聚合出口：impl* 供 CLI 与其它模块调用 */
import { runLogin } from './login.js';
import {
  CHAT_LIST_TABS,
  parseChatListTab,
  runGetCandidateList,
  type ChatListTab,
  type ListCandidatesOptions,
  type ListFetchMode,
  type ListResult,
} from './list.js';
import { runListOpenPositions } from './jd.js';
import {
  runOpenCandidateChat,
  runOpenCandidateChatByIndex,
  runOpenCandidateChatStructured,
  runOpenCandidateChatByIndexStructured,
  type ChatStructuredSummary,
} from './chat.js';
import {
  getInterviewInviteStatus,
  runInterviewInviteDoctor,
  runInterviewInviteSend,
  type InterviewInviteStatus,
  type InterviewInviteDoctor,
  type InterviewInviteDryRun,
  type InterviewInviteConfirmResult,
  type InterviewInviteSendResult,
} from './interview-invite.js';
import {
  runChatActionOnCurrentConversation,
  type ChatPageAction,
} from './action.js';
import { runSendChatMessage } from './send.js';
import { withBossSessionPage } from '../common/boss_session_page.js';
import { runBossSearch, runBossSearchSet } from './deep-search.js';
import { runNormalSearch, type NormalSearchOptions, type NormalSearchResult } from './normal-search.js';
export {
  parseFilterLabels,
  normalizeFilterLabel,
  parseRangeArg,
  expTokenToIndex,
  degreeTokenToIndex,
  degreeSliderLabel,
  expSliderLabel,
  ageTokenToLabel,
  defaultSearchCityFromEnv,
} from './normal-search.js';
export type { NormalSearchOptions };
export { runReload } from './reload.js';
export { runFavorite, type FavoriteCommand } from './favorite.js';
import { runRecommend, runRecommendStructured, type RecommendListOptions, type RecommendCommandResult } from './recommend.js';
import { runPreview } from './preview.js';
import { runRecommendGreet, runRecommendGreetBatch, type BatchGreetOptions } from './greet.js';
export type { ChatPageAction };
export type { DeepSearchGeekItem } from './deep-search.js';
export {
  CHAT_LIST_TABS,
  parseChatListTab,
  type ChatListTab,
  type ListCandidatesOptions,
  type ListFetchMode,
};

export async function implLogin(): Promise<string> {
  return runLogin();
}

export async function implListCandidates(opts: ListCandidatesOptions = {}): Promise<ListResult> {
  return runGetCandidateList(opts);
}

export async function implListUnreadCandidates(
  opts: ListCandidatesOptions = {},
): Promise<ListResult> {
  return runGetCandidateList({ ...opts, unreadOnly: true });
}

export async function implOpenChat(
  candidateName: string,
  exact: boolean,
): Promise<string> {
  return withBossSessionPage(async (page) => runOpenCandidateChat(page, candidateName, exact));
}

export async function implOpenChatByIndex(params: {
  index: number;
  unreadOnly?: boolean;
  expectedName?: string;
  exact?: boolean;
}): Promise<string> {
  return withBossSessionPage(async (page) =>
    runOpenCandidateChatByIndex(page, {
      index: params.index,
      filter: params.unreadOnly ? 'unread' : 'all',
      expectedName: params.expectedName,
      exact: params.exact,
    }),
  );
}

export async function implOpenChatStructured(
  candidateName: string,
  exact: boolean,
): Promise<ChatStructuredSummary> {
  return withBossSessionPage(async (page) => runOpenCandidateChatStructured(page, candidateName, exact));
}

export async function implOpenChatByIndexStructured(params: {
  index: number;
  unreadOnly?: boolean;
  expectedName?: string;
  exact?: boolean;
}): Promise<ChatStructuredSummary> {
  return withBossSessionPage(async (page) =>
    runOpenCandidateChatByIndexStructured(page, {
      index: params.index,
      filter: params.unreadOnly ? 'unread' : 'all',
      expectedName: params.expectedName,
      exact: params.exact,
    }),
  );
}

export async function implInterviewInviteStatus(params: {
  workspace: string;
  name: string;
  job: string;
}): Promise<InterviewInviteStatus> {
  return getInterviewInviteStatus(params);
}

export async function implInterviewInviteDoctor(workspace: string): Promise<InterviewInviteDoctor> {
  return runInterviewInviteDoctor(workspace);
}

export async function implInterviewInviteSend(params: {
  workspace: string;
  name: string;
  job: string;
  confirm: boolean;
}): Promise<InterviewInviteSendResult> {
  return runInterviewInviteSend(params);
}

export async function implChatAction(params: {
  action: ChatPageAction;
  remark?: string;
}): Promise<string> {
  return withBossSessionPage(async (page) => runChatActionOnCurrentConversation(page, params));
}

export async function implSendMessage(params: {
  text: string;
  requestResume?: boolean;
}): Promise<string> {
  return runSendChatMessage({
    text: params.text || undefined,
    requestResume: params.requestResume,
  });
}

export async function implListPositions(): Promise<string> {
  return runListOpenPositions();
}

export async function implListPositionsWithOptions(opts: {
  detail?: boolean;
  name?: string;
}): Promise<string> {
  return runListOpenPositions({
    detail: opts.detail,
    detailName: opts.name,
  });
}

export async function implBossSearch(
  opts: {
    jobKeyword?: string;
    coreRequirements?: string[];
    bonusRequirements?: string[];
    match?: boolean;
  } = {},
): Promise<string> {
  return runBossSearch(opts);
}

export async function implNormalSearch(
  opts: NormalSearchOptions = {},
): Promise<NormalSearchResult> {
  return runNormalSearch(opts);
}

export async function implBossSearchSet(opts: {
  jobKeyword?: string;
  coreRequirements?: string[];
  bonusRequirements?: string[];
}): Promise<string> {
  return runBossSearchSet(opts);
}

export async function implRecommend(
  jobKeyword?: string,
  options: RecommendListOptions = {},
): Promise<string> {
  return runRecommend(jobKeyword, options);
}

export async function implRecommendStructured(
  jobKeyword?: string,
  options: RecommendListOptions = {},
): Promise<RecommendCommandResult> {
  return runRecommendStructured(jobKeyword, options);
}
export type { RecommendCommandResult };

export async function implPreview(opts: {
  candidateTarget: string;
  candidateIndex?: number;
  keepOpen?: boolean;
  closeOnly?: boolean;
}): Promise<string> {
  return runPreview(opts);
}

export async function implRecommendGreet(opts: {
  candidateTarget: string;
  jobKeyword?: string;
  index?: number;
  dryRun?: boolean;
}): Promise<string> {
  return runRecommendGreet(opts);
}

export async function implRecommendGreetBatch(opts: BatchGreetOptions): Promise<string> {
  return runRecommendGreetBatch(opts);
}

export { implSetBaiduCredentials } from './baidu_credentials.js';
export type {
  InterviewInviteStatus,
  InterviewInviteDoctor,
  InterviewInviteDryRun,
  InterviewInviteConfirmResult,
  InterviewInviteSendResult,
} from './interview-invite.js';
export type { ChatStructuredSummary } from './chat.js';
