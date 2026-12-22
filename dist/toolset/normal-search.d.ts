import type { Frame, Page } from 'puppeteer-core';
import { withBossSessionPage } from '../common/boss_session_page.js';
import type { EnvelopeMeta } from '../contract/envelope.js';
import { type GreetCardDialogState, type SearchPoolSelection } from '../common/boss_greet_card_dialog.js';
/**
 * 默认搜索城市。**不硬编码深圳**——这个包是公开发布的，别人不一定在深圳；
 * 不设这个变量时完全不碰城市控件，行为与加本功能之前一致。
 */
export declare function defaultSearchCityFromEnv(): string;
/**
 * 解析 `--school` / `--status` / `--major` 这类可多选参数的逗号分隔值。
 * 中英文逗号都收——中文输入法下顺手打出全角逗号太常见，
 * 因此而报「院校要求没有『统招本科,985院校』这一项」纯属自找麻烦。
 */
export declare function parseFilterLabels(raw: string | undefined): string[];
/**
 * 「跳槽频率」的选项里有个 `时间≥1年`——`≥` 在键盘上打不出来。
 * 允许用户写 `>=`，映射到页面上的真实文案；其余一律按原样完全匹配。
 */
export declare function normalizeFilterLabel(raw: string): string;
/**
 * 拆 `--exp-range` / `--age-range` 的 `下限-上限`。
 * 半角/全角连字符和波浪号都收，理由同逗号：中文输入法下这几个键太容易打串。
 */
export declare function parseRangeArg(raw: string): {
    min: string;
    max: string;
};
/**
 * 经验滑块共 12 档，档位文案是实测出来的（拖到各个百分比读 tooltip）：
 * 1=在校/应届，2..11=「(档位-1)年」，12=10年以上。
 */
export declare const EXP_SLIDER_STOPS = 12;
export declare function expSliderLabel(index: number): string;
/**
 * 学历滑块共 7 档，档位文案同样是实测 tooltip 读出来的，**不是照学历常识排的**
 * （第 2 档是「中专/中技」不是「中专」，写错就永远匹配不上）。
 */
export declare const DEGREE_SLIDER_LABELS: readonly ["初中及以下", "中专/中技", "高中", "大专", "本科", "硕士", "博士"];
export declare const DEGREE_SLIDER_STOPS: 7;
export declare function degreeSliderLabel(index: number): string;
/** 把 `--degree-range` 的一段转成滑块档位；只认页面上那七个文案。 */
export declare function degreeTokenToIndex(token: string): number;
/**
 * 把 `--exp-range` 的一段转成滑块档位。收 `应届`、`0`~`10`、`10+`。
 * 不认的值直接报错——猜错档位＝搜错人群，而且用户不会发现。
 */
export declare function expTokenToIndex(token: string): number;
/** 把 `--age-range` 的一段转成年龄下拉里的文案。收 `16`~`46` 与 `46+`。 */
export declare function ageTokenToLabel(token: string): string;
/**
 * 把计划/岗位档案风格的学历要求转成 boss search 能直接执行的参数。
 * 平台预设只有：不限 / 本科及以上 / 硕士及以上 / 博士；大专等没有预设档位的走滑块区间。
 * 认不出的值原样留在 `degree`，由页面选择函数报错并列出实际可选项，不静默猜。
 */
export declare function normalizeNormalSearchDegreeInput(raw?: string): {
    degree: string;
    degreeRange: string;
};
/**
 * 把计划/岗位档案风格的经验要求转成 boss search 的参数。
 * 预设档位保持单选；`3年及以上`、`3-8年`、`10年以上`、`3年以下` 等走自定义滑块区间。
 * 认不出的值原样留给页面选择函数报错，绝不猜近似档位。
 */
export declare function normalizeNormalSearchExpInput(raw?: string): {
    exp: string;
    expRange: string;
};
/**
 * 把计划/岗位档案风格的年龄要求转成 boss search 的参数。
 * 预设档位保持单选；`40岁及以下`、`20-35`、`40岁以上` 等走年龄自定义下拉。
 * 认不出的值原样留给页面选择函数报错。
 */
export declare function normalizeNormalSearchAgeInput(raw?: string): {
    age: string;
    ageRange: string;
};
/**
 * 把计划/岗位档案风格的活跃度写法转成 boss search 页面的完整文案。
 * 平台搜索下拉实际选项：不限 / 刚刚活跃 / 今日活跃 / 3日内活跃 / 近一周活跃 / 近一个月活跃。
 * 认不出的值原样传给页面选择函数，由它报错并列出平台实际选项。
 */
export declare function normalizeNormalSearchActiveInput(raw?: string): string;
/** BOSS 搜索「性别」下拉：不限 / 男 / 女（实测隐藏值 -1 / 1 / 0）。 */
export declare const NORMAL_SEARCH_GENDER_LABELS: readonly ["不限", "男", "女"];
export declare function normalizeNormalSearchGenderInput(raw?: string): string;
/**
 * BOSS 搜索「薪资区间」双列下拉的可选档位，单位 K（月薪）。
 * 实测 `configDataList`：不限 + 1K..50K 逐 K + 60/70/80/90/100/150/200K；`-1` 表示不限。
 */
export declare const NORMAL_SEARCH_SALARY_STEPS: readonly number[];
export type NormalSearchSalaryRange = {
    low: number;
    high: number;
};
/**
 * 把计划/岗位档案风格的薪资要求转成搜索页下拉的 [low, high]；`不限` 返回 null。
 * 只认页面实际档位，不在档位内直接报错（不猜近似档位）。
 */
export declare function normalizeNormalSearchSalaryInput(raw?: string): NormalSearchSalaryRange | null;
type NormalSearchCandidate = {
    candidateId: string;
    name: string;
    active: string;
    labels: string[];
    basicInfo: string;
    summary: string;
    tags: string[];
    expectation: string;
    work: string[];
    education: string;
    reason: string;
    contactText: string;
};
export type NormalSearchData = {
    kind: 'normal-search';
    keyword: string;
    job: string;
    city: string;
    filters: {
        degree: string;
        schools: string[];
        exp: string;
        age: string;
        others: string[];
    };
    candidates: Array<NormalSearchCandidate & {
        index: number;
        encryptGeekId: string;
    }>;
};
export type NormalSearchCommandResult = {
    text: string;
    data: NormalSearchData;
    meta: EnvelopeMeta;
};
export type NormalSearchResult = string | NormalSearchCommandResult;
export declare function isBossChatSearchUrl(url: string): boolean;
export declare function ensureInNormalSearchPage(page: Page): Promise<Frame>;
export type ExpectedSearchState = {
    job?: string;
    keyword?: string;
    city?: string;
};
export declare function settleNormalSearchFrame(page: Page, expected?: ExpectedSearchState, phase?: 'form' | 'results'): Promise<Frame>;
export declare function assertNormalSearchPageReadyForPreview(page: Page): Promise<Frame>;
export declare function runKeywordSearch(page: Page, frame: Frame, keyword: string, expected: ExpectedSearchState): Promise<{
    frame: Frame;
    candidateIds: string[];
}>;
type SearchPaginationKind = 'numbered' | 'load-more' | 'none';
/**
 * 从第 1 页逐页前进到 targetPage。
 * - 页码分页：点击 .options-pages 下一页，DOM 替换为当前页，校验响应 page 与候选人 ID 顺序。
 * - 加载更多：点击 .loadmore .click-class，DOM 追加，校验累计候选人 ID 顺序。
 */
export declare function gotoSearchResultPage(page: Page, frame: Frame, expected: ExpectedSearchState, targetPage: number, initialCandidateIds?: string[]): Promise<{
    frame: Frame;
    candidateIds: string[];
    hasMore: boolean;
    paginationMode: SearchPaginationKind;
}>;
export declare function readNormalSearchSelectedJobLabel(frame: Frame): Promise<string>;
/**
 * 在常规搜索页（iframe）切换当前岗位。岗位选项常驻 `.job-name`（即账号自己的开放职位），
 * 模糊匹配 keyword 后点击，等待 `.search-current-job` 变更。keyword 为空则返回当前岗位。
 */
export declare function selectNormalSearchJob(frame: Frame, keyword: string, page?: Page): Promise<string>;
/**
 * 把当前岗位切成「不限职位」——搜全池而不是被某个岗位的画像圈住。
 *
 * 它是岗位下拉的第一项，但**不带 `.job-name`**（那个 class 只给真实职位用），
 * 所以 `selectNormalSearchJob` 的选择器扫不到它，得单独按 `li[ka="search_select_job"]` 找。
 */
export declare function selectNormalSearchAnyJob(frame: Frame, page?: Page): Promise<string>;
export declare function prepareNormalSearchJob(page: Page, frame: Frame, keyword: string): Promise<{
    frame: Frame;
    label: string;
}>;
/**
 * 选搜索城市。控件是「输入即联想」，不是普通下拉：
 * 点 `.city-wrap` 让输入框获焦 → 往 `.search-city-kw input` 里敲字 →
 * 冒出 `.city-box .search-result-item` → 点中文本完全相同的那一项。
 *
 * **必须走真实键盘输入**（ElementHandle.type）：页面是 Vue，直接改 `input.value`
 * 不触发 input 事件，联想列表根本不会出来。
 *
 * 已经是目标城市就直接返回，不做任何点击——少一次无谓交互就少一分自动化特征。
 */
export declare function selectNormalSearchCity(frame: Frame, city: string): Promise<string>;
/** 学历要求：`.degree-ui` 里的单选项，当前选中项带 `.active`（已选中就不重复点）。 */
export declare function selectNormalSearchDegree(frame: Frame, degree: string): Promise<string>;
/**
 * 经验要求：`.exp-list-ui` 里的单选项
 * （在校/应届 / 25年毕业 / 26年毕业 / 26年后毕业 / 1-3年 / 3-5年 / 5-10年）。
 *
 * 旁边还有个「自定义」滑块（`.experience-select-custom-slider`）没做——拖滑块的交互
 * 和点选项完全是两回事，等真有人需要「6-8年」这种区间再说。
 */
export declare function selectNormalSearchExp(frame: Frame, exp: string): Promise<string>;
/**
 * 年龄要求：`.age-list-ui` 里的单选项（20-25 / 25-30 / 30-35 / 35-40 / 40-50 / 50以上）。
 * 「自定义」那对下拉（`.age-custom`，默认 `display:none`）同样没做。
 */
export declare function selectNormalSearchAge(frame: Frame, age: string): Promise<string>;
/**
 * 经验要求（自定义区间）：拖 `.experience-select-custom-slider` 的双手柄滑块。
 * 一拖动，预设那排的「不限」就会自动取消，两者是互斥的。
 */
export declare function selectNormalSearchExpRange(page: Page, frame: Frame, minToken: string, maxToken: string): Promise<string>;
/**
 * 学历要求（自定义区间）：拖 `.degree-select-custom-slider`，七档
 * 初中及以下 → 博士。预设那排只有「本科及以上 / 硕士及以上 / 博士」，
 * 想要「大专-本科」这种带上限的区间只能走这里。
 */
export declare function selectNormalSearchDegreeRange(page: Page, frame: Frame, minToken: string, maxToken: string): Promise<string>;
/**
 * 年龄要求（自定义区间）：点「自定义」展开 `.age-custom`，里面是两个下拉（16岁…46岁+）。
 * 和经验那个滑块不一样，这里是规规矩矩的下拉，选完读回 `span.ipt` 校验。
 */
export declare function selectNormalSearchAgeRange(frame: Frame, minToken: string, maxToken: string): Promise<string>;
/**
 * 院校要求：`.school-ui` 里的多选框（统招本科 / 双一流院校 / 211院校 / 985院校 /
 * 留学生 / QS 100 / QS 500），以及单独一个「只看第一学历」（提示语写明＝第一学历为全日制本科）。
 *
 * 逐个点，每点一个歇一下——一次性连点是很明显的机器行为。
 */
export declare function selectNormalSearchSchools(frame: Frame, labels: string[]): Promise<string[]>;
/**
 * 点「清空筛选」把筛选条件归零。
 *
 * 为什么每次搜索前都要清：条件存在**平台侧**、跨命令粘着。不清的话「这次怎么只有 3 个人」
 * 永远得靠猜是不是上次设的条件还挂着——这跟「不传 --job 就切不限职位」是同一个理由。
 *
 * 实测 `.reset-btn` 清的是学历 / 院校 / 其他筛选；关键词、当前岗位、城市**不动**
 * （那三项本来就由 `--job` / `--city` / 关键词各自显式管）。
 *
 * 已经全是默认态就跳过——少一次无谓点击就少一分自动化特征。
 */
export declare function assertNormalSearchFiltersClear(frame: Frame): Promise<void>;
export declare function resetNormalSearchFilters(frame: Frame, page?: Page): Promise<boolean>;
/**
 * 求职状态：`.mutil-select` 多选下拉（离职-随时到岗 / 在职-暂不考虑 / 在职-考虑机会 / 在职-月内到岗）。
 *
 * 只能先展开再点选项——菜单是展开时才挂上 DOM 的。而占位文案「求职状态」一旦选中第一项就被
 * 替换掉，所以**先记住它在 `.filter-2-item` 里的下标**，后续都按下标操作，不再按文案找。
 * （这里能靠下标是因为每次搜索前都清过筛选，展开时占位文案一定还在。）
 */
export declare function selectNormalSearchStatus(frame: Frame, labels: string[]): Promise<string[]>;
/**
 * 跳槽频率：`.work-year-select` 单选下拉（不限 / 5年少于3份 / 时间≥1年）。
 *
 * 锚点用 `input.ipt` 的 placeholder 而不是文案——「性别」和「牛人活跃度」共用
 * `.gender-select` 这个 class，只有 placeholder 能把三个下拉分开。
 */
export declare function selectNormalSearchJobHop(frame: Frame, label: string): Promise<string>;
/**
 * 牛人活跃度：与「跳槽频率」同一个下拉控件，用 placeholder 定位。
 * 选项文案由平台下发，只接受完全匹配；选错时把平台当前可选项原样列出。
 */
export declare function selectNormalSearchActive(frame: Frame, label: string): Promise<string>;
/** 性别：`.more-filter-container` 里的下拉（placeholder="性别"）；选项 不限 / 男 / 女。 */
export declare function selectNormalSearchGender(frame: Frame, label: string): Promise<string>;
/**
 * 搜索页「薪资区间」双列下拉：第一列选下限、第二列选上限（`-1` →「不限」）。
 * 菜单由 `.double-select-flip` 点击打开（点容器本身不触发）；点击 body 关闭。
 */
export declare function selectNormalSearchSalary(frame: Frame, range: NormalSearchSalaryRange): Promise<string>;
/**
 * 「过滤近14天查看」平台筛选项：页面有两个版本之一（顶部 chip 按钮 / 更多筛选里的 checkbox），
 * 都用 ka="search_change_view_resume" 标记。只读取并与该元素交互，不按文案猜。
 */
export declare function readSelectedViewed14d(frame: Frame): Promise<boolean>;
export declare function selectNormalSearchViewed14d(frame: Frame): Promise<boolean>;
/**
 * 专业：点 `.major-input-ui` 弹出 `.major-dialog` 弹层（`v-transfer-dom`，挂在 body 上，
 * 但仍在同一个 iframe 文档里），在搜索框里打专业名 → 点联想项 → 点「确定」。
 *
 * 和城市一样**只认完全匹配**：搜「计算机」会出几十条（计算机科学与技术 / 计算机应用工程 /
 * 计算机速录……），替用户挑一条的代价是整轮白跑且他不知道。平台限选 10 个。
 *
 * ⚠️ **一个专业开一次弹层**。平台的搜索框选中一项之后就不再出联想了——本机实测：
 * 选完「计算机科学与技术」再打「软件工程」，`.major-lists` 根本不渲染，失焦重聚焦、
 * 多敲一个字再退格都救不回来。而「确定」关掉再重开，搜索框就恢复正常，
 * 且已选的专业还在。所以多个专业只能一个一个来，这是平台行为不是效率取舍。
 */
export declare function selectNormalSearchMajors(frame: Frame, labels: string[]): Promise<string[]>;
export declare function openNormalSearchResumePreview(frame: Frame, target: string, index?: number): Promise<{
    name: string;
    index: number;
}>;
export declare function openNormalSearchResumeDetail(frame: Frame, target: string, index?: number): Promise<SearchPoolSelection>;
/**
 * 搜索池卡片上「开聊」按钮的文案白名单（前缀匹配）。
 *
 * ⚠️ 平台 2026-10 改版：按钮文案由「畅聊卡 N/M」变为「立即沟通(N/M)」，类名也由
 * `btn-getcontact` 变为 `btn position-rights`。同卡片还有「不感兴趣」，故只能按文案
 * 白名单挑按钮，不能取卡片里第一个 `button`——取错会把候选人标成不合适。
 * 加了 `^` 前缀锚定：宁可漏判（报错文案会列出卡片内按钮供排查），也不误点。
 *
 * ⚠️ 2026-10-10 补充：部分候选人卡片上没有「畅聊/立即沟通」，只显示「联系Ta」——
 * 「联系Ta」只表示开聊入口，实际凭据须由模式和确认弹层验证，
 * 故并入白名单（大小写用 `[Tt][Aa]` 兜住）。
 */
export declare const SEARCH_POOL_CONTACT_LABEL_PATTERN = "^(\u7ACB\u5373\u6C9F\u901A|\u7EE7\u7EED\u6C9F\u901A|\u7545\u804A\u5361|\u7545\u804A|\u6C9F\u901A|\u8054\u7CFB[Tt][Aa])";
/**
 * 候选人详情面板（右侧）里「选择开聊模式」的当前值。
 *
 * 平台有两套开聊凭据：**账号权益**（VVIP）与**畅聊卡**。默认走账号权益；
 * 账号权益弹层不证明耗尽；只有明确不足才允许切卡。
 * 无明确失败证据时不补发，避免重复发送。
 * ⚠️ 该模式是**全局且持久**的——切一次之后列表卡按钮会从「联系Ta」变成「畅聊卡 N/M」。
 */
export type SearchPoolChatModeState = {
    present: boolean;
    /** 当前选中项文案，如「使用账号权益进行沟通」/「使用畅聊卡进行沟通」 */
    current: string;
    options: string[];
    /** selector = 旧版开聊模式下拉；account-button = 新版详情面板只有账号权益按钮 */
    source?: 'selector' | 'account-button';
};
export declare function readSearchPoolChatMode(page: Page): Promise<SearchPoolChatModeState>;
/**
 * 验证详情面板开聊模式；须先打开候选人详情。
 * 已是该模式则原样返回，不重复点。返回切换后的状态。
 */
export declare function ensureSearchPoolChatMode(page: Page, mode: 'account' | 'card'): Promise<SearchPoolChatModeState>;
/** 既有入口；调用方必须先确认账号权益明确不足。 */
export declare function ensureSearchPoolChatCardMode(page: Page): Promise<SearchPoolChatModeState>;
/**
 * 账号权益弹层「使用VVIP账号沟通权益联系牛人」的确认按钮是「立即沟通」，
 * 与畅聊卡弹层的「搜索畅聊卡(N/M)」区分开——只有后者才真的走畅聊卡。
 * 仅用于识别按钮类型，不能据此判断账号权益是否耗尽。
 */
export declare function isChatCardDialog(label: string): boolean;
/** 标题不是耗尽证据；只接受当前弹层明确不足且确认不可用。 */
export declare function searchPoolDialogFunding(state: GreetCardDialogState): 'account' | 'exhausted' | 'card' | 'unknown';
export declare function captureSearchPoolSnapshot(frame: Frame, expectedCandidateIds?: string[], expectedState?: ExpectedSearchState): Promise<NormalSearchCandidate[]>;
export type SearchPoolGreetOptions = {
    /** 1-based 序号，绑定最近一次 search 的页面快照，15 分钟有效。 */
    index?: number;
    /** 打码姓名或摘要关键词 */
    target?: string;
    /** 弹层内改选职位（不传则用平台预选，通常即 `--job` 选中的岗位） */
    jobKeyword?: string;
    /** true = 点击沟通入口，确认弹层出现后取消，不点击确认。 */
    dryRun: boolean;
};
export type SearchPoolPreClickContext = {
    buttonText: string;
    onlineJobCount?: number;
    chatMode?: string;
    hasDefaultJob?: boolean;
    hasPropCardChat?: boolean;
};
export declare function detectDryRunDirectSendRisk(ctx: SearchPoolPreClickContext): string | null;
export declare function greetSearchPoolOnPage(page: Page, options: SearchPoolGreetOptions): Promise<string>;
export declare function runSearchPoolGreet(options: SearchPoolGreetOptions): Promise<string>;
export type NormalSearchOptions = {
    keyword?: string;
    jobKeyword?: string;
    /** 不传则读 `BOSS_SEARCH_CITY`；仍为空就完全不碰城市控件。 */
    city?: string;
    degree?: string;
    /** 学历要求的自定义区间，如 `大专-本科`；与 `degree` 互斥 */
    degreeRange?: string;
    schools?: string[];
    /** 经验要求，单选：在校/应届 / 25年毕业 / 1-3年 / 3-5年 / 5-10年 等 */
    exp?: string;
    /** 经验要求的自定义区间，如 `3-8`；与 `exp` 互斥 */
    expRange?: string;
    /** 年龄要求，单选：20-25 / 25-30 / 30-35 / 35-40 / 40-50 / 50以上 */
    age?: string;
    /** 年龄要求的自定义区间，如 `23-27`；与 `age` 互斥 */
    ageRange?: string;
    /** 求职状态，可多选：离职-随时到岗 / 在职-暂不考虑 / 在职-考虑机会 / 在职-月内到岗 */
    status?: string[];
    /** 跳槽频率，单选：5年少于3份 / 时间≥1年 */
    jobHop?: string;
    /** 牛人活跃度，单选；传平台下拉里的完整文案（如「今日活跃」） */
    active?: string;
    /** 性别，单选：不限 / 男 / 女 */
    gender?: string;
    /** 薪资区间（月薪 K），如 20-30K / 20K-30K / 20K以上 / 30K以下；只认页面档位 */
    salary?: string;
    /** 平台「过滤近14天查看」 */
    viewed14d?: boolean;
    /** 专业，可多选，最多 10 个 */
    majors?: string[];
    /** 结果页码，1-based；默认 1。翻页通过平台分页控件逐页前进。 */
    page?: number;
    /** 返回结构化结果（text/data/meta），供 --json / --envelope 使用；默认仍是纯文本 */
    structured?: boolean;
};
export declare function runNormalSearch(opts?: NormalSearchOptions, withSessionPage?: typeof withBossSessionPage): Promise<NormalSearchResult>;
export {};
//# sourceMappingURL=normal-search.d.ts.map