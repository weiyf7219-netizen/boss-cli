/**
 * 在线简历预览：须在「推荐」页、「深度搜索 aiform」页或「常规搜索」页且列表已加载；不自动跳转，否则报错。
 */
import { join } from 'node:path';
import { ONLINE_RESUME_IFRAME_WAIT_MAX_MS, snapshotBossPageViewport, withWindowVisible, } from '../browser/index.js';
import { withBossSessionPage } from '../common/boss_session_page.js';
import { closeBossPaywallPopupIfPresent, describeBossPaywallPopupIfPresent, waitForCResumeIframeOrPaywall, } from '../common/boss_paywall_popup.js';
import { captureCResumeIframeToFile, closeCResumePanel, safeResumeScreenshotFileBase, waitForVisibleCResumeIframeReady, } from '../common/c_resume_capture.js';
import { ensureAppDataLayout, RESUME_SCREENSHOTS_DIR } from '../config.js';
import { isResumeOcrEnabled, ocrResumePngToTextFile } from '../ocr/index.js';
import { ensureInDeepSearchPage, isBossChatAiFormUrl, openDeepSearchResumePreview, readAiFormSelectedJobLabel, } from './deep-search.js';
import { assertRecommendPageReadyForPreview, isBossChatRecommendUrl, openRecommendResumePreview, } from './recommend.js';
import { assertNormalSearchPageReadyForPreview, isBossChatSearchUrl, openNormalSearchResumePreview, readNormalSearchSelectedJobLabel, } from './normal-search.js';
const OPEN_DETAIL_MARKER_KEY = '__bossCliOpenDetail';
async function closeOpenDetail(page) {
    const closed = await closeCResumePanel(page);
    try {
        await page.evaluate(`(() => { delete window["${OPEN_DETAIL_MARKER_KEY}"]; })()`);
    }
    catch {
        /* 单测 page 夹具没有 evaluate */
    }
    return closed;
}
/** 读取搜索详情面板（.resume-simple-box）当前候选人 ID；读不到返回空串。 */
async function readOpenSearchDetailId(page) {
    try {
        const id = (await page.evaluate(`(() => {
      const visible = (el) => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        for (let node = el; node; node = node.parentElement) {
          const style = window.getComputedStyle(node);
          if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
        }
        return true;
      };
      const boxes = Array.from(document.querySelectorAll(".resume-simple-box")).filter(visible);
      if (boxes.length !== 1) return "";
      const component = boxes[0].__vue__;
      const id = component?.$props?.geekInfo?.encryptGeekId;
      const value = component?.$props?.alreadyInterested;
      if (typeof id !== "string" || !id) return "";
      if (value !== 0 && value !== 1) return "";
      const icon = boxes[0].querySelector(".like-icon-and-text > .like-icon");
      if (!(icon instanceof HTMLElement) || !visible(icon)) return "";
      return id;
    })()`));
        return typeof id === 'string' ? id : '';
    }
    catch {
        return '';
    }
}
export async function runPreview(options) {
    const target = options.candidateTarget.trim();
    const index = options.candidateIndex;
    const keepOpen = options.keepOpen === true;
    if (index !== undefined && (!Number.isSafeInteger(index) || index < 1)) {
        throw new Error('候选人序号必须是从 1 开始的整数。');
    }
    if (options.closeOnly) {
        if (target || index !== undefined || keepOpen) {
            throw new Error('--close 不能与姓名、--index 或 --keep-open 同时使用。');
        }
        return await withBossSessionPage(async (page) => {
            const closed = await closeOpenDetail(page);
            if (!closed)
                throw new Error('在线简历弹层未能确认关净。');
            return '已关闭当前在线简历弹层。';
        });
    }
    if (!target && index === undefined) {
        throw new Error('请提供候选人姓名、--index <序号> 或 --close。');
    }
    try {
        return await withBossSessionPage((page) => withWindowVisible(page, async () => {
            if (!await closeOpenDetail(page)) {
                throw new Error('已有在线简历弹层未确认关净；未打开新详情。');
            }
            const openCandidate = async () => {
                const url = page.url();
                if (isBossChatAiFormUrl(url)) {
                    if (index !== undefined) {
                        throw new Error('旧深度搜索页不支持 --index；未导航或点击。');
                    }
                    await ensureInDeepSearchPage(page);
                    const label = await readAiFormSelectedJobLabel(page);
                    const savedOriginal = await snapshotBossPageViewport(page);
                    const opened = await openDeepSearchResumePreview(page, target);
                    if (!opened)
                        throw new Error('未在列表中找到该候选人，或点击未能打开简历预览。');
                    return { source: 'deep', jobLine: `当前岗位：${label}`, savedOriginal, selected: { name: target } };
                }
                if (isBossChatRecommendUrl(url)) {
                    const frame = await assertRecommendPageReadyForPreview(page);
                    const savedOriginal = await snapshotBossPageViewport(page);
                    const selected = await openRecommendResumePreview(frame, target, index);
                    return { source: 'recommend', jobLine: '当前岗位：当前推荐列表', savedOriginal, selected };
                }
                if (isBossChatSearchUrl(url)) {
                    const frame = await assertNormalSearchPageReadyForPreview(page);
                    const label = await readNormalSearchSelectedJobLabel(frame);
                    const savedOriginal = await snapshotBossPageViewport(page);
                    const selected = await openNormalSearchResumePreview(frame, target, index);
                    return { source: 'search', jobLine: `当前岗位：${label}`, savedOriginal, selected };
                }
                throw new Error('当前不在推荐列表页、深度搜索页或常规搜索页，无法预览候选人。');
            };
            // 空壳（只有水印/正文未绘制）时重试一次：把窗口拉到前台再等一会，
            // 规避窗口被遮挡 / 后台节流导致的 canvas 不重绘（启动参数已关掉原生遮挡判定）。
            const MAX_ATTEMPTS = 2;
            let jobLine = '';
            let targetLabel = '';
            let absPath = '';
            let sourceKind = 'search';
            let openedInfo = { name: target };
            let capture = null;
            for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
                const opened = await openCandidate();
                const { savedOriginal, selected } = opened;
                sourceKind = opened.source;
                openedInfo = selected;
                jobLine = opened.jobLine;
                targetLabel = selected.index === undefined ? selected.name : `#${selected.index} ${selected.name}`;
                const outcome = await waitForCResumeIframeOrPaywall(page, ONLINE_RESUME_IFRAME_WAIT_MAX_MS);
                if (outcome !== 'iframe') {
                    const paywall = await describeBossPaywallPopupIfPresent(page);
                    await closeBossPaywallPopupIfPresent(page);
                    if (paywall) {
                        throw new Error(paywall);
                    }
                    throw new Error('点击后未出现在线简历 iframe（c-resume）。');
                }
                const ready = await waitForVisibleCResumeIframeReady(page);
                if (!ready) {
                    throw new Error('在线简历 iframe 已出现，但内容未在预期时间内渲染完成。');
                }
                ensureAppDataLayout();
                const fileName = `preview-${safeResumeScreenshotFileBase(targetLabel)}-${Date.now()}.png`;
                absPath = join(RESUME_SCREENSHOTS_DIR, fileName);
                capture = await captureCResumeIframeToFile(page, savedOriginal, absPath, { closePanel: !keepOpen });
                if (capture.ok) {
                    break;
                }
                if (capture.blankShell && attempt < MAX_ATTEMPTS) {
                    await closeCResumePanel(page);
                    try {
                        await page.bringToFront();
                    }
                    catch {
                        /* 拉前台失败不阻塞重试 */
                    }
                    await new Promise((resolve) => setTimeout(resolve, 1500));
                    continue;
                }
                await closeCResumePanel(page);
                throw new Error(capture.detail ?? '在线简历 iframe 截图失败。');
            }
            const finalCapture = capture;
            const head = [jobLine, `目标：${targetLabel}`, `简历预览截图：${absPath}`, ''];
            if (finalCapture.detail) {
                head.push(`⚠️ ${finalCapture.detail}`, '');
            }
            if (keepOpen) {
                if (sourceKind === 'search') {
                    const detailId = await readOpenSearchDetailId(page);
                    if (detailId) {
                        const marker = {
                            source: 'search',
                            name: openedInfo.name,
                            index: openedInfo.index ?? 0,
                            encryptGeekId: detailId,
                            createdAt: Date.now(),
                        };
                        await page.evaluate(`(() => { window["${OPEN_DETAIL_MARKER_KEY}"] = ${JSON.stringify(marker)}; })()`);
                        head.push('详情弹层保持打开：初筛合格可直接执行 boss favorite <姓名>（可带 --index）完成收藏；不需要时执行 boss preview --close 关闭。', '');
                    }
                    else {
                        head.push('详情弹层保持打开，但未识别到搜索详情面板；favorite 无法复用，请执行 boss preview --close 关闭。', '');
                    }
                }
                else {
                    head.push('详情弹层保持打开；当前列表类型不支持 favorite 复用，请执行 boss preview --close 关闭。', '');
                }
            }
            if (!isResumeOcrEnabled()) {
                return head.join('\n').trimEnd();
            }
            try {
                const ocr = await ocrResumePngToTextFile(absPath);
                return [
                    ...head,
                    '在线简历 OCR 正文：',
                    '',
                    ocr.text,
                ].join('\n');
            }
            catch (e) {
                const msg = e instanceof Error ? e.message : String(e);
                throw new Error(`简历预览截图已保存：${absPath}\n但 OCR 失败：${msg}`, { cause: e });
            }
        }));
    }
    catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        throw new Error(`简历预览失败：${message}`, { cause: e });
    }
}
//# sourceMappingURL=preview.js.map