import type { Page } from 'puppeteer-core';
import type { InterviewInvitePolicy } from './interview-invite-config.js';
export type InterviewInviteDialogSnapshot = {
    title: string;
    typeOptions: string[];
    selectedType: string;
    jobOptions: string[];
    selectedJob: string;
    addressPlaceholder: string;
    addressValue: string;
    addressReadonly: boolean;
    remarkPlaceholder: string;
    remarkMaxChars: number | null;
    datePlaceholder: string;
    dateReadonly: boolean;
    timePlaceholder: string;
    timeReadonly: boolean;
    contactOptions: string[];
    buttonTexts: string[];
};
export type InterviewInvitePageProbe = {
    dialogOpened: boolean;
    closedCleanly: boolean;
    snapshot: InterviewInviteDialogSnapshot | null;
    jobMatched: boolean;
    blockers: string[];
};
export type InterviewInviteFillResult = {
    blockers: string[];
    values: Record<string, string>;
    snapshot: InterviewInviteDialogSnapshot | null;
};
export type InterviewInviteSubmitResult = {
    submitted: boolean;
    dialogClosed: boolean;
    inviteConfirmed: boolean;
    newMessages: string[];
    blockers: string[];
};
export type InterviewInviteNotifyResult = {
    enabled: boolean;
    sent: boolean;
    readback: boolean;
};
export declare function analyzeInterviewInviteDialog(snapshot: InterviewInviteDialogSnapshot | null, job: string): {
    jobMatched: boolean;
    blockers: string[];
};
export declare function openInterviewInviteDialog(page: Page): Promise<boolean>;
export declare function closeInterviewInviteDialog(page: Page): Promise<boolean>;
export declare function readInterviewInviteDialogSnapshot(page: Page): Promise<InterviewInviteDialogSnapshot | null>;
export declare function probeInterviewInviteDialog(page: Page, job: string): Promise<InterviewInvitePageProbe>;
export declare function fillInterviewInviteDialog(page: Page, policy: InterviewInvitePolicy, job: string, baseDate?: Date): Promise<InterviewInviteFillResult>;
export declare function submitInterviewInvite(page: Page): Promise<InterviewInviteSubmitResult>;
export declare function sendPolicyNotification(page: Page, text: string): Promise<InterviewInviteNotifyResult>;
//# sourceMappingURL=interview-invite-page.d.ts.map