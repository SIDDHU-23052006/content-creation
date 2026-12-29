import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeContent } from '../src/services/analysisService.js';
import { dashboardMetrics, sampleHistory } from '../src/utils/dashboardMetrics.js';
import { reportData, reportRows, csvContent } from '../src/utils/dashboardReports.js';

test('fresh browser reports no real generated analytics', () => {
  const d = dashboardMetrics([]);
  assert.equal(d.total,0);
  assert.equal(d.quality,null);
  assert.equal(d.productivity,'Steady');
});
test('sample preview uses distinct synthetic sessions with valid chart values', () => {
  const sample = sampleHistory(new Date('2026-12-29T12:00:00'));
  const d = dashboardMetrics(sample,new Date('2026-12-29T12:00:00'));
  assert.equal(d.total,8);
  assert.equal(d.trend.length,8);
  assert.equal(Object.values(d.byType).reduce((a,b)=>a+b,0),8);
  assert.ok(d.quality.readability >=0 && d.quality.readability <=100);
  assert.ok(d.quality.keywords.length <=5);
  assert.ok(sample.every(s=>s.chatId.startsWith('sample-')));
});
test('actual analytics count generated replies, not user prompts, choose latest regardless of history order', () => {
  const recent={chatId:'recent',createdAt:'2026-12-29T10:00:00',messages:[
    {role:'user',content:'This prompt should not be counted',meta:{type:'Email Draft'}},
    {role:'assistant',content:'great valuable success',createdAt:'2026-12-29T10:01:00'},
    {role:'assistant',content:'provider error',meta:{failed:true},createdAt:'2026-12-29T10:02:00'}
  ]};
  const old={chatId:'old',createdAt:'2026-12-28T10:00:00',messages:[{role:'assistant',content:'bad issue',createdAt:'2026-12-28T10:01:00'}]};
  const d=dashboardMetrics([recent,old],new Date('2026-12-29T12:00:00'));
  assert.equal(d.total,2);
  assert.equal(d.wordsToday,3);
  assert.equal(d.quality.sentiment,'Positive');
  assert.equal(d.trend[0].words,2);
  assert.equal(d.trend[1].words,3);
});
test('analysis handles neutral text without invented score', () => {
  let result = analyzeContent('Cloud platform software development.');
  assert.equal(result.sentiment,'Neutral');
  assert.equal(result.sentiment_score,0);
  assert.equal(analyzeContent('  '),null);
});

test('date filter excludes older and future generations and retains exact boundary', () => {
  const now = new Date('2026-12-29T12:00:00');
  const chat = {chatId:'single',messages:[
    {role:'assistant',content:'old',createdAt:'2026-12-22T23:59:59'},
    {role:'assistant',content:'boundary',createdAt:'2026-12-23T00:00:00'},
    {role:'assistant',content:'today two',createdAt:'2026-12-29T11:00:00'},
    {role:'assistant',content:'future',createdAt:'2026-12-29T12:00:01'},
  ]};
  const week = dashboardMetrics([chat],now,7);
  assert.equal(week.total,2);
  assert.equal(week.totalWords,3);
  assert.equal(week.trend[0].generations,2);
  assert.equal(dashboardMetrics([chat],now,30).total,3);
  assert.equal(dashboardMetrics([chat],now).total,3);
  assert.equal(dashboardMetrics(sampleHistory(now),now,7).total,6);
  assert.equal(dashboardMetrics(sampleHistory(now),now,30).total,8);
});
test('report labels sample and range, and CSV escapes formulas and quotes',()=>{
  const now=new Date('2026-12-29T12:00:00');
  const metrics=dashboardMetrics(sampleHistory(now),now,7);
  const report=reportData(metrics,true);
  assert.match(report.dataset,/sample/i);
  assert.equal(report.range.days,7);
  assert.equal(report.summary.totalGenerations,6);
  assert.match(csvContent(reportRows(report)),/illustrative only/);
  assert.equal(csvContent([['=1+1','word,"quote"']]),'"\'=1+1","word,""quote"""');
});
