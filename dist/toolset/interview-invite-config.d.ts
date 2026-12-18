import type { ChatStructuredSummary } from './chat.js';
export type InterviewInvitePolicyRole = {
    roleId: string;
    roleName: string;
    aliases: string[];
};
export type InterviewInvitePolicy = {
    enabled: boolean;
    roles: InterviewInvitePolicyRole[];
    form: {
        interviewType: string;
        dateOffsetDays: number;
        timeRange: string;
        address: string;
        contact: string;
        remark: string;
        remarkMaxChars: number;
    };
    notify: {
        enabled: boolean;
        text: string;
    };
    limits: {
        perRun: number;
        daily: number;
    };
};
export type InterviewInviteRoleMatch = {
    status: 'matched';
    role: InterviewInvitePolicyRole;
} | {
    status: 'not_found';
} | {
    status: 'ambiguous';
    roles: InterviewInvitePolicyRole[];
};
export type InterviewInviteGate = {
    workspace: string;
    contextPath: string;
    policyPath: string;
    contextExists: boolean;
    policyExists: boolean;
    contextSwitch: boolean;
    policy: InterviewInvitePolicy;
    roleMatch: InterviewInviteRoleMatch | null;
    blockers: string[];
    enabled: boolean;
};
/** 解析当前 policy 模板使用的 YAML 子集（标量、嵌套映射、单层列表、行内数组、块字符串）。 */
export declare function parseInterviewInvitePolicyYaml(yamlText: string): InterviewInvitePolicy;
/** 从 CONTEXT.md 的 write_auth YAML 里读取 boss.interview_invite；缺省 false。 */
export declare function parseContextInterviewInviteSwitch(contextText: string): boolean;
export declare function resolvePolicyRole(policy: InterviewInvitePolicy, job: string): InterviewInviteRoleMatch;
export declare function loadInterviewInviteGate(workspace: string, job?: string): Promise<InterviewInviteGate>;
export declare function countDailyInvites(workspace: string, date: string): Promise<number>;
/** 上下文先行：只看我方/系统/卡片的约面痕迹，不把候选人自己的提问当作已约面。 */
export declare function detectInterviewTrace(chat: ChatStructuredSummary, policy: InterviewInvitePolicy): {
    hasTrace: boolean;
    contextUnavailable: boolean;
    reasons: string[];
};
//# sourceMappingURL=interview-invite-config.d.ts.map