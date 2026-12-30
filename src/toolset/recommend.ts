import { randomUUID } from 'node:crypto';
import { TimeoutError } from 'puppeteer-core';
import type { Frame, Page } from 'puppeteer-core';
import {
  JOB_SEARCH_ACTION_GAP_MS,
  JOB_SELECT_ACTION_GAP_MS,
  RESUME_PREVIEW_OPEN_GAP_MS,
  sleepRandom,
} from '../browser/index.js';
import { withBossSessionPage } from '../common/boss_session_page.js';
import { ensurePage } from '../common/ensure_page.js';
import type { EnvelopeMeta } from '../contract/envelope.js';

export type RecommendCommandData = {
  kind: 'recommend-list';
  job: string | null;
  count: number;
  total: number;
  filtered: boolean;
  notes: string[];
  candidates: Array<RecommendCandidate & { platform: 'boss' }>;
};

export type RecommendCommandResult = {
  text: string;
  data: RecommendCommandData;
  meta: EnvelopeMeta;
};

const BOSS_CHAT_RECOMMEND_URL = 'https://www.zhipin.com/web/chat/recommend';

export type RecommendCandidate = {
  index: number;
  geekId: string;
  name: string;
  salary: string;
  baseInfo: string;
  expect: string;
  experience: string;
  advantage: string;
  highlights: string[];
  canGreet: boolean;
  hasHistoryChat: boolean;
  hasViewed: boolean;
};
/** 会话内记录：通过 greet 新出现的推荐卡片（以 geekId 识别） */
const sessionGreetProducedGeekIds = new Set<string>();

const RECOMMEND_CARD_ROOT_SELECTOR = '.candidate-card-wrap:not(.anonymous-geek-guide-card)';
const RECOMMEND_SNAPSHOT_MAX_AGE_MS = 15 * 60 * 1000;
const RECOMMEND_SCROLL_TIMEOUT_MS = 90_000;
const RECOMMEND_SCROLL_SETTLE_MS = { min: 800, max: 1500 } as const;

export type RecommendListOptions = {
  /** 滚动加载到平台“没有更多” */
  all?: boolean;
  /** 最多输出多少名候选人；同时作为滚动加载的目标条数 */
  limit?: number;
  /** 只保留当前可打招呼的人 */
  greetable?: boolean;
  /** 只保留未看过的人 */
  unviewed?: boolean;
  /** 只保留没有同事沟通记录的人 */
  noHistory?: boolean;
  /** 平台筛选：学历（如 本科及以上 / 本科,硕士 / 不限） */
  degree?: string;
  /** 平台筛选：经验（如 3年及以上 / 3-5年 / 不限） */
  exp?: string;
  /** 平台筛选：年龄（如 40岁及以下 / 20-35 / 不限） */
  age?: string;
  /** 平台筛选：活跃度（如 本月活跃 / 近30日活跃） */
  active?: string;
  /** 平台筛选：性别（不限 / 男 / 女） */
  gender?: string;
  /** 平台筛选：薪资待遇（固定档位：3K以下 / 3-5K / 5-10K / 10-20K / 20-50K / 50K以上） */
  salary?: string;
  /** 平台筛选：近期没有看过=近14天没有（--hide-viewed-14d） */
  viewed14d?: boolean;
};

export type RecommendFilterSelection = {
  degree: string[];
  experience: string[];
  age: [number, number] | null;
  active: string | null;
  gender: string | null;
  salary: string | null;
  viewed14d: boolean;
  hasAny: boolean;
};

const RECOMMEND_DEGREE_LABELS = [
  '初中及以下', '中专/中技', '高中', '大专', '本科', '硕士', '博士',
] as const;
const RECOMMEND_EXPERIENCE_LABELS = [
  '在校/应届', '26年毕业', '27年毕业', '27年后毕业',
  '1年以内', '1-3年', '3-5年', '5-10年', '10年以上',
] as const;
const RECOMMEND_EXPERIENCE_RANGES: Array<{ label: string; min: number; max: number }> = [
  { label: '1年以内', min: 0, max: 1 },
  { label: '1-3年', min: 1, max: 3 },
  { label: '3-5年', min: 3, max: 5 },
  { label: '5-10年', min: 5, max: 10 },
  { label: '10年以上', min: 10, max: Number.POSITIVE_INFINITY },
];
const RECOMMEND_ACTIVE_LABELS = ['刚刚活跃', '今日活跃', '3日内活跃', '本周活跃', '本月活跃'] as const;
const RECOMMEND_AGE_MIN = 16;
const RECOMMEND_AGE_UNLIMITED = 61;
const RECOMMEND_DEGREE_AT_LEAST: Record<string, string[]> = {
  '大专及以上': ['大专', '本科', '硕士', '博士'],
  '大专以上': ['大专', '本科', '硕士', '博士'],
  '本科及以上': ['本科', '硕士', '博士'],
  '本科以上': ['本科', '硕士', '博士'],
  '硕士及以上': ['硕士', '博士'],
  '硕士以上': ['硕士', '博士'],
  '博士及以上': ['博士'],
  '博士以上': ['博士'],
};
const RECOMMEND_ACTIVE_ALIASES: Record<string, string> = {
  '近30日活跃': '本月活跃',
  '近30天活跃': '本月活跃',
  '30天内活跃': '本月活跃',
  '30天活跃': '本月活跃',
  '30日内活跃': '本月活跃',
  '近一个月活跃': '本月活跃',
  '近一个月内活跃': '本月活跃',
  '近1个月活跃': '本月活跃',
  '近7日活跃': '本周活跃',
  '近7天活跃': '本周活跃',
  '7天内活跃': '本周活跃',
  '近一周活跃': '本周活跃',
  '一周内活跃': '本周活跃',
  '近3日活跃': '3日内活跃',
  '近3天活跃': '3日内活跃',
  '3天内活跃': '3日内活跃',
  '今日': '今日活跃',
  '今天活跃': '今日活跃',
  '刚刚': '刚刚活跃',
};

function splitRecommendFilterTokens(raw?: string): string[] {
  return String(raw ?? '')
    .split(/[,，]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeRecommendDegreeFilter(raw?: string): string[] {
  const tokens = splitRecommendFilterTokens(raw);
  if (tokens.length === 0) return [];
  const out: string[] = [];
  for (const token of tokens) {
    if (token === '不限' || (RECOMMEND_DEGREE_LABELS as readonly string[]).includes(token)) {
      out.push(token);
      continue;
    }
    const expanded = RECOMMEND_DEGREE_AT_LEAST[token];
    if (!expanded) {
      throw new Error(
        `BOSS 推荐学历筛选不支持「${token}」。可选：不限｜${RECOMMEND_DEGREE_LABELS.join('｜')}（也支持 大专及以上 / 本科及以上 / 硕士及以上）`,
      );
    }
    out.push(...expanded);
  }
  const unique = [...new Set(out)];
  return unique.includes('不限') && unique.length > 1 ? unique.filter((v) => v !== '不限') : unique;
}

export function normalizeRecommendExperienceFilter(raw?: string): string[] {
  const tokens = splitRecommendFilterTokens(raw);
  if (tokens.length === 0) return [];
  const out: string[] = [];
  for (const token of tokens) {
    if (token === '不限' || (RECOMMEND_EXPERIENCE_LABELS as readonly string[]).includes(token)) {
      out.push(token);
      continue;
    }
    if (token === '应届' || token === '在校') {
      out.push('在校/应届');
      continue;
    }
    const atLeast = token.match(/^(\d+)\s*年?\s*(?:及以上|以上|\+)$/);
    if (atLeast) {
      const years = Number(atLeast[1]);
      const picked = RECOMMEND_EXPERIENCE_RANGES.filter((r) => r.min >= years).map((r) => r.label);
      if (!picked.length) {
        throw new Error(`BOSS 推荐经验筛选不支持「${token}」。可选：不限｜${RECOMMEND_EXPERIENCE_LABELS.join('｜')}`);
      }
      out.push(...picked);
      continue;
    }
    const atMost = token.match(/^(\d+)\s*年?\s*(?:及以下|以下|以内)$/);
    if (atMost) {
      const years = Number(atMost[1]);
      const picked = RECOMMEND_EXPERIENCE_RANGES.filter((r) => r.max <= years).map((r) => r.label);
      if (!picked.length) {
        throw new Error(`BOSS 推荐经验筛选不支持「${token}」。可选：不限｜${RECOMMEND_EXPERIENCE_LABELS.join('｜')}`);
      }
      out.push(...picked);
      continue;
    }
    throw new Error(
      `BOSS 推荐经验筛选不支持「${token}」。可选：不限｜${RECOMMEND_EXPERIENCE_LABELS.join('｜')}（也支持 3年及以上 / 3年以下）`,
    );
  }
  const unique = [...new Set(out)];
  return unique.includes('不限') && unique.length > 1 ? unique.filter((v) => v !== '不限') : unique;
}

export function normalizeRecommendAgeFilter(raw?: string): [number, number] | null {
  const token = String(raw ?? '').trim();
  if (!token) return null;
  if (token === '不限') return [RECOMMEND_AGE_MIN, RECOMMEND_AGE_UNLIMITED];
  const range = token.match(/^(\d{2})\s*岁?\s*[-－~～至到]\s*(\d{2})\s*岁?$/);
  const atMost = token.match(/^(\d{2})\s*岁?\s*(?:及以下|以下|以内)$/);
  const atLeast = token.match(/^(\d{2})\s*岁?\s*(?:及以上|以上|\+)$/);
  let min: number;
  let max: number;
  if (range) {
    min = Number(range[1]);
    max = Number(range[2]);
  } else if (atMost) {
    min = RECOMMEND_AGE_MIN;
    max = Number(atMost[1]);
  } else if (atLeast) {
    min = Number(atLeast[1]);
    max = RECOMMEND_AGE_UNLIMITED;
  } else if (/^\d{2}$/.test(token)) {
    min = RECOMMEND_AGE_MIN;
    max = Number(token);
  } else {
    throw new Error(`BOSS 推荐年龄筛选不支持「${token}」。示例：40岁及以下 / 20-35 / 40岁以上 / 不限`);
  }
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < RECOMMEND_AGE_MIN || max > RECOMMEND_AGE_UNLIMITED || min > max) {
    throw new Error(`BOSS 推荐年龄筛选范围无效：「${token}」（允许 ${RECOMMEND_AGE_MIN}-${RECOMMEND_AGE_UNLIMITED}，其中 ${RECOMMEND_AGE_UNLIMITED} 表示不限）`);
  }
  return [min, max];
}

export function normalizeRecommendActiveFilter(raw?: string): string | null {
  const token = String(raw ?? '').trim();
  if (!token) return null;
  const normalized = RECOMMEND_ACTIVE_ALIASES[token] ?? token;
  if (normalized === '不限' || (RECOMMEND_ACTIVE_LABELS as readonly string[]).includes(normalized)) {
    return normalized;
  }
  throw new Error(
    `BOSS 推荐活跃度筛选不支持「${token}」。可选：不限｜${RECOMMEND_ACTIVE_LABELS.join('｜')}（也支持 近30日活跃→本月活跃）`,
  );
}

const RECOMMEND_GENDER_LABELS = ['男', '女'] as const;

/** 推荐页「性别」选单：不限 / 男 / 女；不限返回 null。 */
export function normalizeRecommendGenderFilter(raw?: string): string | null {
  const token = String(raw ?? '').trim();
  if (!token) return null;
  const compact = token.replace(/\s+/g, '');
  const aliases: Record<string, string> = { 不限: '不限', 男: '男', 男性: '男', 女: '女', 女性: '女' };
  const normalized = aliases[compact];
  if (!normalized) {
    throw new Error(`BOSS 推荐性别筛选不支持「${token}」。可选：不限｜${RECOMMEND_GENDER_LABELS.join('｜')}`);
  }
  return normalized === '不限' ? null : normalized;
}

const RECOMMEND_SALARY_LABELS = ['3K以下', '3-5K', '5-10K', '10-20K', '20-50K', '50K以上'] as const;

/** 推荐页「薪资待遇[单选]」：只接受平台固定档位文案；无法精确匹配直接报错列出可选值。 */
export function normalizeRecommendSalaryFilter(raw?: string): string | null {
  const token = String(raw ?? '').trim();
  if (!token) return null;
  const compact = token.replace(/\s+/g, '').replace(/[－–—]/g, '-').replace(/k/gi, 'K');
  if (compact === '不限') return null;
  if ((RECOMMEND_SALARY_LABELS as readonly string[]).includes(compact)) return compact;
  throw new Error(
    `BOSS 推荐薪资待遇筛选不支持「${token}」。可选：不限｜${RECOMMEND_SALARY_LABELS.join('｜')}`,
  );
}

export function buildRecommendFilterSelection(options: RecommendListOptions): RecommendFilterSelection {
  const degree = normalizeRecommendDegreeFilter(options.degree);
  const experience = normalizeRecommendExperienceFilter(options.exp);
  const age = normalizeRecommendAgeFilter(options.age);
  const active = normalizeRecommendActiveFilter(options.active);
  const gender = normalizeRecommendGenderFilter(options.gender);
  const salary = normalizeRecommendSalaryFilter(options.salary);
  const viewed14d = Boolean(options.viewed14d);
  return {
    degree,
    experience,
    age,
    active,
    gender,
    salary,
    viewed14d,
    hasAny: degree.length > 0 || experience.length > 0 || age !== null || active !== null || gender !== null || salary !== null || viewed14d,
  };
}

function recommendFilterNotes(selection: RecommendFilterSelection): string[] {
  const notes: string[] = [];
  if (selection.degree.length) notes.push(`学历=${selection.degree.join('/')}`);
  if (selection.experience.length) notes.push(`经验=${selection.experience.join('/')}`);
  if (selection.age) notes.push(`年龄=${selection.age[0]}-${selection.age[1] === RECOMMEND_AGE_UNLIMITED ? '不限' : selection.age[1]}`);
  if (selection.active) notes.push(`活跃度=${selection.active}`);
  if (selection.gender) notes.push(`性别=${selection.gender}`);
  if (selection.salary) notes.push(`薪资待遇=${selection.salary}`);
  if (selection.viewed14d) notes.push('近期没有看过=近14天没有');
  return notes;
}

async function readRecommendOptionState(frame: Frame, itemName: string): Promise<string[]> {
  return (await frame.evaluate(`(() => {
    const norm = (v) => (v ?? '').replace(/\\s+/g, ' ').trim();
    const panel = document.querySelector('.filter-panel');
    if (!panel) throw new Error('BOSS 推荐筛选面板未打开');
    const item = Array.from(panel.querySelectorAll('.filter-item'))
      .find((it) => norm(it.querySelector('.name')?.textContent || '') === ${JSON.stringify(itemName)});
    if (!item) throw new Error(${JSON.stringify(`未找到 BOSS 推荐筛选项「${itemName}」`)});
    return Array.from(item.querySelectorAll('.options .option.active, .default.option.active'))
      .map((el) => norm(el.textContent || ''));
  })()`)) as string[];
}

async function clickRecommendOption(frame: Frame, itemName: string, optionText: string): Promise<boolean> {
  const result = (await frame.evaluate(`(() => {
    const norm = (v) => (v ?? '').replace(/\\s+/g, ' ').trim();
    const panel = document.querySelector('.filter-panel');
    if (!panel) return { ok: false, reason: 'no_panel' };
    const item = Array.from(panel.querySelectorAll('.filter-item'))
      .find((it) => norm(it.querySelector('.name')?.textContent || '') === ${JSON.stringify(itemName)});
    if (!item) return { ok: false, reason: 'no_item' };
    const options = Array.from(item.querySelectorAll('.options .option, .default.option'));
    const target = options.find((el) => norm(el.textContent || '') === ${JSON.stringify(optionText)});
    if (!(target instanceof HTMLElement)) {
      return { ok: false, reason: 'no_option', options: options.map((el) => norm(el.textContent || '')) };
    }
    const active = target.classList.contains('active');
    if (!active) {
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
      target.click();
    }
    return { ok: true, wasActive: active };
  })()`)) as { ok: boolean; wasActive?: boolean; reason?: string; options?: string[] };
  if (!result.ok) {
    if (result.reason === 'no_option') {
      throw new Error(`BOSS 推荐筛选「${itemName}」没有「${optionText}」这一项。可选：${(result.options ?? []).join('｜')}`);
    }
    throw new Error(`未找到 BOSS 推荐筛选项「${itemName}」`);
  }
  return Boolean(result.wasActive);
}

async function selectRecommendOptions(frame: Frame, itemName: string, desired: string[]): Promise<void> {
  const wanted = [...new Set(desired)];
  if (wanted.length === 0) return;
  const selectable = wanted.filter((v) => v !== '不限');
  if (selectable.length === 0) return;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const active = await readRecommendOptionState(frame, itemName);
    const missing = selectable.filter((v) => !active.includes(v));
    if (missing.length === 0) return;
    for (const optionText of missing) {
      const wasActive = await clickRecommendOption(frame, itemName, optionText);
      if (!wasActive) await sleepRandom(240, 420);
    }
  }
  const finalActive = await readRecommendOptionState(frame, itemName);
  const missing = selectable.filter((v) => !finalActive.includes(v));
  if (missing.length > 0) {
    throw new Error(`BOSS 推荐筛选「${itemName}」未生效：缺少 ${missing.join('、')}（当前：${finalActive.join('、') || '无'}）`);
  }
}

async function setRecommendAgeRange(frame: Frame, range: [number, number]): Promise<void> {
  const set = (await frame.evaluate(`(() => {
    const slider = document.querySelector('.filter-panel .filter-item.age .vue-slider');
    const vm = slider?.__vue__;
    if (!vm || typeof vm.setValue !== 'function') return { ok: false };
    vm.setValue(${JSON.stringify(range)});
    return { ok: true };
  })()`)) as { ok: boolean };
  if (!set.ok) throw new Error('未找到 BOSS 推荐年龄滑块');
  for (let i = 0; i < 20; i += 1) {
    const got = (await frame.evaluate(`(() => {
      const slider = document.querySelector('.filter-panel .filter-item.age .vue-slider');
      return slider?.__vue__?.$props?.value ?? null;
    })()`)) as unknown;
    if (Array.isArray(got) && got[0] === range[0] && got[1] === range[1]) return;
    await sleepRandom(100, 160);
  }
  throw new Error(`BOSS 推荐年龄筛选未生效（期望 ${range[0]}-${range[1]}）`);
}

async function openRecommendFilterPanel(frame: Frame): Promise<void> {
  await frame.evaluate(`(() => {
    const isVisible = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    if (isVisible(document.querySelector('.filter-panel'))) return true;
    const trigger = document.querySelector('.recommend-filter .filter-label-wrap')
      || document.querySelector('.recommend-filter');
    if (!(trigger instanceof HTMLElement)) throw new Error('未找到 BOSS 推荐筛选入口（.recommend-filter）');
    trigger.scrollIntoView({ block: 'center' });
    trigger.click();
    return true;
  })()`);
  await frame.waitForFunction(
    `(() => {
      const p = document.querySelector('.filter-panel');
      if (!(p instanceof HTMLElement)) return false;
      const r = p.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })()`,
    { timeout: 15_000, polling: 150 },
  );
  await sleepRandom(250, 400);
  const promptVisible = (await frame.evaluate(`(() => {
    const p = document.querySelector('.filter-panel .recover-last-change-params');
    if (!(p instanceof HTMLElement)) return false;
    const r = p.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  })()`)) as boolean;
  if (promptVisible) {
    const cancelled = (await frame.evaluate(`(() => {
      const p = document.querySelector('.filter-panel .recover-last-change-params');
      const c = p?.querySelector('.cancel');
      if (!(c instanceof HTMLElement)) return false;
      c.click();
      return true;
    })()`)) as boolean;
    if (!cancelled) throw new Error('未找到「是否应用上次的筛选条件」的取消按钮');
    await frame.waitForFunction(
      `(() => {
        const p = document.querySelector('.filter-panel .recover-last-change-params');
        if (!(p instanceof HTMLElement)) return true;
        const r = p.getBoundingClientRect();
        return r.width <= 0 || r.height <= 0;
      })()`,
      { timeout: 5_000, polling: 100 },
    ).catch(() => {});
    await sleepRandom(180, 260);
  }
  const cleared = (await frame.evaluate(`(() => {
    const panel = document.querySelector('.filter-panel');
    if (!panel) return false;
    const buttons = Array.from(panel.querySelectorAll('.btn.btn-outline.default'));
    const btn = buttons.find((el) => (el.textContent || '').replace(/\\s+/g, '').trim() === '清除');
    if (!(btn instanceof HTMLElement)) return false;
    btn.click();
    return true;
  })()`)) as boolean;
  if (!cleared) throw new Error('未找到 BOSS 推荐筛选面板的「清除」按钮');
  await sleepRandom(300, 450);
}

async function applyRecommendFilters(frame: Frame, selection: RecommendFilterSelection): Promise<void> {
  if (!selection.hasAny) return;
  await openRecommendFilterPanel(frame);
  if (selection.age) await setRecommendAgeRange(frame, selection.age);
  if (selection.degree.length) await selectRecommendOptions(frame, '学历要求', selection.degree);
  if (selection.experience.length) await selectRecommendOptions(frame, '经验要求', selection.experience);
  if (selection.active) await selectRecommendOptions(frame, '活跃度[单选]', [selection.active]);
  if (selection.gender) await selectRecommendOptions(frame, '性别', [selection.gender]);
  if (selection.salary) await selectRecommendOptions(frame, '薪资待遇[单选]', [selection.salary]);
  if (selection.viewed14d) await selectRecommendOptions(frame, '近期没有看过', ['近14天没有']);
  const confirmed = (await frame.evaluate(`(() => {
    const panel = document.querySelector('.filter-panel');
    if (!panel) return false;
    const buttons = Array.from(panel.querySelectorAll('.btn'));
    const btn = buttons.find((el) => (el.textContent || '').replace(/\\s+/g, '').trim() === '确定');
    if (!(btn instanceof HTMLElement)) return false;
    btn.click();
    return true;
  })()`)) as boolean;
  if (!confirmed) throw new Error('未找到 BOSS 推荐筛选面板的「确定」按钮');
  await frame.waitForFunction(
    `(() => {
      const p = document.querySelector('.filter-panel');
      if (!(p instanceof HTMLElement)) return true;
      const r = p.getBoundingClientRect();
      return r.width <= 0 || r.height <= 0;
    })()`,
    { timeout: 10_000, polling: 100 },
  );
  await sleepRandom(800, 1100);
  await ensureRecommendFrameReady(frame);
}

export type CandidateListSource = 'recommend' | 'favorites';
export type CandidateListSelection = {
  source: CandidateListSource;
  snapshotId: string;
  index: number;
  name: string;
  geekId: string;
};

const CANDIDATE_LISTS = {
  recommend: {
    label: '推荐', command: 'recommend', path: '/web/chat/recommend',
    frame: 'recommendFrame', framePath: '/web/frame/recommend', snapshot: '__bossCliRecommendSnapshot',
    root: RECOMMEND_CARD_ROOT_SELECTOR,
  },
  favorites: {
    label: '收藏', command: 'favorite --list', path: '/web/chat/interaction',
    frame: 'interactionFrame', framePath: '/web/frame/recommend/interaction', snapshot: '__bossCliFavoriteSnapshot',
    root: '.candidate-card-wrap',
  },
} as const;

const CANDIDATE_COMPONENT_SCRIPT = `
  const candidateComponent = card => {
    const root = card.__vue__;
    const owners = [root, ...(root?.$children ?? [])].filter(component =>
      component?.$options?.name === "RecommendCandidateCard" && component.$el === card);
    if (owners.length > 1) throw new Error("候选卡片对应多个身份组件；停止操作。");
    return owners[0] ?? null;
  };
  const candidateId = card => {
    const id = candidateComponent(card)?.$props?.geekInfo?.encryptGeekId;
    return typeof id === "string" ? id.trim() : "";
  };
`;

export const FAVORITE_LIST_STATE_SCRIPT = `(() => {
  ${CANDIDATE_COMPONENT_SCRIPT}
  const topWindow = window.top;
  if (topWindow.location.origin !== "https://www.zhipin.com" || topWindow.location.pathname.replace(/\\/+$/, "") !== "/web/chat/interaction") throw new Error("主页面已离开收藏入口；停止读取。");
  const visible = el => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    for (let node = el; node; node = node.parentElement) {
      const style = topWindow.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    }
    return true;
  };
  const frames = Array.from(topWindow.document.querySelectorAll('iframe[name="interactionFrame"]')).filter(visible);
  if (frames.length !== 1 || frames[0].contentDocument !== document) throw new Error("当前收藏 frame 绑定已变化；停止读取。");
  if (!document.querySelector('li.tab-item[title="收藏牛人"].curr')) return { ready: false };
  const view = document.querySelector(".list-wrap.card-list-wrap")?.__vue__?.$props;
  const pageList = document.querySelector(".card-list")?.__vue__?.$props?.pageList;
  if (!view || !Array.isArray(pageList)) return { ready: false };
  if (view.error !== false) throw new Error("平台收藏列表加载出错；未读取成功。");
  if (view.loading !== false) return { ready: false };
  if (typeof view.finished !== "boolean") throw new Error("无法识别收藏列表加载状态。");
  const cards = Array.from(document.querySelectorAll(".candidate-card-wrap"));
  const components = cards.map(candidateComponent);
  if (components.some(component => !component) || cards.some(card => !candidateId(card))) return { ready: false };
  if (components.some(component => component.$props.status !== 9)) throw new Error("当前列表并非收藏牛人；停止操作。");
  if (cards.length !== pageList.length) return { ready: false };
  if (cards.length === 0 && !view.finished) return { ready: false };
  return {
    ready: true, finished: view.finished,
    signature: JSON.stringify([view.finished, cards.map(card => [candidateId(card), card.textContent])]),
  };
})()`;

function candidateReaderScript(source: CandidateListSource): string {
  const list = CANDIDATE_LISTS[source];
  return `
  ${CANDIDATE_COMPONENT_SCRIPT}
  const norm = (v) => (v ?? "").replace(/\\s+/g, " ").trim();
  const readIdentity = item => {
    const geekId = candidateId(item);
    if (!geekId) throw new Error(${JSON.stringify(`${list.label}候选人缺少可核对平台标识；停止操作。`)});
    const timeline = selector => Array.from(item.querySelectorAll(selector)).map(row => {
      const time = Array.from(row.querySelectorAll(".join-text-wrap.time span")).map(el => norm(el.textContent)).filter(Boolean).join("-");
      const content = Array.from(row.querySelectorAll(".join-text-wrap.content span")).map(el => norm(el.textContent)).filter(Boolean).join(" · ");
      return [time, content].filter(Boolean).join(" ");
    }).filter(Boolean).join("；");
    const work = timeline(".work-exps .timeline-item");
    const education = timeline(".edu-exps .timeline-item");
    return {
      geekId,
      name: norm(item.querySelector(".name-wrap .name")?.textContent) || norm(item.querySelector(".name")?.textContent),
      salary: norm(item.querySelector(".salary-wrap span")?.textContent),
      baseInfo: Array.from(item.querySelectorAll(".base-info span")).map(el => norm(el.textContent)).filter(Boolean).join(" / "),
      expect: norm(item.querySelector(".expect-wrap .content")?.textContent) || norm(item.querySelector(".expect-wrap .join-text-wrap")?.textContent),
      experience: [work ? "工作: " + work : "", education ? "教育: " + education : ""].filter(Boolean).join(" | "),
      advantage: norm(item.querySelector(".geek-desc .content")?.textContent),
      highlights: [
        ...Array.from(item.querySelectorAll(".operate .labels .label")),
        ...Array.from(item.querySelectorAll(".tags-wrap .tag-item")),
      ].map(el => norm(el.textContent)).filter(Boolean),
    };
  };
`;
}

function candidateSnapshotScript(source: CandidateListSource, validateList = true): string {
  const list = CANDIDATE_LISTS[source];
  return `
    ${candidateReaderScript(source)}
    const snapshot = window[${JSON.stringify(list.snapshot)}];
    if (!snapshot || typeof snapshot.id !== "string" || !snapshot.id) throw new Error(${JSON.stringify(`缺少${list.label}列表快照或快照标识；请先执行 boss ${list.command}。`)});
    if (Date.now() - snapshot.createdAt > ${RECOMMEND_SNAPSHOT_MAX_AGE_MS}) throw new Error(${JSON.stringify(`${list.label}列表快照已超过 15 分钟；请重新执行 boss ${list.command}。`)});
    const currentJob = norm(document.querySelector(".job-selecter-wrap .ui-dropmenu-label")?.textContent);
    if (currentJob !== snapshot.job) throw new Error(${JSON.stringify(`${list.label}岗位已变化；请重新执行 boss ${list.command}。`)});
    ${source === 'favorites' ? `
      if (!document.querySelector('li.tab-item[title="收藏牛人"].curr')) throw new Error("当前已离开收藏牛人标签；请重新执行 boss favorite --list。");
      ${validateList ? `
        const state = ${FAVORITE_LIST_STATE_SCRIPT};
        if (!state.ready) throw new Error("收藏列表尚未就绪；停止操作。");
      ` : ''}
    ` : ''}
    const cards = Array.from(document.querySelectorAll(${JSON.stringify(list.root)}));
    ${validateList ? `
      if (cards.length !== snapshot.cards.length || cards.some((card, index) =>
        card !== snapshot.cards[index] || JSON.stringify(readIdentity(card)) !== snapshot.fingerprints[index])) {
        throw new Error(${JSON.stringify(`${list.label}列表与快照身份、资料或顺序不一致；请重新执行 boss ${list.command}。`)});
      }
    ` : ''}
  `;
}

export function validatedCandidateListSelectionScript(selection: CandidateListSelection, validateList = true): string {
  const list = CANDIDATE_LISTS[selection.source];
  return `
    const topWindow = window.top;
    if (topWindow.location.origin !== "https://www.zhipin.com" || topWindow.location.pathname.replace(/\\/+$/, "") !== ${JSON.stringify(list.path)}) {
      throw new Error("主页面已离开原候选列表；停止操作。");
    }
    const frames = Array.from(topWindow.document.querySelectorAll(${JSON.stringify(`iframe[name="${list.frame}"]`)})).filter(el => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      for (let node = el; node; node = node.parentElement) {
        const style = topWindow.getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      }
      return true;
    });
    if (frames.length !== 1) throw new Error("当前可见候选列表 frame 绑定已变化；停止操作。");
    const listDocument = frames[0].contentDocument;
    if (!listDocument || (window !== topWindow && listDocument !== document)) throw new Error("候选列表 frame 与原目标失去绑定；停止操作。");
    (() => {
      const document = listDocument;
      const window = listDocument.defaultView;
      ${candidateSnapshotScript(selection.source, validateList)}
      if (snapshot.id !== ${JSON.stringify(selection.snapshotId)}) throw new Error("候选列表快照已更换；停止操作。");
      ${validateList ? `
        const picked = snapshot.cards[${selection.index - 1}];
        const identity = picked && readIdentity(picked);
        if (!identity || identity.name !== ${JSON.stringify(selection.name)} || identity.geekId !== ${JSON.stringify(selection.geekId)}) throw new Error("候选人身份已变化；停止操作。");
      ` : ''}
    })();
    const expectedId = ${JSON.stringify(selection.geekId)};
  `;
}

export function isBossChatRecommendUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!u.hostname.includes('zhipin.com')) {
      return false;
    }
    const p = u.pathname.replace(/\/+$/, '') || '/';
    return p === '/web/chat/recommend';
  } catch {
    return false;
  }
}

export async function getCandidateListFrame(page: Page, source: CandidateListSource): Promise<Frame> {
  const list = CANDIDATE_LISTS[source];
  const timeoutMs = 18_000;
  const iframe = await page.waitForSelector(`iframe[name="${list.frame}"]`, {
    timeout: timeoutMs,
  });
  if (!iframe) {
    throw new Error(`未找到${list.label} iframe（iframe[name="${list.frame}"]）。`);
  }

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const frame = await iframe.contentFrame();
    const frameUrl = frame?.url();
    if (frame && frameUrl) {
      let currentUrl: URL;
      try {
        currentUrl = new URL(frameUrl);
      } catch (error) {
        throw new Error(`${list.label} iframe 的 frame URL 无效：${frameUrl}；无法确认 ${list.framePath}。`, { cause: error });
      }
      if (currentUrl.pathname.replace(/\/+$/, '') === list.framePath) return frame;
    }
    await sleepRandom(120, 220);
  }

  const iframeSrc = (await page.evaluate(
    `(() => document.querySelector(${JSON.stringify(`iframe[name="${list.frame}"]`)})?.getAttribute("src") ?? "")()`,
  )) as string;
  const frameUrls = page.frames().map((f) => f.url()).join(' | ');
  throw new Error(
    `已检测到${list.label} iframe，但无法获取其页面上下文。iframe src：${iframeSrc || 'unknown'}；frames：${frameUrls || 'empty'}`,
  );
}

async function ensureRecommendFrameReady(frame: Frame): Promise<void> {
  await frame.waitForFunction(
    `(() => {
      const sel = ${JSON.stringify(RECOMMEND_CARD_ROOT_SELECTOR)};
      if (document.querySelector(sel)) return true;
      const root = document.querySelector(".card-list, .geek-list-wrap .geek-list");
      return !!root;
    })()`,
    { timeout: 18_000, polling: 100 },
  );
}

async function readCurrentRecommendJobLabel(frame: Frame): Promise<string> {
  return (await frame.evaluate(`(() => {
    const norm = (v) => (v ?? "").replace(/\\s+/g, " ").trim();
    return norm(document.querySelector(".job-selecter-wrap .ui-dropmenu-label")?.textContent);
  })()`)) as string;
}

async function waitForRecommendJobDropdownReady(frame: Frame): Promise<void> {
  await frame.waitForFunction(
    `(() => {
      const options = document.querySelector(".job-selecter-options");
      if (!(options instanceof HTMLElement)) return false;
      const rect = options.getBoundingClientRect();
      const style = window.getComputedStyle(options);
      if (rect.width <= 0 || rect.height <= 0 || style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      return !!options.querySelector(".top-chat-search .chat-job-search");
    })()`,
    { timeout: 8_000, polling: 100 },
  );
}

async function waitForRecommendJobSearchResults(frame: Frame, keyword: string): Promise<void> {
  // 关键词内联，不能走入参：字符串 pageFunction 收不到，判据恒为真、等待变空转。详见 AGENTS.md。
  await frame.waitForFunction(
    `(() => {
      const kw = ${JSON.stringify(keyword)};
      const norm = (v) => (v ?? "").replace(/\\s+/g, "").trim().toLowerCase();
      const rows = Array.from(document.querySelectorAll(".job-selecter-options .job-list .job-item"));
      if (rows.length === 0) return false;
      if (!kw) return true;
      return rows.some((el) => {
        const label = norm(el.querySelector(".label")?.textContent || el.textContent || "");
        return label.includes(norm(kw));
      });
    })()`,
    { timeout: 10_000, polling: 100 },
  );
}

async function waitForRecommendJobSelected(frame: Frame, expectedLabel: string): Promise<void> {
  await frame.waitForFunction(
    `(() => {
      const norm = (v) => (v ?? "").replace(/\\s+/g, " ").trim();
      const current = norm(document.querySelector(".job-selecter-wrap .ui-dropmenu-label")?.textContent);
      return !!current && current === ${JSON.stringify(expectedLabel)};
    })()`,
    { timeout: 10_000, polling: 100 },
  );
  await ensureRecommendFrameReady(frame);
}

export async function selectRecommendJob(frame: Frame, keyword: string): Promise<string> {
  const kw = keyword.trim();
  if (!kw) {
    return readCurrentRecommendJobLabel(frame);
  }
  const kwLiteral = JSON.stringify(kw);

  const opened = (await frame.evaluate(`(() => {
    const host = document.querySelector(".job-selecter-wrap .ui-dropmenu-label");
    if (!(host instanceof HTMLElement)) return false;
    host.scrollIntoView({ block: "center", inline: "nearest" });
    host.click();
    return true;
  })()`)) as boolean;
  if (!opened) {
    throw new Error('未找到岗位下拉入口（.job-selecter-wrap .ui-dropmenu-label）。');
  }
  await sleepRandom(JOB_SELECT_ACTION_GAP_MS.min, JOB_SELECT_ACTION_GAP_MS.max);
  await waitForRecommendJobDropdownReady(frame);

  const searched = (await frame.evaluate(`(() => {
    const kw = ${kwLiteral};
    const input = document.querySelector(".job-selecter-options .top-chat-search .chat-job-search");
    if (!(input instanceof HTMLInputElement)) return false;
    input.focus();
    input.value = kw;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  })()`)) as boolean;
  if (!searched) {
    throw new Error('已打开岗位下拉，但未找到职位搜索框（.chat-job-search）。');
  }
  await sleepRandom(JOB_SEARCH_ACTION_GAP_MS.min, JOB_SEARCH_ACTION_GAP_MS.max);
  await waitForRecommendJobSearchResults(frame, kw);

  const picked = (await frame.evaluate(`(() => {
    const kw = ${kwLiteral};
    const norm = (v) => (v ?? "").replace(/\\s+/g, "").trim().toLowerCase();
    const rows = Array.from(document.querySelectorAll(".job-selecter-options .job-list .job-item"));
    if (rows.length === 0) return { ok: false, reason: "empty" };
    const target = rows.find((el) => {
      const label = norm(el.querySelector(".label")?.textContent || el.textContent || "");
      return label.includes(norm(kw));
    });
    if (!(target instanceof HTMLElement)) return { ok: false, reason: "not_found" };
    const label = (target.querySelector(".label")?.textContent ?? target.textContent ?? "")
      .replace(/\\s+/g, " ")
      .trim();
    target.scrollIntoView({ block: "center", inline: "nearest" });
    target.click();
    return { ok: true, label };
  })()`)) as { ok: boolean; label?: string; reason?: string };
  if (!picked.ok) {
    throw new Error(`未找到匹配岗位“${kw}”。`);
  }
  const label = picked.label ?? kw;
  await sleepRandom(JOB_SELECT_ACTION_GAP_MS.min, JOB_SELECT_ACTION_GAP_MS.max);
  await waitForRecommendJobSelected(frame, label);
  return label;
}

export async function ensureInRecommendPage(page: Page): Promise<Frame> {
  let stage = '进入 /web/chat/recommend';
  try {
    await ensurePage(page, {
      name: '推荐列表页',
      targetUrl: BOSS_CHAT_RECOMMEND_URL,
      matches: isBossChatRecommendUrl,
    });
    stage = '获取推荐 iframe';
    const frame = await getCandidateListFrame(page, 'recommend');
    stage = '推荐列表就绪';
    await ensureRecommendFrameReady(frame);
    return frame;
  } catch (error) {
    if (!(error instanceof TimeoutError)) throw error;
    throw new Error(`recommend 初始化超时（阶段：${stage}；当前页面：${page.url()}）。${error.message}\n请先在浏览器中确认登录和验证状态，再显式执行 boss reload；主壳刷新成功后重新执行原 boss recommend 命令。`, { cause: error });
  }
}

/**
 * 供 `preview` 使用：不导航；若当前主页面不在推荐页或未就绪推荐 iframe，直接抛错。
 */
export async function assertRecommendPageReady(
  page: Page,
  actionName: string,
): Promise<Frame> {
  if (!isBossChatRecommendUrl(page.url())) {
    throw new Error(`当前不在推荐列表页（/web/chat/recommend），无法${actionName}。`);
  }
  const frame = await getCandidateListFrame(page, 'recommend');
  await ensureRecommendFrameReady(frame);
  return frame;
}

export async function assertRecommendPageReadyForPreview(page: Page): Promise<Frame> {
  return assertRecommendPageReady(page, '预览候选人');
}

type RecommendScrollState = {
  count: number;
  finished: boolean;
  loading: boolean;
  error: boolean;
};

async function readRecommendScrollState(frame: Frame): Promise<RecommendScrollState> {
  return (await frame.evaluate(`(() => {
    const root = ${JSON.stringify(RECOMMEND_CARD_ROOT_SELECTOR)};
    const cards = document.querySelectorAll(root);
    const view = document.querySelector(".list-wrap.card-list-wrap")?.__vue__?.$props;
    return {
      count: cards.length,
      finished: view?.finished === true,
      loading: view?.loading === true,
      error: view?.error === true,
    };
  })()`)) as RecommendScrollState;
}

/**
 * 滚动推荐列表直到平台标记 finished 或到达 targetCount。
 * 每次滚动后都要求 DOM 卡片数增长或 loading 结束；连续无增长直接报错，不假装读到全部。
 */
export async function loadAllRecommendCards(frame: Frame, targetCount?: number): Promise<number> {
  const deadline = Date.now() + RECOMMEND_SCROLL_TIMEOUT_MS;
  let lastCount = -1;
  let stalled = 0;

  for (;;) {
    const state = await readRecommendScrollState(frame);
    if (state.error) {
      throw new Error('推荐列表加载出错；停止滚动。');
    }
    if (state.finished) {
      return state.count;
    }
    if (targetCount !== undefined && state.count >= targetCount) {
      return state.count;
    }
    if (Date.now() > deadline) {
      throw new Error(`滚动加载推荐列表超时（已加载 ${state.count} 人，平台仍未标记结束）。`);
    }
    if (state.loading) {
      await sleepRandom(300, 700);
      continue;
    }
    if (state.count > lastCount) {
      lastCount = state.count;
      stalled = 0;
    } else {
      stalled += 1;
      if (stalled >= 3) {
        throw new Error(`连续滚动后推荐列表仍停留在 ${state.count} 人，且平台未标记结束；停止。`);
      }
    }

    await frame.evaluate(`(() => {
      const root = ${JSON.stringify(RECOMMEND_CARD_ROOT_SELECTOR)};
      const cards = Array.from(document.querySelectorAll(root));
      const last = cards[cards.length - 1];
      if (last instanceof HTMLElement) last.scrollIntoView({ block: "end", inline: "nearest" });
      const list = document.querySelector(".list-wrap.card-list-wrap");
      if (list) list.scrollTop = list.scrollHeight;
      window.scrollTo(0, document.documentElement.scrollHeight);
      return true;
    })()`);
    await sleepRandom(RECOMMEND_SCROLL_SETTLE_MS.min, RECOMMEND_SCROLL_SETTLE_MS.max);
  }
}

/** 推荐结果的客户端筛选；index 始终保留平台列表里的原始序号。 */
export function filterRecommendCandidates(
  candidates: RecommendCandidate[],
  options: RecommendListOptions,
): RecommendCandidate[] {
  let out = candidates;
  if (options.greetable) out = out.filter((c) => c.canGreet);
  if (options.unviewed) out = out.filter((c) => !c.hasViewed);
  if (options.noHistory) out = out.filter((c) => !c.hasHistoryChat);
  if (options.limit !== undefined && options.limit > 0) out = out.slice(0, options.limit);
  return out;
}

export async function readRecommendList(frame: Frame, source: CandidateListSource = 'recommend'): Promise<RecommendCandidate[]> {
  const list = CANDIDATE_LISTS[source];
  return (await frame.evaluate(`(async () => {
    delete window[${JSON.stringify(list.snapshot)}];
    ${candidateReaderScript(source)}
    let cards = Array.from(document.querySelectorAll(${JSON.stringify(list.root)}));
    ${source === 'recommend' ? `
      const deadline = Date.now() + 18_000;
      while (true) {
        const view = document.querySelector(".list-wrap.card-list-wrap")?.__vue__?.$props;
        if (view?.error === true) throw new Error("推荐列表加载出错；未创建快照。");
        const missingId = cards.map(candidateId).some(id => !id);
        const emptyPending = cards.length === 0 && view?.finished !== true;
        if (view?.loading !== true && !emptyPending && !missingId) break;
        if (Date.now() >= deadline) throw new Error("推荐列表数据或候选人平台标识未在预期时间内就绪；未创建快照。");
        await new Promise(resolve => setTimeout(resolve, 100));
        cards = Array.from(document.querySelectorAll(${JSON.stringify(list.root)}));
      }
    ` : ''}
    const identities = cards.map(readIdentity);
    if (identities.some(item => !item.name)) throw new Error(${JSON.stringify(`${list.label}候选人缺少姓名；无法创建列表快照。`)});
    if (new Set(identities.map(item => item.geekId)).size !== identities.length) throw new Error(${JSON.stringify(`${list.label}候选人平台标识重复；无法创建列表快照。`)});
    ${source === 'favorites' ? `
      const state = ${FAVORITE_LIST_STATE_SCRIPT};
      const settled = window.__bossCliFavoriteRead;
      if (!state.ready || !settled || settled.signature !== state.signature || Date.now() - settled.since < 500) throw new Error("收藏列表尚未稳定；未创建快照。");
      delete window.__bossCliFavoriteRead;
    ` : ''}
    const candidates = cards.map((item, index) => {
      const inner = item.querySelector(".card-inner");
      const greetBtn = item.querySelector(".button-chat-wrap .btn.btn-greet");
      const disabled = !greetBtn || /disabled|forbid|ban/i.test(greetBtn.className ?? "") || greetBtn.getAttribute("disabled") !== null;
      const hasHistoryChat = !!item.querySelector(".tooltip-wrap.chat-history .icon-chat-history") ||
        Array.from(item.querySelectorAll("use")).some(u => {
          const href = u.getAttribute("href") ?? u.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "";
          return href.includes("icon-chat-history");
        });
      return {
        ...identities[index], index: index + 1,
        highlights: [...new Set(identities[index].highlights)],
        canGreet: !disabled,
        hasHistoryChat,
        hasViewed: item.classList.contains("has-viewed") || inner.classList.contains("has-viewed"),
      };
    });
    window[${JSON.stringify(list.snapshot)}] = {
      id: ${JSON.stringify(randomUUID())}, createdAt: Date.now(), cards,
      job: norm(document.querySelector(".job-selecter-wrap .ui-dropmenu-label")?.textContent),
      fingerprints: identities.map(item => JSON.stringify(item)),
    };
    return candidates;
  })()`)) as RecommendCandidate[];
}

export function renderRecommendList(candidates: RecommendCandidate[]): string {
  if (candidates.length === 0) {
    return '推荐列表为空。';
  }
  const greetProduced: RecommendCandidate[] = [];
  const normal: RecommendCandidate[] = [];
  candidates.forEach((c) => {
    if (c.geekId && sessionGreetProducedGeekIds.has(c.geekId)) {
      greetProduced.push(c);
    } else {
      normal.push(c);
    }
  });

  const renderItems = (title: string, items: RecommendCandidate[]): string[] => {
    const lines: string[] = [];
    lines.push(`${title}（${items.length}）`);
    if (items.length === 0) {
      lines.push('  - 暂无');
      return lines;
    }
    items.forEach((m) => {
      const advantageText =
        m.advantage ||
        (m.highlights.length > 0 ? m.highlights.slice(0, 3).join(' / ') : '（无）');
      const fields = [
        m.salary ? `薪资:${m.salary}` : '',
        m.baseInfo ? `信息:${m.baseInfo}` : '',
        m.expect ? `期望:${m.expect}` : '',
        m.experience ? `经历:${m.experience}` : '',
        m.hasHistoryChat ? '同事沟通过' : '',
        m.canGreet ? '可打招呼' : '已打招呼',
      ]
        .filter(Boolean)
        .join('｜');
      const nameWithViewed = m.hasViewed ? `${m.name} | 看过` : m.name;
      lines.push(`  - ${m.index}. ${nameWithViewed}｜${fields}`);
      lines.push(`    优势: ${advantageText}`);
    });
    return lines;
  };

  const out: string[] = [];
  out.push(`推荐列表（按来源分组）：共 ${candidates.length} 人。`);
  out.push('');
  out.push(...renderItems('常规推荐', normal));
  out.push('');
  out.push(...renderItems('打招呼产生的推荐', greetProduced));

  return out.join('\n');
}

export async function clickGreet(
  frame: Frame,
  target: string,
): Promise<{ message: string }> {
  const targetLiteral = JSON.stringify(target.trim());
  const result = (await frame.evaluate(
    `(() => {
      const raw = ${targetLiteral};
      const norm = (v) => (v ?? "").replace(/\\s+/g, " ").trim();
      const cardSel = ${JSON.stringify(RECOMMEND_CARD_ROOT_SELECTOR)};
      const cards = Array.from(document.querySelectorAll(cardSel));
      if (cards.length === 0) {
        return { kind: "empty" };
      }
      const targetCard = cards.find((item) => {
        const name =
          norm(item.querySelector(".name-wrap .name")?.textContent) ||
          norm(item.querySelector(".name")?.textContent);
        return name === raw || name.includes(raw);
      }) ?? null;
      if (!targetCard) {
        return { kind: "not_found", target: raw };
      }

      const name =
        norm(targetCard.querySelector(".name-wrap .name")?.textContent) ||
        norm(targetCard.querySelector(".name")?.textContent);
      const inner = targetCard.querySelector(".card-inner") || targetCard;
      const geekId =
        inner?.getAttribute("data-geekid") ??
        inner?.getAttribute("data-geek") ??
        "";
      const btn = targetCard.querySelector(".button-chat-wrap .btn.btn-greet");
      if (!(btn instanceof HTMLElement)) {
        return { kind: "no_btn", name };
      }
      const cls = btn.className ?? "";
      const disabled = /disabled|forbid|ban/i.test(cls) || btn.getAttribute("disabled") !== null;
      if (disabled) {
        return { kind: "disabled", name };
      }
      btn.scrollIntoView({ block: "center", inline: "nearest" });
      btn.click();
      return { kind: "clicked", name, geekId };
    })()`,
  )) as
    | { kind: 'empty' }
    | { kind: 'not_found'; target: string }
    | { kind: 'no_btn'; name: string }
    | { kind: 'disabled'; name: string }
    | { kind: 'clicked'; name: string; geekId: string };

  switch (result.kind) {
    case 'empty':
      throw new Error('推荐列表为空，无法执行打招呼。');
    case 'not_found':
      throw new Error(`未在推荐列表中找到目标：${result.target}`);
    case 'no_btn':
      throw new Error(`候选人 ${result.name} 缺少“打招呼”按钮，无法执行。`);
    case 'disabled':
      throw new Error(`候选人 ${result.name} 已打招呼。`);
    case 'clicked':
      return {
        message: `已对 ${result.name} 点击“打招呼”。`,
      };
    default: {
      const _x: never = result;
      throw new Error(`未知结果：${String(_x)}`);
    }
  }
}

/** 按平台 encryptGeekId 定位并点击“打招呼”，避免同名候选人点错。 */
export async function clickGreetById(frame: Frame, geekId: string): Promise<{ message: string; name: string }> {
  const result = (await frame.evaluate(`(() => {
    ${CANDIDATE_COMPONENT_SCRIPT}
    const norm = (v) => (v ?? "").replace(/\\s+/g, " ").trim();
    const targetId = ${JSON.stringify(geekId)};
    const cards = Array.from(document.querySelectorAll(${JSON.stringify(RECOMMEND_CARD_ROOT_SELECTOR)}));
    if (cards.length === 0) return { kind: "empty" };
    const target = cards.find((card) => candidateId(card) === targetId);
    if (!target) return { kind: "not_found" };
    const name = norm(target.querySelector(".name-wrap .name")?.textContent) || norm(target.querySelector(".name")?.textContent);
    const btn = target.querySelector(".button-chat-wrap .btn.btn-greet");
    if (!(btn instanceof HTMLElement)) return { kind: "no_btn", name };
    const disabled = /disabled|forbid|ban/i.test(btn.className ?? "") || btn.getAttribute("disabled") !== null;
    if (disabled) return { kind: "disabled", name };
    btn.scrollIntoView({ block: "center", inline: "nearest" });
    btn.click();
    return { kind: "clicked", name };
  })()`)) as
    | { kind: 'empty' }
    | { kind: 'not_found' }
    | { kind: 'no_btn'; name: string }
    | { kind: 'disabled'; name: string }
    | { kind: 'clicked'; name: string };

  switch (result.kind) {
    case 'empty':
      throw new Error('推荐列表为空，无法执行打招呼。');
    case 'not_found':
      throw new Error(`推荐列表中已找不到 geekId=${geekId} 的候选人；停止。`);
    case 'no_btn':
      throw new Error(`候选人 ${result.name} 缺少“打招呼”按钮，无法执行。`);
    case 'disabled':
      throw new Error(`候选人 ${result.name} 已打招呼。`);
    case 'clicked':
      return { message: `已对 ${result.name} 点击“打招呼”。`, name: result.name };
    default: {
      const _x: never = result;
      throw new Error(`未知结果：${String(_x)}`);
    }
  }
}

export function markGreetProduced(
  before: RecommendCandidate[],
  after: RecommendCandidate[],
): void {
  const beforeIds = new Set(before.map((x) => x.geekId).filter(Boolean));
  after.forEach((x) => {
    if (x.geekId && !beforeIds.has(x.geekId)) {
      sessionGreetProducedGeekIds.add(x.geekId);
    }
  });
}

export async function openRecommendResumePreview(
  frame: Frame,
  target: string,
  index?: number,
): Promise<{ name: string; index: number }> {
  const selected = await openCandidateListResumeDetail(frame, target, index);
  return { name: selected.name, index: selected.index };
}

export async function openCandidateListResumeDetail(
  frame: Frame,
  target: string,
  index?: number,
  source: CandidateListSource = 'recommend',
): Promise<CandidateListSelection> {
  const list = CANDIDATE_LISTS[source];
  const selected = (await frame.evaluate(`(() => {
    ${candidateSnapshotScript(source)}
    const raw = ${JSON.stringify(target.trim())};
    const matches = card => raw && readIdentity(card).name.includes(raw);
    let index = ${JSON.stringify(index ?? null)};
    if (index !== null) {
      if (!Number.isSafeInteger(index) || index < 1 || index > cards.length) throw new Error(${JSON.stringify(`${list.label}快照中没有此序号。`)});
      if (raw && !matches(cards[index - 1])) throw new Error("--index 与候选人姓名不匹配；未点击候选人。");
    } else {
      const hits = cards.map((card, i) => matches(card) ? i + 1 : null).filter(i => i !== null);
      if (hits.length !== 1) throw new Error(${JSON.stringify(`${list.label}列表姓名没有唯一匹配；请核对后用 --index 指定。`)});
      index = hits[0];
    }
    const identity = readIdentity(cards[index - 1]);
    return { source: ${JSON.stringify(source)}, snapshotId: snapshot.id, name: identity.name, geekId: identity.geekId, index };
  })()`)) as CandidateListSelection;
  await frame.evaluate(`(() => {
    ${validatedCandidateListSelectionScript(selected)}
    const targetCard = window[${JSON.stringify(list.snapshot)}].cards[${selected.index - 1}];
    const inner = targetCard.querySelector(".card-inner");
    if (!(inner instanceof HTMLElement)) throw new Error("候选人缺少简历入口 .card-inner；未点击。");
    const style = window.getComputedStyle(inner);
    if (inner.classList.contains("disabled") || style.pointerEvents === "none" || Number(style.opacity) < 0.3) throw new Error("候选人简历入口不可用；未点击。");
    inner.scrollIntoView({ block: "center", inline: "nearest" });
    (() => { ${validatedCandidateListSelectionScript(selected)} })();
    if (targetCard.querySelector(".card-inner") !== inner) throw new Error("候选人简历入口已变化；未点击。");
    inner.click();
  })()`);
  await sleepRandom(RESUME_PREVIEW_OPEN_GAP_MS.min, RESUME_PREVIEW_OPEN_GAP_MS.max);
  return selected;
}

async function collectRecommend(
  jobKeyword?: string,
  options: RecommendListOptions = {},
): Promise<RecommendCommandResult> {
  const filterSelection = buildRecommendFilterSelection(options);
  try {
    return await withBossSessionPage(async (page) => {
      const frame = await ensureInRecommendPage(page);
      const selectedJob = await selectRecommendJob(frame, (jobKeyword ?? '').trim());
      if (filterSelection.hasAny) {
        await applyRecommendFilters(frame, filterSelection);
      }
      if (options.all || options.limit !== undefined) {
        await loadAllRecommendCards(frame, options.limit);
      }
      const all = await readRecommendList(frame);
      const candidates = filterRecommendCandidates(all, options);
      const title = selectedJob ? `当前岗位：${selectedJob}` : '当前岗位：默认';
      const filtered = options.greetable || options.unviewed || options.noHistory || filterSelection.hasAny;
      const notes: string[] = [];
      let text: string;
      if (!options.all && options.limit === undefined && !filtered) {
        text = [title, '', renderRecommendList(candidates)].join('\n');
      } else {
        if (options.all) notes.push('已滚动加载到末页');
        if (options.limit !== undefined) notes.push(`最多 ${options.limit} 人`);
        if (options.greetable) notes.push('仅可打招呼');
        if (options.unviewed) notes.push('仅未看过');
        if (options.noHistory) notes.push('仅无同事沟通');
        notes.push(...recommendFilterNotes(filterSelection));
        const summary = filtered ? `筛选后：${candidates.length}/${all.length} 人` : `已加载：${candidates.length} 人`;
        text = [`${title}｜${notes.join('｜')}`, summary, '', renderRecommendList(candidates)].join('\n');
      }
      const data: RecommendCommandData = {
        kind: 'recommend-list',
        job: selectedJob || null,
        count: candidates.length,
        total: all.length,
        filtered,
        notes,
        candidates: candidates.map((candidate) => ({ platform: 'boss', ...candidate })),
      };
      const meta: EnvelopeMeta = {
        fetchedAt: new Date().toISOString(),
        total: candidates.length,
        loadedTotal: all.length,
        filtered,
        notes,
        stopReason: options.all ? 'end' : (options.limit !== undefined ? 'limit' : null),
      };
      return { text, data, meta };
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    throw new Error(`读取推荐列表失败：${message}`, { cause: e });
  }
}

export async function runRecommend(
  jobKeyword?: string,
  options: RecommendListOptions = {},
): Promise<string> {
  return (await collectRecommend(jobKeyword, options)).text;
}

export async function runRecommendStructured(
  jobKeyword?: string,
  options: RecommendListOptions = {},
): Promise<RecommendCommandResult> {
  return await collectRecommend(jobKeyword, options);
}

