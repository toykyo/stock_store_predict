import test from 'node:test';
import assert from 'node:assert/strict';
import {INDUSTRIES,GROUPS,classifyStock} from '../config/model-industries.mjs';
import {applyIndustryRows} from '../repositories/model-industries.mjs';
test('catalog unique and complete',()=>{assert.equal(INDUSTRIES.length,15);assert.equal(GROUPS.length,62);assert.equal(new Set(GROUPS.map(g=>g.key)).size,62);});
test('business evidence overrides broad original sector without mutation',()=>{
 const s={ticker:'336570',sector_name:'의료/정밀기기'};
 assert.equal(classifyStock(s).groupKey,'medical_aesthetic');
 assert.equal(classifyStock({ticker:'131290',sector_name:s.sector_name}).groupKey,'semiconductor_test');
 assert.equal(s.sector_name,'의료/정밀기기');
 assert.equal(classifyStock({ticker:'unknown',sector_name:s.sector_name}).status,'needs_review');
});
const history=[{id:1,ticker:'336570',group_key:'medical_aesthetic',status:'classified',known_at:'2026-09-20',available_from:'2026-09-21'},
 {id:2,ticker:'336570',group_key:null,status:'needs_review',known_at:'2026-10-01',available_from:'2026-10-02'}];
test('asof boundary, revisions and labels cannot leak backwards',()=>{
 const rows=['2026-09-20','2026-09-21','2026-10-02'].map(trade_date=>({ticker:'336570',trade_date,label:1,sector_name:'original'}));
 const out=applyIndustryRows(rows,history);
 assert.deepEqual(out.map(r=>r.model_industry_known),[0,1,0]);
 assert.equal(out[1].model_business_medical_aesthetic,1);assert.equal(out[1].label,1);assert.equal(out[1].sector_name,'original');
});
test('snapshot is explicit; filter does not fall back to Kiwoom',()=>{
 const rows=[{entity_key:'336570',trade_date:'2024-01-02'},{entity_key:'unknown',trade_date:'2024-01-02'}];
 assert.equal(applyIndustryRows(rows,history.slice(0,1),{businessGroup:'medical_aesthetic'}).length,0);
 const out=applyIndustryRows(rows,history.slice(0,1),{mode:'current_snapshot',businessGroup:'medical_aesthetic'});
 assert.equal(out.length,1);assert.equal(out[0].model_classification_mode,'current_snapshot');
 assert.throws(()=>applyIndustryRows(rows,history,{businessGroup:'bogus'}));
});
test('archival crosswalk requires same issuer and an unambiguous category',()=>{
 const row={ticker:'other',name_kr:'테스트보통주',krx_name:'테스트',krx_sector:'1차 철강 제조업',krx_date:'2026-04-21'};
 assert.equal(classifyStock(row).groupKey,'materials_steel');
 assert.equal(classifyStock({...row,name_kr:'renamed'}).status,'needs_review');
 assert.equal(classifyStock({...row,krx_sector:'특수 목적용 기계 제조업'}).status,'needs_review');
});
