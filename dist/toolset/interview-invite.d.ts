import { type ChatStructuredSummary } from './chat.js';
import { type InterviewInviteNotifyResult, type InterviewInvitePageProbe } from './interview-invite-page.js';
export type InterviewInviteStatus = {
    ok: true;
    command: 'interview-invite status';
    workspace: string;
    name: string;
    job: string;
    date: string;
    gate: Record<string, unknown>;
    chat?: ChatStructuredSummary;
    pageProbe?: InterviewInvitePageProbe;
    duplicate?: {
        hasTrace: boolean;
        contextUnavailable: boolean;
        reasons: string[];
    };
    dailyCount: number;
    limits: {
        perRun: number;
        daily: number;
    };
    contextEligible: boolean;
    pageActionReady: boolean;
    eligible: boolean;
    blockers: string[];
    note: string;
};
export declare function getInterviewInviteStatus(params: {
    workspace: string;
    name: string;
    job: string;
    date?: string;
}): Promise<InterviewInviteStatus>;
export type InterviewInviteDoctor = {
    ok: true;
    command: 'interview-invite doctor';
    workspace: string;
    ready: boolean;
    gate: Record<string, unknown>;
    blockers: string[];
    note: string;
};
export declare function runInterviewInviteDoctor(workspace: string): Promise<InterviewInviteDoctor>;
export type InterviewInviteDryRun = InterviewInviteStatus & {
    mode: 'dry-run';
    dryRun: true;
    wouldSend: boolean;
    actionChain: string[];
};
export type InterviewInviteConfirmResult = {
    ok: true;
    command: 'interview-invite send';
    mode: 'confirm';
    dryRun: false;
    workspace: string;
    name: string;
    job: string;
    date: string;
    submitted: boolean;
    inviteConfirmed: boolean;
    dialogClosed: boolean;
    filled: Record<string, string>;
    notify: InterviewInviteNotifyResult;
    blockers: string[];
    note: string;
};
export type InterviewInviteSendResult = InterviewInviteDryRun | InterviewInviteConfirmResult;
export declare function runInterviewInviteSend(params: {
    workspace: string;
    name: string;
    job: string;
    confirm: boolean;
    date?: string;
}): Promise<InterviewInviteSendResult>;
//# sourceMappingURL=interview-invite.d.ts.map