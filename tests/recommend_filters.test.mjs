import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildRecommendFilterSelection,
  normalizeRecommendActiveFilter,
  normalizeRecommendAgeFilter,
  normalizeRecommendDegreeFilter,
  normalizeRecommendExperienceFilter,
  normalizeRecommendGenderFilter,
  normalizeRecommendSalaryFilter,
} from '../dist/toolset/recommend.js';

test('recommend degree filter: expands plan-style at-least values to platform options', () => {
  assert.deepEqual(normalizeRecommendDegreeFilter('本科及以上'), ['本科', '硕士', '博士']);
  assert.deepEqual(normalizeRecommendDegreeFilter('硕士及以上'), ['硕士', '博士']);
  assert.deepEqual(normalizeRecommendDegreeFilter('大专及以上'), ['大专', '本科', '硕士', '博士']);
  assert.deepEqual(normalizeRecommendDegreeFilter('本科,硕士'), ['本科', '硕士']);
  assert.deepEqual(normalizeRecommendDegreeFilter('不限'), ['不限']);
  assert.deepEqual(normalizeRecommendDegreeFilter(''), []);
  assert.throws(() => normalizeRecommendDegreeFilter('统招本科'), /不支持/);
});

test('recommend experience filter: expands plan-style ranges and exact labels', () => {
  assert.deepEqual(normalizeRecommendExperienceFilter('3年及以上'), ['3-5年', '5-10年', '10年以上']);
  assert.deepEqual(normalizeRecommendExperienceFilter('5年及以上'), ['5-10年', '10年以上']);
  assert.deepEqual(normalizeRecommendExperienceFilter('3-5年'), ['3-5年']);
  assert.deepEqual(normalizeRecommendExperienceFilter('1-3年,5-10年'), ['1-3年', '5-10年']);
  assert.deepEqual(normalizeRecommendExperienceFilter('不限'), ['不限']);
  assert.throws(() => normalizeRecommendExperienceFilter('3-8年'), /不支持/);
});

test('recommend age filter: maps open and closed ranges to slider endpoints', () => {
  assert.deepEqual(normalizeRecommendAgeFilter('40岁及以下'), [16, 40]);
  assert.deepEqual(normalizeRecommendAgeFilter('20-35'), [20, 35]);
  assert.deepEqual(normalizeRecommendAgeFilter('35岁以上'), [35, 61]);
  assert.deepEqual(normalizeRecommendAgeFilter('不限'), [16, 61]);
  assert.equal(normalizeRecommendAgeFilter(''), null);
  assert.throws(() => normalizeRecommendAgeFilter('未成年'), /不支持/);
  assert.throws(() => normalizeRecommendAgeFilter('40-20'), /无效/);
});

test('recommend active filter: accepts platform labels and common aliases', () => {
  assert.equal(normalizeRecommendActiveFilter('本月活跃'), '本月活跃');
  assert.equal(normalizeRecommendActiveFilter('近30日活跃'), '本月活跃');
  assert.equal(normalizeRecommendActiveFilter('30天内活跃'), '本月活跃');
  assert.equal(normalizeRecommendActiveFilter('近7日活跃'), '本周活跃');
  assert.equal(normalizeRecommendActiveFilter('不限'), '不限');
  assert.equal(normalizeRecommendActiveFilter(''), null);
  assert.throws(() => normalizeRecommendActiveFilter('半年活跃'), /不支持/);
});

test('recommend filter selection: hasAny reflects platform filters', () => {
  assert.equal(buildRecommendFilterSelection({}).hasAny, false);
  const selection = buildRecommendFilterSelection({
    degree: '本科及以上',
    exp: '3年及以上',
    age: '40岁及以下',
    active: '近30日活跃',
    viewed14d: true,
  });
  assert.equal(selection.hasAny, true);
  assert.deepEqual(selection.degree, ['本科', '硕士', '博士']);
  assert.deepEqual(selection.experience, ['3-5年', '5-10年', '10年以上']);
  assert.deepEqual(selection.age, [16, 40]);
  assert.equal(selection.active, '本月活跃');
  assert.equal(selection.viewed14d, true);
});

test('recommend gender filter: 不限/男/女', () => {
  assert.equal(normalizeRecommendGenderFilter('女'), '女');
  assert.equal(normalizeRecommendGenderFilter('男性'), '男');
  assert.equal(normalizeRecommendGenderFilter('不限'), null);
  assert.equal(normalizeRecommendGenderFilter(''), null);
  assert.throws(() => normalizeRecommendGenderFilter('未知'), /不支持/);
});

test('recommend salary filter: only fixed platform tiers', () => {
  assert.equal(normalizeRecommendSalaryFilter('10-20K'), '10-20K');
  assert.equal(normalizeRecommendSalaryFilter('3k以下'), '3K以下');
  assert.equal(normalizeRecommendSalaryFilter('50K以上'), '50K以上');
  assert.equal(normalizeRecommendSalaryFilter('不限'), null);
  assert.equal(normalizeRecommendSalaryFilter(''), null);
  assert.throws(() => normalizeRecommendSalaryFilter('22-30K'), /不支持/);
});
