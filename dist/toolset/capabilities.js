/**
 * BOSS 能力清单：静态声明，不访问平台。
 * 只描述当前真实行为；未接入的筛选明确标成 unsupported/planned，避免调用方误配。
 */
import { SCHEMA_VERSION } from '../contract/envelope.js';
const filters = (modes) => Object.fromEntries(Object.entries(modes).map(([name, mode]) => [name, { mode }]));
export function buildCapabilities(cliVersion) {
    return {
        schemaVersion: SCHEMA_VERSION,
        cliVersion,
        idFields: {
            search: 'encryptGeekId',
            recommend: 'geekId',
            note: '列表序号每次重排，不能跨命令使用',
        },
        exitCodes: {
            '0': 'success',
            '1': 'error',
            '2': 'auth-expired',
            '3': 'risk-control',
            '4': 'budget-exceeded',
            '5': 'unsupported-filter-or-usage',
        },
        commands: {
            search: {
                filters: filters({
                    keyword: 'server',
                    job: 'server',
                    city: 'server',
                    school: 'server',
                    degree: 'server',
                    'degree-range': 'server',
                    exp: 'server',
                    'exp-range': 'server',
                    age: 'server',
                    'age-range': 'server',
                    status: 'server',
                    'job-hop': 'server',
                    active: 'server',
                    gender: 'server',
                    salary: 'server',
                    'hide-viewed-14d': 'server',
                    major: 'server',
                    page: 'server',
                }),
                pagination: {
                    mode: 'page',
                    note: '--page 从第 1 页逐页前进；支持页码分页与“点击加载更多”两种平台模式；每次校验请求 page、候选人ID顺序；total 平台未提供，hasMore 由当前平台分页控件判断；每次调用受本地节流（20–35s/次）',
                },
                output: { text: true, json: true, envelope: true },
            },
            recommend: {
                filters: filters({
                    jobKeyword: 'server',
                    all: 'server',
                    limit: 'server',
                    degree: 'server',
                    exp: 'server',
                    age: 'server',
                    active: 'server',
                    gender: 'server',
                    salary: 'server',
                    'hide-viewed-14d': 'server',
                    'hide-viewed': 'server',
                    greetable: 'client',
                    unviewed: 'client',
                    'no-history': 'client',
                }),
                note: 'degree/exp/age/active/gender/salary 会配置推荐页「筛选」面板（salary 为单选固定档位：3K以下/3-5K/5-10K/10-20K/20-50K/50K以上）；hide-viewed-14d 设置平台「近期没有看过=近14天没有」并保留客户端未看过过滤；每次调用受本地节流（20–35s/次）',
                pagination: { mode: 'scroll', note: '--all 滚动到末页；--limit 同时限制加载目标与输出' },
                output: { text: true, json: false, envelope: false },
            },
            list: {
                filters: filters({ unread: 'client', all: 'server', limit: 'server', tab: 'server' }),
                pagination: { mode: 'scroll-or-limit', note: '--all 滚动加载；--limit 限制人数' },
                output: { text: true, json: true, envelope: true },
            },
            positions: {
                filters: filters({}),
                pagination: { mode: 'none' },
                output: { text: true, json: false, envelope: false },
            },
            preview: {
                filters: filters({ index: 'server', indices: 'client' }),
                pagination: { mode: 'none', note: '单条 --index 或批量 --indices 1,3,5；逐个本地节流（20–35s/次）' },
                output: { text: true, json: false, envelope: false },
            },
            greet: {
                filters: filters({ job: 'server', index: 'server' }),
                pagination: { mode: 'none' },
                output: { text: true, json: false, envelope: false },
            },
            'greet-batch': {
                filters: filters({ job: 'server', limit: 'server', execute: 'server', 'include-viewed': 'server' }),
                pagination: { mode: 'none', note: '按当前已加载的推荐列表批量执行；默认 dry-run' },
                output: { text: true, json: false, envelope: false },
            },
            'interview-invite': {
                filters: filters({
                    workspace: 'client',
                    name: 'client',
                    job: 'client',
                    'dry-run': 'client',
                    confirm: 'client',
                }),
                pagination: { mode: 'none', note: '首版仅 BOSS 单人 doctor/status/send；需双开关与岗位白名单；--confirm 执行页面提交' },
                output: { text: true, json: true, envelope: true },
            },
        },
    };
}
//# sourceMappingURL=capabilities.js.map