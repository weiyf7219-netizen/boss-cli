import type { Page } from 'puppeteer-core';
import type { InterviewInvitePolicy } from './interview-invite-config.js';

const DIALOG_SELECTOR = '.interview-invite-dialog-ui';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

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

export function analyzeInterviewInviteDialog(
  snapshot: InterviewInviteDialogSnapshot | null,
  job: string,
): { jobMatched: boolean; blockers: string[] } {
  if (!snapshot) {
    return { jobMatched: false, blockers: ['INVITE_DIALOG_NOT_OPENED'] };
  }
  const blockers: string[] = [];
  const normalizedJob = normalizeText(job);
  const jobMatched = snapshot.jobOptions.some((option) => normalizeText(option) === normalizedJob);
  if (snapshot.jobOptions.length === 0) blockers.push('JOB_OPTIONS_UNAVAILABLE');
  else if (!jobMatched) blockers.push('JOB_NOT_AVAILABLE_IN_DIALOG');
  if (!snapshot.typeOptions.length) blockers.push('INTERVIEW_TYPE_OPTIONS_UNAVAILABLE');
  if (snapshot.addressReadonly && !snapshot.addressValue.trim()) blockers.push('ADDRESS_NOT_AVAILABLE');
  if (!snapshot.datePlaceholder) blockers.push('DATE_PICKER_UNAVAILABLE');
  if (!snapshot.timePlaceholder) blockers.push('TIME_SELECT_UNAVAILABLE');
  if (!snapshot.contactOptions.length) blockers.push('CONTACT_OPTIONS_UNAVAILABLE');
  if (!snapshot.buttonTexts.some((text) => normalizeText(text).includes('发送'))) {
    blockers.push('SEND_BUTTON_UNAVAILABLE');
  }
  return { jobMatched, blockers };
}

async function clickVisibleElement(
  page: Page,
  selector: string,
  options: { text?: string; exact?: boolean; pauseMs?: number } = {},
): Promise<boolean> {
  const box = await page.evaluate(
    (sel, text, exact) => {
      const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
      let elements = Array.from(document.querySelectorAll(sel));
      if (text !== null) {
        elements = elements.filter((el) => {
          const value = norm(el.textContent);
          return exact ? value === text : value.includes(text);
        });
      }
      const target = elements.find((el) => {
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
      });
      if (!target) return null;
      target.scrollIntoView({ block: 'center' });
      const rect = target.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    },
    selector,
    options.text ?? null,
    options.exact ?? false,
  );
  if (!box) return false;
  await page.mouse.move(box.x, box.y);
  await sleep(options.pauseMs ?? 150);
  await page.mouse.click(box.x, box.y);
  return true;
}

async function clickListColumnItem(
  page: Page,
  listSelector: string,
  columnIndex: number,
  text: string,
): Promise<boolean> {
  const box = await page.evaluate(
    (selector, index, expectedText) => {
      const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
      const lists = Array.from(document.querySelectorAll(selector));
      const list = lists[index];
      if (!list) return null;
      const item = Array.from(list.querySelectorAll('li')).find((el) => norm(el.textContent) === expectedText);
      if (!item) return null;
      const rect = item.getBoundingClientRect();
      const style = window.getComputedStyle(item);
      if (rect.width <= 0 || rect.height <= 0 || style.display === 'none' || style.visibility === 'hidden') {
        return null;
      }
      item.scrollIntoView({ block: 'center' });
      const next = item.getBoundingClientRect();
      return { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    },
    listSelector,
    columnIndex,
    text,
  );
  if (!box) return false;
  await page.mouse.move(box.x, box.y);
  await sleep(120);
  await page.mouse.click(box.x, box.y);
  return true;
}

export async function openInterviewInviteDialog(page: Page): Promise<boolean> {
  const clicked = await clickVisibleElement(page, '.operate-icon-item', {
    text: '约面试',
    pauseMs: 200,
  });
  if (!clicked) return false;
  try {
    await page.waitForSelector(DIALOG_SELECTOR, { visible: true, timeout: 6000 });
    // 弹窗先渲染骨架，职位/联系人选项随后异步填充；等页面稳定后再操作。
    await sleep(1000);
    return true;
  } catch {
    return false;
  }
}

export async function closeInterviewInviteDialog(page: Page): Promise<boolean> {
  const hasDialog = async () => (await page.$(DIALOG_SELECTOR)) !== null;
  if (!(await hasDialog())) return true;

  await clickVisibleElement(page, `${DIALOG_SELECTOR} .boss-popup__close`);
  await sleep(350);
  if (await hasDialog()) {
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(300);
  }
  if (await hasDialog()) {
    await clickVisibleElement(page, `${DIALOG_SELECTOR} .interview-btns .btn-outline-v2`, {
      text: '取消',
      exact: true,
    });
    await sleep(350);
  }
  return !(await hasDialog());
}

export async function readInterviewInviteDialogSnapshot(page: Page): Promise<InterviewInviteDialogSnapshot | null> {
  return page.evaluate(() => {
    const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
    const modal = document.querySelector('.interview-invite-dialog-ui');
    if (!modal) return null;
    const textOf = (el: Element | null | undefined) => norm(el?.textContent);
    const attr = (el: Element | null | undefined, name: string) => (el ? el.getAttribute(name) ?? '' : '');
    const typeLabels = Array.from(modal.querySelectorAll('.radio-group .radio'));
    const checkedType = typeLabels.find((el) => el.classList.contains('radio-checked'));
    const jobItems = Array.from(modal.querySelectorAll('.selectjob .ui-dropdown-list .ui-select-item')).map((el) =>
      textOf(el),
    );
    const selectedJob = textOf(modal.querySelector('.selectjob .ui-select-inner'));
    const addressInput = modal.querySelector('.interview-address input') as HTMLInputElement | null;
    const remark = modal.querySelector('textarea') as HTMLTextAreaElement | null;
    const dateInput = modal.querySelector('.datepicker-wrap input') as HTMLInputElement | null;
    const timeInput = modal.querySelector('.time-select') as HTMLInputElement | null;
    const contactItems = Array.from(modal.querySelectorAll('.interview-contact-options li')).map((el) =>
      textOf(el),
    );
    const buttonTexts = Array.from(modal.querySelectorAll('.interview-btns button')).map((el) => textOf(el));
    const counterText = textOf(modal.querySelector('.suffix-counter'));
    const counterMatch = counterText.match(/\/\s*(\d+)/);
    return {
      title: textOf(modal.querySelector('.interview-invite-header .tab')),
      typeOptions: typeLabels.map((el) => textOf(el)),
      selectedType: textOf(checkedType),
      jobOptions: jobItems,
      selectedJob,
      addressPlaceholder: attr(addressInput, 'placeholder'),
      addressValue: addressInput?.value ?? '',
      addressReadonly: Boolean(addressInput?.readOnly),
      remarkPlaceholder: attr(remark, 'placeholder'),
      remarkMaxChars: counterMatch ? Number(counterMatch[1]) : null,
      datePlaceholder: attr(dateInput, 'placeholder'),
      dateReadonly: Boolean(dateInput?.readOnly),
      timePlaceholder: attr(timeInput, 'placeholder'),
      timeReadonly: Boolean(timeInput?.readOnly),
      contactOptions: contactItems,
      buttonTexts,
    };
  });
}

export async function probeInterviewInviteDialog(page: Page, job: string): Promise<InterviewInvitePageProbe> {
  let dialogOpened = false;
  let snapshot: InterviewInviteDialogSnapshot | null = null;
  let analysis: { jobMatched: boolean; blockers: string[] } = {
    jobMatched: false,
    blockers: ['INVITE_DIALOG_NOT_OPENED'],
  };
  try {
    dialogOpened = await openInterviewInviteDialog(page);
    if (dialogOpened) {
      snapshot = await readInterviewInviteDialogSnapshot(page);
      analysis = analyzeInterviewInviteDialog(snapshot, job);
    }
  } finally {
    const closedCleanly = await closeInterviewInviteDialog(page).catch(() => false);
    return {
      dialogOpened,
      closedCleanly,
      snapshot,
      jobMatched: analysis.jobMatched,
      blockers: analysis.blockers,
    };
  }
}

function localDateFromOffset(offsetDays: number, baseDate?: Date): Date {
  const base = baseDate ? new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate()) : new Date();
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
}

function ymd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseStartTime(timeRange: string): { hour: string; minute: string } | null {
  const match = timeRange.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return {
    hour: String(hour).padStart(2, '0'),
    minute: String(minute).padStart(2, '0'),
  };
}

async function selectInterviewDate(page: Page, target: Date): Promise<string> {
  await clickVisibleElement(page, `${DIALOG_SELECTOR} .datepicker-wrap input`);
  await sleep(350);
  const chineseMonths = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  const expectedHeader = `${target.getFullYear()}年 ${chineseMonths[target.getMonth()]}月`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headerText = await page.evaluate(() => {
      const el = document.querySelector('.interview-invite-dialog-ui .datepicker-pannel.datepicker-day .picker-header .day-month-btn.up');
      return String(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    });
    if (headerText.includes(expectedHeader)) break;
    await clickVisibleElement(page, `${DIALOG_SELECTOR} .datepicker-pannel.datepicker-day .picker-header .next`);
    await sleep(350);
  }
  const today = new Date();
  const isToday =
    target.getFullYear() === today.getFullYear() &&
    target.getMonth() === today.getMonth() &&
    target.getDate() === today.getDate();
  const dayText = String(target.getDate());
  const clicked = await page.evaluate(
    ({ isTodayTarget, day }) => {
      const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
      const cells = Array.from(
        document.querySelectorAll('.interview-invite-dialog-ui .datepicker-pannel.datepicker-day .cell.day'),
      );
      const targetCell = cells.find((el) => {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width <= 0 || rect.height <= 0) return false;
        if (el.classList.contains('disabled') || el.classList.contains('blank')) return false;
        if (isTodayTarget) return el.classList.contains('today');
        return norm(el.textContent) === day;
      });
      if (!targetCell) return null;
      const rect = targetCell.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    },
    { isTodayTarget: isToday, day: dayText },
  );
  if (!clicked) return '';
  await page.mouse.move(clicked.x, clicked.y);
  await sleep(120);
  await page.mouse.click(clicked.x, clicked.y);
  await sleep(400);
  return page.evaluate(() => {
    const input = document.querySelector('.interview-invite-dialog-ui .datepicker-wrap input') as HTMLInputElement | null;
    return input?.value ?? '';
  });
}

async function selectInterviewTime(page: Page, hour: string, minute: string): Promise<string> {
  await clickVisibleElement(page, `${DIALOG_SELECTOR} .time-select`);
  await sleep(400);
  const hourClicked = await clickListColumnItem(
    page,
    `${DIALOG_SELECTOR} .time-range-container .time-select-ul`,
    0,
    hour,
  );
  await sleep(250);
  const minuteClicked = await clickListColumnItem(
    page,
    `${DIALOG_SELECTOR} .time-range-container .time-select-ul`,
    1,
    minute,
  );
  await sleep(350);
  if (!hourClicked || !minuteClicked) return '';
  return page.evaluate(() => {
    const input = document.querySelector('.interview-invite-dialog-ui .time-select') as HTMLInputElement | null;
    return input?.value ?? '';
  });
}

async function fillTextarea(page: Page, selector: string, value: string): Promise<string> {
  await clickVisibleElement(page, selector);
  await sleep(120);
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.down(modifier);
  await page.keyboard.press('KeyA');
  await page.keyboard.up(modifier);
  await sleep(80);
  await page.keyboard.press('Backspace');
  await sleep(80);
  await page.keyboard.type(value, { delay: 10 });
  await sleep(250);
  return page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLTextAreaElement | null;
    return el?.value ?? '';
  }, selector);
}

export async function fillInterviewInviteDialog(
  page: Page,
  policy: InterviewInvitePolicy,
  job: string,
  baseDate?: Date,
): Promise<InterviewInviteFillResult> {
  const blockers: string[] = [];
  const initial = await readInterviewInviteDialogSnapshot(page);
  const analysis = analyzeInterviewInviteDialog(initial, job);
  blockers.push(...analysis.blockers);
  if (!initial) {
    return { blockers: unique(blockers), values: {}, snapshot: null };
  }

  // 面试类型
  const expectedType = normalizeText(policy.form.interviewType);
  if (expectedType) {
    if (!initial.typeOptions.some((option) => normalizeText(option) === expectedType)) {
      blockers.push('INTERVIEW_TYPE_NOT_AVAILABLE');
    } else if (normalizeText(initial.selectedType) !== expectedType) {
      const clicked = await clickVisibleElement(page, `${DIALOG_SELECTOR} .radio-group .radio`, {
        text: expectedType,
        exact: true,
      });
      await sleep(200);
      if (!clicked) blockers.push('INTERVIEW_TYPE_NOT_SELECTED');
    }
  }

  // 招聘职位：弹窗通常已按当前会话职位预选；未预选时才点击下拉选择。
  if (!normalizeText(initial.selectedJob).includes(normalizeText(job))) {
    await clickVisibleElement(page, `${DIALOG_SELECTOR} .selectjob .ui-select-selection`);
    await sleep(300);
    const selected = await clickVisibleElement(page, `${DIALOG_SELECTOR} .selectjob .ui-dropdown-list .ui-select-item`, {
      text: normalizeText(job),
      exact: true,
    });
    await sleep(350);
    if (!selected) blockers.push('JOB_NOT_SELECTED');
  }

  // 备注事项：按 policy 写入，超出弹窗上限时截断。
  const remarkLimit = initial.remarkMaxChars ?? policy.form.remarkMaxChars;
  const expectedRemark = normalizeText(policy.form.remark).slice(0, remarkLimit);
  if (expectedRemark) {
    const actual = normalizeText(
      await fillTextarea(page, `${DIALOG_SELECTOR} textarea`, expectedRemark),
    );
    if (actual !== expectedRemark) blockers.push('REMARK_NOT_FILLED');
  }

  // 面试日期：按 date_offset_days 选择日期。
  const targetDate = localDateFromOffset(policy.form.dateOffsetDays, baseDate);
  const dateValue = await selectInterviewDate(page, targetDate);
  const expectedDate = ymd(targetDate);
  if (!dateValue) blockers.push('DATE_NOT_SELECTED');
  else if (dateValue.trim() !== expectedDate) blockers.push('DATE_NOT_MATCHED');

  // 面试开始时间：从 policy 的 time_range 取开始时间，如 09:00-17:00 -> 09:00。
  const startTime = parseStartTime(policy.form.timeRange);
  if (!startTime) {
    blockers.push('TIME_FORMAT_INVALID');
  } else {
    const timeValue = await selectInterviewTime(page, startTime.hour, startTime.minute);
    if (!timeValue) blockers.push('TIME_NOT_SELECTED');
    else if (timeValue.trim() !== `${startTime.hour}:${startTime.minute}`) blockers.push('TIME_NOT_MATCHED');
  }

  // 联系人：要求 policy 的 contact 能唯一在弹窗联系人列表中找到（用包含匹配，兼容姓名+电话展示）。
  const expectedContact = normalizeText(policy.form.contact);
  if (!expectedContact) {
    blockers.push('CONTACT_REQUIRED');
  } else if (!initial.contactOptions.some((option) => normalizeText(option).includes(expectedContact))) {
    blockers.push('CONTACT_NOT_AVAILABLE');
  } else {
    const selectedContact = await page.evaluate(() =>
      String(document.querySelector('.interview-invite-dialog-ui .interview-contact .contact-select')?.textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
    );
    if (!selectedContact.includes(expectedContact)) {
      await clickVisibleElement(page, `${DIALOG_SELECTOR} .interview-contact .ui-dropmenu-label`);
      await sleep(300);
      const clicked = await clickVisibleElement(page, `${DIALOG_SELECTOR} .interview-contact-options li`, {
        text: expectedContact,
      });
      await sleep(300);
      if (!clicked) blockers.push('CONTACT_NOT_SELECTED');
    }
  }

  const after = await readInterviewInviteDialogSnapshot(page);
  const values = (await page.evaluate(() => {
    const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
    const modal = document.querySelector('.interview-invite-dialog-ui');
    if (!modal) return {} as Record<string, string>;
    return {
      type: norm(modal.querySelector('.radio-group .radio-checked')?.textContent),
      job: norm(modal.querySelector('.selectjob .ui-select-inner')?.textContent),
      address: (modal.querySelector('.interview-address input') as HTMLInputElement | null)?.value ?? '',
      remark: (modal.querySelector('textarea') as HTMLTextAreaElement | null)?.value ?? '',
      date: (modal.querySelector('.datepicker-wrap input') as HTMLInputElement | null)?.value ?? '',
      time: (modal.querySelector('.time-select') as HTMLInputElement | null)?.value ?? '',
      contact: norm(modal.querySelector('.interview-contact .contact-select')?.textContent),
    };
  })) as Record<string, string>;
  return { blockers: unique(blockers), values, snapshot: after };
}

async function collectChatMessageTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
    const list = document.querySelector('.chat-message-list');
    if (!list) return [];
    return Array.from(list.querySelectorAll('.message-item')).map((el) => norm(el.textContent)).filter(Boolean);
  });
}

export async function submitInterviewInvite(page: Page): Promise<InterviewInviteSubmitResult> {
  const before = await collectChatMessageTexts(page);
  const clicked = await clickVisibleElement(page, `${DIALOG_SELECTOR} .interview-btns .btn-sure-v2`, {
    text: '发送',
  });
  if (!clicked) {
    return {
      submitted: false,
      dialogClosed: false,
      inviteConfirmed: false,
      newMessages: [],
      blockers: ['SEND_BUTTON_NOT_CLICKABLE'],
    };
  }
  const invitePattern = /面试邀请|发送了面试|约面|面试时间|面试地址|面试安排|邀请.{0,6}面试/;
  let dialogClosed = false;
  let newMessages: string[] = [];
  let inviteConfirmed = false;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    await sleep(500);
    dialogClosed = await page.evaluate(() => !document.querySelector('.interview-invite-dialog-ui'));
    const after = await collectChatMessageTexts(page);
    newMessages = after.slice(before.length);
    inviteConfirmed = dialogClosed && newMessages.some((text) => invitePattern.test(text));
    if (inviteConfirmed) break;
  }
  return {
    submitted: true,
    dialogClosed,
    inviteConfirmed,
    newMessages: newMessages.slice(-5),
    blockers: inviteConfirmed ? [] : ['INVITE_SUBMIT_UNCONFIRMED'],
  };
}

export async function sendPolicyNotification(page: Page, text: string): Promise<InterviewInviteNotifyResult> {
  const messageText = normalizeText(text);
  if (!messageText) return { enabled: false, sent: false, readback: false };
  const clicked = await clickVisibleElement(page, '#boss-chat-editor-input');
  if (!clicked) return { enabled: true, sent: false, readback: false };
  await sleep(200);
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.down(modifier);
  await page.keyboard.press('KeyA');
  await page.keyboard.up(modifier);
  await sleep(80);
  await page.keyboard.press('Backspace');
  await sleep(100);
  await page.keyboard.type(messageText, { delay: 10 });
  await sleep(250);
  await page.keyboard.press('Enter');
  await sleep(1200);
  const readback = await page.evaluate((expected) => {
    const norm = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();
    return Array.from(document.querySelectorAll('.chat-message-list .item-myself')).some((el) =>
      norm(el.textContent).includes(expected),
    );
  }, messageText);
  return { enabled: true, sent: true, readback };
}
