import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeNormalSearchActiveInput,
  normalizeNormalSearchAgeInput,
  normalizeNormalSearchDegreeInput,
  normalizeNormalSearchExpInput,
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
