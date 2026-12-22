import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeNormalSearchActiveInput,
  normalizeNormalSearchAgeInput,
  normalizeNormalSearchDegreeInput,
  normalizeNormalSearchExpInput,
  normalizeNormalSearchGenderInput,
  normalizeNormalSearchSalaryInput,
} from '../dist/toolset/normal-search.js';

test('BOSS 搜索学历：计划写法自动落到预设或滑块区间', () => {
  assert.deepEqual(normalizeNormalSearchDegreeInput('本科及以上'), { degree: '本科及以上', degreeRange: '' });
  assert.deepEqual(normalizeNormalSearchDegreeInput('本科'), { degree: '本科及以上', degreeRange: '' });
  assert.deepEqual(normalizeNormalSearchDegreeInput('硕士及以上'), { degree: '硕士及以上', degreeRange: '' });
  assert.deepEqual(normalizeNormalSearchDegreeInput('博士'), { degree: '博士', degreeRange: '' });
  assert.deepEqual(normalizeNormalSearchDegreeInput('大专及以上'), { degree: '', degreeRange: '大专-博士' });
  assert.deepEqual(normalizeNormalSearchDegreeInput('统招本科'), { degree: '统招本科', degreeRange: '' });
});

test('BOSS 搜索经验：计划写法自动映射到预设或自定义区间', () => {
  assert.deepEqual(normalizeNormalSearchExpInput('3年及以上'), { exp: '', expRange: '3-10+' });
  assert.deepEqual(normalizeNormalSearchExpInput('10年以上'), { exp: '', expRange: '10-10+' });
  assert.deepEqual(normalizeNormalSearchExpInput('3-8年'), { exp: '', expRange: '3-8' });
  assert.deepEqual(normalizeNormalSearchExpInput('3年以下'), { exp: '', expRange: '应届-3' });
  assert.deepEqual(normalizeNormalSearchExpInput('1-3年'), { exp: '1-3年', expRange: '' });
  assert.deepEqual(normalizeNormalSearchExpInput('3-5年'), { exp: '3-5年', expRange: '' });
  assert.deepEqual(normalizeNormalSearchExpInput('应届'), { exp: '在校/应届', expRange: '' });
  assert.throws(() => normalizeNormalSearchExpInput('11年及以上'), /超出滑块范围/);
});

test('BOSS 搜索年龄：计划写法自动映射到预设或自定义区间', () => {
  assert.deepEqual(normalizeNormalSearchAgeInput('40岁及以下'), { age: '', ageRange: '16-40' });
  assert.deepEqual(normalizeNormalSearchAgeInput('20-35'), { age: '', ageRange: '20-35' });
  assert.deepEqual(normalizeNormalSearchAgeInput('20-35岁'), { age: '', ageRange: '20-35' });
  assert.deepEqual(normalizeNormalSearchAgeInput('25-30'), { age: '25-30', ageRange: '' });
  assert.deepEqual(normalizeNormalSearchAgeInput('40岁以上'), { age: '', ageRange: '40-46+' });
  assert.deepEqual(normalizeNormalSearchAgeInput('50岁以上'), { age: '50以上', ageRange: '' });
  assert.throws(() => normalizeNormalSearchAgeInput('50岁及以下'), /超出滑块范围/);
});

test('BOSS 搜索活跃度：计划写法自动映射到平台下拉完整文案', () => {
  assert.equal(normalizeNormalSearchActiveInput('30天内活跃'), '近一个月活跃');
  assert.equal(normalizeNormalSearchActiveInput('近30日活跃'), '近一个月活跃');
  assert.equal(normalizeNormalSearchActiveInput('本月活跃'), '近一个月活跃');
  assert.equal(normalizeNormalSearchActiveInput('本周活跃'), '近一周活跃');
  assert.equal(normalizeNormalSearchActiveInput('今日活跃'), '今日活跃');
  assert.equal(normalizeNormalSearchActiveInput('近3日活跃'), '3日内活跃');
  assert.equal(normalizeNormalSearchActiveInput('平台没有的写法'), '平台没有的写法');
});

test('BOSS 搜索性别：只接受 不限/男/女', () => {
  assert.equal(normalizeNormalSearchGenderInput('男'), '男');
  assert.equal(normalizeNormalSearchGenderInput('女性'), '女');
  assert.equal(normalizeNormalSearchGenderInput('不限'), '不限');
  assert.equal(normalizeNormalSearchGenderInput(''), '');
  assert.throws(() => normalizeNormalSearchGenderInput('未知'), /不支持/);
});

test('BOSS 搜索薪资：区间/以上/以下映射到页面档位，越界报错', () => {
  assert.deepEqual(normalizeNormalSearchSalaryInput('20-30K'), { low: 20, high: 30 });
  assert.deepEqual(normalizeNormalSearchSalaryInput('20K-30K'), { low: 20, high: 30 });
  assert.deepEqual(normalizeNormalSearchSalaryInput('22-30'), { low: 22, high: 30 });
  assert.deepEqual(normalizeNormalSearchSalaryInput('20K以上'), { low: 20, high: -1 });
  assert.deepEqual(normalizeNormalSearchSalaryInput('30K以下'), { low: -1, high: 30 });
  assert.deepEqual(normalizeNormalSearchSalaryInput('20-不限'), { low: 20, high: -1 });
  assert.equal(normalizeNormalSearchSalaryInput('不限'), null);
  assert.equal(normalizeNormalSearchSalaryInput(''), null);
  assert.throws(() => normalizeNormalSearchSalaryInput('35.5K'), /不支持/);
  assert.throws(() => normalizeNormalSearchSalaryInput('55K'), /不支持/);
  assert.throws(() => normalizeNormalSearchSalaryInput('30-20K'), /下限/);
});

import {
  buildVueSearchEchoExpectations,
  describeVueEchoMismatches,
  planVueSearchFilters,
} from '../dist/toolset/normal_search_vue.js';

test('Vue 直控筛选映射：预设 + 自定义区间 + 回显文案', () => {
  const plan = planVueSearchFilters({
    degree: '本科及以上',
    degreeRange: '',
    exp: '',
    expRange: '1-10+',
    age: '',
    ageRange: '16-38',
    active: '近一个月活跃',
    gender: '男',
    salary: { low: 18, high: 30 },
    viewed14d: true,
  });
  assert.ok(plan);
  assert.deepEqual(plan.params, {
    degree: [203, 201],
    experience: [1, 11],
    salary: [18, 30],
    age: [16, 38],
    gender: 1,
    activeness: 5,
    viewResume: 1,
  });
  assert.deepEqual(plan.display, {
    degree: '本科及以上',
    exp: '1年-10年以上（自定义）',
    age: '16岁-38岁（自定义）',
    others: ['性别：男', '牛人活跃度：近一个月活跃', '薪资：18K-30K'],
  });
  assert.deepEqual(buildVueSearchEchoExpectations(plan), {
    degree: '203,201',
    experience: '1,11',
    salary: '18,30',
    age: '16,38',
    gender: '1',
    activeness: '5',
    viewResume: '1',
  });
});

test('Vue 直控筛选映射：不限/预设年龄/自定义学历与年龄上限', () => {
  const plan = planVueSearchFilters({
    degree: '不限',
    degreeRange: '',
    exp: '不限',
    expRange: '',
    age: '25-30',
    ageRange: '',
    active: '',
    gender: '女',
    salary: { low: 20, high: -1 },
    viewed14d: false,
  });
  assert.ok(plan);
  assert.deepEqual(plan.params, {
    degree: [201, 201],
    experience: [-1, -1],
    salary: [20, -1],
    age: [25, 30],
    gender: 0,
    activeness: 0,
    viewResume: 0,
  });
  assert.deepEqual(plan.display, {
    degree: '',
    exp: '',
    age: '25-30',
    others: ['性别：女', '薪资：20K-不限'],
  });

  const ranges = planVueSearchFilters({
    degree: '',
    degreeRange: '大专-博士',
    exp: '',
    expRange: '应届-3',
    age: '',
    ageRange: '40-46+',
    active: '今日活跃',
    gender: '',
    salary: null,
    viewed14d: true,
  });
  assert.ok(ranges);
  assert.deepEqual(ranges.params.degree, [202, 205]);
  assert.deepEqual(ranges.params.experience, [-3, 3]);
  assert.deepEqual(ranges.params.age, [40, 10000]);
  assert.equal(ranges.display.degree, '大专-博士（自定义）');
  assert.equal(ranges.display.exp, '在校/应届-3年（自定义）');
  assert.equal(ranges.display.age, '40岁-46岁+（自定义）');
});

test('Vue 直控筛选映射：不支持或非法的组合交给 DOM 回退或报错', () => {
  const base = {
    degree: '',
    degreeRange: '',
    exp: '',
    expRange: '',
    age: '',
    ageRange: '',
    active: '',
    gender: '',
    salary: null,
    viewed14d: false,
  };
  assert.equal(planVueSearchFilters({ ...base, exp: '3-5年' }), null);
  assert.equal(planVueSearchFilters({ ...base, degree: '统招本科' }), null);
  assert.equal(planVueSearchFilters({ ...base, age: '99-100' }), null);
  assert.equal(planVueSearchFilters({ ...base, active: '昨天活跃' }), null);
  assert.throws(() => planVueSearchFilters({ ...base, degreeRange: '博士-大专' }), /比上限/);
  assert.throws(() => planVueSearchFilters({ ...base, expRange: '20-30' }), /经验区间只认/);
  assert.throws(() => planVueSearchFilters({ ...base, ageRange: '10-20' }), /年龄区间只认/);
});

test('Vue 直控请求回显校验：缺项或值不符必须报出来', () => {
  const plan = planVueSearchFilters({
    degree: '本科及以上',
    degreeRange: '',
    exp: '',
    expRange: '1-10+',
    age: '',
    ageRange: '16-38',
    active: '近一个月活跃',
    gender: '男',
    salary: { low: 18, high: 30 },
    viewed14d: true,
  });
  assert.ok(plan);
  const expected = {
    ...buildVueSearchEchoExpectations(plan),
    keywords: '基站 RRU 硬件工程师',
    jobId: 'abc',
    page: '1',
    city: '101280600',
  };
  const good = {
    ...expected,
    viewResume: '1',
  };
  assert.deepEqual(describeVueEchoMismatches(expected, good), []);
  const bad = { ...good, viewResume: '0', gender: '-1' };
  delete bad.age;
  const mismatches = describeVueEchoMismatches(expected, bad);
  assert.equal(mismatches.length, 3);
  assert.ok(mismatches.some((line) => line.includes('viewResume')));
  assert.ok(mismatches.some((line) => line.includes('gender')));
  assert.ok(mismatches.some((line) => line.includes('age') && line.includes('缺失')));
});
