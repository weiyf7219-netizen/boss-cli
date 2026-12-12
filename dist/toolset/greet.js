import { GREET_PAYWALL_WAIT_MAX_MS, resumeHeight, setTempHeight, sleepRandom, snapshotBossPageViewport, } from '../browser/index.js';
import { closeBossModalIfPresent, waitAndCloseBossModalIfPresent } from '../common/boss_modal.js';
import { closeBossPaywallPopupIfPresent, describeBossPaywallPopupIfPresent, waitForBossPaywallPopup, } from '../common/boss_paywall_popup.js';
import { withBossSessionPage } from '../common/boss_session_page.js';
import { clickGreetDeepSearch, ensureInDeepSearchPage, isBossChatAiFormUrl, readDeepSearchGeekList, renderGeekListSection, selectAiFormJob, } from './deep-search.js';
import { clickGreet, clickGreetById, assertRecommendPageReady, markGreetProduced, readRecommendList, renderRecommendList, selectRecommendJob, } from './recommend.js';
import { greetSearchPoolOnPage, isBossChatSearchUrl } from './normal-search.js';
/** 打招呼前临时拉高父页视口，使 iframe 内更多卡片进入 DOM（与 recommend 列表读取已解耦）。 */
const RECOMMEND_GREET_EXPAND_HEIGHT_PX = 3000;
const RECOMMEND_GREET_EXPAND_SETTLE_MS = { min: 600, max: 1400 };
/** 操作完成后等待并关闭延迟出现的提示弹层（如「当前职位尚未开放」）。 */
const GREET_MODAL_CLEANUP_WAIT_MAX_MS = 4000;
async function assertNoGreetPaywallPopup(page) {
    if (await waitForBossPaywallPopup(page, GREET_PAYWALL_WAIT_MAX_MS)) {
        const paywall = await describeBossPaywallPopupIfPresent(page, 'greet');
        await closeBossPaywallPopupIfPresent(page);
        if (paywall) {
            throw new Error(paywall);
        }
        throw new Error('页面出现 VIP/付费购买弹层，打招呼可能需开通权益或充值直豆。');
    }
}
async function cleanupGreetModalIfPresent(page) {
    await waitAndCloseBossModalIfPresent(page, GREET_MODAL_CLEANUP_WAIT_MAX_MS);
}
export async function runRecommendGreet(options) {
    const t = options.candidateTarget.trim();
    if (!t && options.index === undefined) {
        throw new Error('请提供打招呼目标（姓名），或在搜索池用 --index <序号>。');
    }
    try {
        return await withBossSessionPage((page) => greetOnPage(page, options), { ensureChatShell: false, ensureMenuList: false });
    }
    catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(`执行打招呼失败：${message}`);
    }
}
/** 纯函数：从推荐列表里挑出可安全打招呼的目标。 */
export function selectBatchGreetTargets(candidates, options) {
    return candidates
        .filter((c) => c.canGreet && !c.hasHistoryChat)
        .filter((c) => options.includeViewed === true || !c.hasViewed)
        .slice(0, Math.min(options.limit, 10));
}
/**
 * 批量打招呼：默认 dry-run；必须显式 execute 才会点击，且命令层要求同时给 --limit。
 * 每步都重新读取列表、按 geekId 验证身份与按钮状态；任何一步不确认就停止并报告已点击人数，不重试。
 */
export async function runRecommendGreetBatch(options) {
    const limit = options.limit ?? 3;
    if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
        throw new Error(`批量打招呼 --limit 必须是 1-10 的整数，收到 ${options.limit}。`);
    }
    const execute = options.execute === true;
    try {
        return await withBossSessionPage(async (page) => {
            const frame = await assertRecommendPageReady(page, '批量打招呼');
            const selectedJob = await selectRecommendJob(frame, (options.jobKeyword ?? '').trim());
            const jobLine = selectedJob ? `当前岗位：${selectedJob}` : '当前岗位：默认';
            const savedViewport = await snapshotBossPageViewport(page);
            try {
                await setTempHeight(page, savedViewport, RECOMMEND_GREET_EXPAND_HEIGHT_PX);
                await sleepRandom(RECOMMEND_GREET_EXPAND_SETTLE_MS.min, RECOMMEND_GREET_EXPAND_SETTLE_MS.max);
                const before = await readRecommendList(frame);
                const targets = selectBatchGreetTargets(before, {
                    limit,
                    includeViewed: options.includeViewed === true,
                });
                if (targets.length === 0) {
                    return [jobLine, '没有符合条件的候选人（需可打招呼、无沟通记录）。'].join('\n');
                }
                const plan = targets.map((c, i) => `${i + 1}. ${c.name}｜${c.salary || '薪资未知'}｜${c.baseInfo || '信息未知'}`);
                if (!execute) {
                    return [
                        '批量打招呼（dry-run）',
                        jobLine,
                        `计划 ${targets.length} 人（上限 ${limit}）：`,
                        ...plan,
                        '',
                        '未点击任何按钮。确认后加 --execute 执行；执行时会重新核对每人状态。',
                    ].join('\n');
                }
                const done = [];
                let after = before;
                try {
                    for (const target of targets) {
                        const current = await readRecommendList(frame);
                        const hit = current.find((c) => c.geekId === target.geekId);
                        if (!hit) {
                            throw new Error(`候选人 ${target.name} 已不在当前列表`);
                        }
                        if (!hit.canGreet || hit.hasHistoryChat) {
                            throw new Error(`候选人 ${target.name} 状态已变化（不可打招呼或已有沟通）`);
                        }
                        await clickGreetById(frame, target.geekId);
                        await assertNoGreetPaywallPopup(page);
                        await sleepRandom(1500, 3000);
                        after = await readRecommendList(frame);
                        markGreetProduced(current, after);
                        const updated = after.find((c) => c.geekId === target.geekId);
                        if (updated && updated.canGreet && !updated.hasHistoryChat) {
                            throw new Error(`已点击 ${target.name}，但平台状态未确认（仍显示可打招呼且无沟通记录）`);
                        }
                        done.push(target);
                        await cleanupGreetModalIfPresent(page);
                        if (done.length < targets.length)
                            await sleepRandom(2000, 4000);
                    }
                }
                catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    throw new Error(`${message}；本批已确认点击 ${done.length} 人，停止且不重试。`, { cause: error });
                }
                return [
                    `批量打招呼完成：${done.length} 人`,
                    jobLine,
                    ...done.map((c, i) => `${i + 1}. ${c.name}｜${c.salary || '薪资未知'}｜${c.baseInfo || '信息未知'}`),
                    '',
                    '当前推荐列表：',
                    renderRecommendList(after),
                ].join('\n');
            }
            finally {
                await resumeHeight(page, savedViewport);
            }
        });
    }
    catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(`批量打招呼失败：${message}`, { cause: e });
    }
}
export async function greetOnPage(page, options) {
    const t = options.candidateTarget.trim();
    const kw = (options.jobKeyword ?? '').trim();
    const url = page.url();
    if (options.dryRun && !isBossChatSearchUrl(url)) {
        throw new Error(`--dry-run 仅支持搜索池 /web/chat/search；当前 URL：${url}。未点击任何按钮。`);
    }
    await closeBossModalIfPresent(page);
    if (isBossChatSearchUrl(url)) {
        return greetSearchPoolOnPage(page, {
            index: options.index,
            target: t || undefined,
            jobKeyword: kw || undefined,
            dryRun: options.dryRun === true,
        });
    }
    if (!t) {
        throw new Error('请提供打招呼目标（姓名）。');
    }
    if (isBossChatAiFormUrl(url)) {
        await ensureInDeepSearchPage(page);
        let jobLine = '';
        if (kw) {
            const label = await selectAiFormJob(page, kw);
            await ensureInDeepSearchPage(page);
            jobLine = `当前岗位：${label}`;
        }
        const greetResult = await clickGreetDeepSearch(page, t);
        await assertNoGreetPaywallPopup(page);
        await sleepRandom(380, 1000);
        const after = await readDeepSearchGeekList(page);
        await cleanupGreetModalIfPresent(page);
        const lines = [greetResult.message];
        if (jobLine) {
            lines.unshift(jobLine);
        }
        lines.push('', '当前深度搜索列表：', renderGeekListSection('深度搜索匹配结果', after));
        return lines.join('\n');
    }
    const frame = await assertRecommendPageReady(page, '打招呼');
    const selectedJob = await selectRecommendJob(frame, kw);
    const jobLine = selectedJob ? `当前岗位：${selectedJob}` : '当前岗位：默认';
    const savedViewport = await snapshotBossPageViewport(page);
    try {
        await setTempHeight(page, savedViewport, RECOMMEND_GREET_EXPAND_HEIGHT_PX);
        await sleepRandom(RECOMMEND_GREET_EXPAND_SETTLE_MS.min, RECOMMEND_GREET_EXPAND_SETTLE_MS.max);
        const before = await readRecommendList(frame);
        const greetResult = await clickGreet(frame, t);
        await assertNoGreetPaywallPopup(page);
        await sleepRandom(380, 1000);
        const after = await readRecommendList(frame);
        markGreetProduced(before, after);
        await cleanupGreetModalIfPresent(page);
        return [jobLine, greetResult.message, '', '当前推荐列表（来源分组）：', renderRecommendList(after)].join('\n');
    }
    finally {
        await resumeHeight(page, savedViewport);
    }
}
//# sourceMappingURL=greet.js.map