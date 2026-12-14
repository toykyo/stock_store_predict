import assert from 'node:assert/strict';
import {findResumePoint,resetFromResumePoint} from '../lib/batch-resume.mjs';

const step=(name,status,notes='')=>({step_name:name,status,notes,started_at:'old',finished_at:'old'});
const payload={targets:[
  {trade_date:'2026-12-03',skipped:false,steps:[
    step('validate_trade_date','completed'),
    step('load_stock_daily_snapshot','failed'),
    step('load_kiwoom_themes','completed'),
    step('build_feature_target_daily','skipped','Skipped because a critical KRX source returned no rows;'),
  ]},
  {trade_date:'2026-12-04',skipped:false,steps:[
    step('load_stock_daily_snapshot','completed'),
    step('build_feature_target_daily','completed'),
    step('run_quality_checks','skipped','Not selected for this targeted backfill.'),
  ]},
]};
const point=findResumePoint(payload);
assert.deepEqual(point,{targetIndex:0,stepIndex:1});
resetFromResumePoint(payload,point);
assert.equal(payload.targets[0].steps[0].status,'completed');
assert.equal(payload.targets[0].steps[1].status,'planned');
assert.equal(payload.targets[0].steps[2].status,'completed');
assert.equal(payload.targets[0].steps[3].status,'planned');
assert.equal(payload.targets[1].steps[0].status,'completed');
assert.equal(payload.targets[1].steps[1].status,'planned');
assert.equal(payload.targets[1].steps[2].status,'skipped');
assert.deepEqual(findResumePoint({targets:[{skipped:false,steps:[step('load_market_daily_factors','empty')]}]}),{targetIndex:0,stepIndex:0});
const historical={targets:[{trade_date:'2026-12-04',skipped:false,steps:[
  step('load_stock_daily_snapshot','failed'),step('load_kiwoom_themes','completed'),
  step('build_feature_target_daily','completed'),
]}]};
resetFromResumePoint(historical,{targetIndex:0,stepIndex:0},{retainCurrentOnly:true});
assert.equal(historical.targets[0].steps[1].status,'completed');
assert.equal(historical.targets[0].steps[2].status,'planned');
const optional={targets:[{trade_date:'2026-12-04',skipped:false,steps:[
  step('load_kiwoom_basic_financials','failed'),step('load_stock_daily_snapshot','completed'),
  step('build_stock_financial_daily','completed'),step('build_feature_target_daily','completed'),
]}]};
resetFromResumePoint(optional,{targetIndex:0,stepIndex:0});
assert.equal(optional.targets[0].steps[1].status,'completed');
assert.equal(optional.targets[0].steps[2].status,'planned');
assert.throws(()=>resetFromResumePoint({targets:[{trade_date:'2026-12-04',skipped:false,steps:[step('load_kiwoom_themes','failed')]}]},
  {targetIndex:0,stepIndex:0},{retainCurrentOnly:true}),/Cannot replay historical Kiwoom/);
console.log('PASS: resume starts at the failed step, retains earlier work, and protects historical Kiwoom snapshots');
