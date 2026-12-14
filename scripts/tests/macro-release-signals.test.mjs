import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReleaseDays, utcRelease, releaseNumber, releaseOutcome, matchRelease, TIME_PROFILES } from '../lib/macro-release-signals.mjs';
import { splitIndices, standardize, factorize, fit, predict } from '../lib/release-ridge.mjs';
import { forwardPriceWindow } from '../lib/price-quality.mjs';

test('abnormal delisting-period prices are excluded, not treated as a zero return',()=>{
  const result=forwardPriceWindow([2080,625000],0,1);
  assert.equal(result.value,null);
  assert.equal(result.reason,'abnormal_price_jump');
  assert.equal(result.previousPrice,2080);
  assert.equal(result.price,625000);
});
test('intermediate jumps invalidate 5D even if endpoints look normal',()=>{
  assert.equal(forwardPriceWindow([100,100,1000,100,100,100],0,5).reason,'abnormal_price_jump');
  assert.equal(forwardPriceWindow([100,10],0,1).reason,'abnormal_price_jump');
  assert.equal(forwardPriceWindow([100,130,169,219.7,285.61,371.293],0,5).reason,null);
  assert.equal(forwardPriceWindow([100,131],0,1).reason,null);
});
test('missing, invalid and incomplete price windows cannot become labels',()=>{
  for(const value of [null,NaN,Infinity,0,-1])assert.equal(forwardPriceWindow([100,value],0,1).value,null);
  assert.equal(forwardPriceWindow([100,101],0,5).reason,'incomplete_forward_window');
  assert.equal(forwardPriceWindow([100,100],0,1).value,0);
});

const observation = (released, available=released, extra={}) => ({observation_id:1,indicator_key:'us_cpi_yoy',
  released_at:released,available_at:available,actual_value:3.1,forecast_value:3,surprise_value:0.1,outcome_class:'above',...extra});
test('UTC validation and explicit missing numbers',()=>{
  assert.equal(utcRelease('2026-02-30','01:00'),null);
  assert.equal(utcRelease('2026-09-10','All Day'),null);
  assert.equal(utcRelease('2026-09-10','01:00','America/New_York'),null);
  assert.equal(releaseNumber('+123K'),123000);
  assert.equal(releaseNumber(''),null);
  assert.equal(releaseNumber('0%'),0);
  assert.equal(releaseOutcome(3,3),'in_line');
  assert.equal(releaseOutcome(3.01,3),'above');
  assert.equal(matchRelease('CNY','CPI y/y').key,'china_cpi_yoy');
});
test('after-close Friday release first enters next available session',()=>{
  const days=buildReleaseDays(['2026-09-04','2026-09-07','2026-09-08'],[observation('2026-09-04T12:30:00Z')]);
  assert.equal(days[0].signals.us_cpi_yoy,undefined);
  assert.equal(days[1].signals.us_cpi_yoy.ageTradingDays,0);
  assert.equal(days[2].signals.us_cpi_yoy.ageTradingDays,1);
});
test('late revision never changes earlier daily signals',()=>{
  const days=buildReleaseDays(['2026-09-07','2026-09-08','2026-09-09'],[
    observation('2026-09-07T01:30:00Z'),
    observation('2026-09-07T01:30:00Z','2026-09-08T07:00:00Z',{observation_id:2,surprise_value:0.3})]);
  assert.equal(days[0].signals.us_cpi_yoy.surprise,0.1);
  assert.equal(days[1].signals.us_cpi_yoy.surprise,0.1);
  assert.equal(days[2].signals.us_cpi_yoy.surprise,0.3);
});
test('intraday release enters the same close and expired signals disappear',()=>{
  const dates=Array.from({length:23},(_,i)=>`2026-09-${String(i+1).padStart(2,'0')}`);
  const days=buildReleaseDays(dates,[observation('2026-09-01T01:00:00Z')]);
  assert.equal(days[0].signals.us_cpi_yoy.ageTradingDays,0);
  assert.equal(days[21].signals.us_cpi_yoy,undefined);
  assert.equal(TIME_PROFILES.delayed(2),0);
  assert.equal(TIME_PROFILES.delayed(3),1);
});
test('purged splits exclude labels crossing the next split',()=>{
  const s=splitIndices(100,5);
  assert.ok(s.train.at(-1)+5<s.trainEnd);
  assert.ok(s.validation.at(-1)+5<s.testStart);
  assert.ok(s.test.at(-1)+5<100);
});
test('scaling uses training only; ridge solves known relation',()=>{
  const raw=[[0],[1],[2],[1000]],s=standardize(raw,[0,1,2]);
  assert.equal(s.mean[0],1);
  const rows=[[1,0],[1,1],[1,2]],y=[1,3,5];
  const b=fit(rows,[0,1,2],y,factorize(rows,[0,1,2],0));
  assert.ok(Math.abs(predict([1,3],b)-7)<1e-8);
  const unseen=standardize([[0],[0],[1000]],[0,1]);
  assert.equal(unseen.rows[2][1],0);
  assert.equal(unseen.active[0],false);
});

test('excluded Japanese observations cannot re-enter daily model signals', () => {
  assert.equal(matchRelease('JPY', 'BOJ Policy Rate'), null);
  const days = buildReleaseDays(['2026-09-07'], [
    observation('2026-09-07T01:30:00Z', undefined, {indicator_key:'japan_policy_rate'}),
    observation('2026-09-07T01:30:00Z', undefined, {observation_id:2}),
  ]);
  assert.equal(days[0].signals.japan_policy_rate, undefined);
  assert.ok(days[0].signals.us_cpi_yoy);
});
