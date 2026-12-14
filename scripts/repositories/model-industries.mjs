import {TAXONOMY_VERSION, INDUSTRIES, GROUPS, GROUP_BY_KEY, INDUSTRY_FEATURE_NAMES, classifyStock} from '../config/model-industries.mjs';

export async function ensureModelIndustrySchema(client) {
 await client.query(`create table if not exists model_business_group (
 taxonomy_version text not null, group_key text not null, group_label text not null,
 industry_key text not null, industry_label text not null, primary key(taxonomy_version,group_key));
 create table if not exists stock_model_industry_history (
 id bigint generated always as identity primary key,ticker varchar(12) not null references stock_master(ticker),
 taxonomy_version text not null,industry_key text,group_key text,status text not null check(status in ('classified','needs_review')),
 tags jsonb not null default '[]',evidence jsonb not null,known_at timestamptz not null default current_timestamp,
 available_from date not null default ((current_timestamp at time zone 'UTC')::date+1),
 foreign key(taxonomy_version,group_key) references model_business_group(taxonomy_version,group_key),
 check ((status='classified' and group_key is not null and industry_key is not null) or (status='needs_review' and group_key is null and industry_key is null)));
 create index if not exists idx_model_industry_history_lookup on stock_model_industry_history(ticker,available_from desc,id desc);
 create or replace view stock_model_industry_current as select distinct on(ticker) * from stock_model_industry_history where taxonomy_version='business-v1' order by ticker,known_at desc,id desc;`);
 for(const g of GROUPS) await client.query(`insert into model_business_group values($1,$2,$3,$4,$5) on conflict do nothing`,[TAXONOMY_VERSION,g.key,g.label,g.industryKey,g.industryLabel]);
}

export async function refreshModelIndustries(client) {
 await ensureModelIndustrySchema(client);
 const stocks=(await client.query(`select m.ticker,m.name_kr,c.sector_name,k.sector_name as krx_sector,k.name_kr as krx_name,k.effective_from::text as krx_date
 from stock_master m left join stock_industry_classification c on c.ticker=m.ticker and c.is_current=1
 left join lateral (select sector_name,name_kr,effective_from from stock_industry_classification where ticker=m.ticker and source='KRX_MDC_MANUAL' order by effective_from desc limit 1) k on true order by m.ticker`)).rows;
 let inserted=0;
 for(const s of stocks) {
  const r=classifyStock(s);
  // Manual decisions are preserved; automatic mappings append a revision when source/rule changes.
  const result=await client.query(`insert into stock_model_industry_history(ticker,taxonomy_version,industry_key,group_key,status,tags,evidence)
   select $1::varchar,$2::text,$3::text,$4::text,$5::text,$6::jsonb,$7::jsonb where not exists (
    select 1 from stock_model_industry_current c where c.ticker=$1::varchar and (
     c.evidence->>'source'='MANUAL_REVIEW' or (c.group_key is not distinct from $4::text and c.status=$5::text and c.tags=$6::jsonb and c.evidence=$7::jsonb)))`,
   [s.ticker,TAXONOMY_VERSION,r.industryKey,r.groupKey,r.status,JSON.stringify(r.tags),JSON.stringify(r.evidence)]);
  inserted+=result.rowCount;
 }
 return {inserted,stocks:stocks.length,taxonomyVersion:TAXONOMY_VERSION,industryCount:INDUSTRIES.length,groupCount:GROUPS.length};
}

export function applyIndustryRows(rows,history,{mode='asof',businessGroup=null}={}) {
 if(!['asof','current_snapshot'].includes(mode)) throw Error('Invalid industry mode');
 if(businessGroup&&!GROUP_BY_KEY.has(businessGroup)) throw Error('Unknown model business group');
 const byTicker=new Map();
 for(const h of history) {const bucket=byTicker.get(h.ticker)??[];bucket.push(h);byTicker.set(h.ticker,bucket);}
 for(const bucket of byTicker.values()) bucket.sort((a,b)=>String(b.known_at).localeCompare(String(a.known_at))||Number(b.id)-Number(a.id));
 const dateText=v=>v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
 const output=[];
 for(const row of rows) {
  const h=(byTicker.get(row.ticker??row.entity_key)??[]).find(h=>mode==='current_snapshot'||dateText(h.available_from)<=dateText(row.trade_date));
  const g=h?.status==='classified'?GROUP_BY_KEY.get(h.group_key):null;
  if(businessGroup&&g?.key!==businessGroup) continue;
  const values=Object.fromEntries(INDUSTRY_FEATURE_NAMES.map(k=>[k,0]));
  if(g){values.model_industry_known=1;values[`model_industry_${g.industryKey}`]=1;values[`model_business_${g.key}`]=1;}
  output.push({...row,...values,model_industry_key:g?.industryKey??null,model_industry_label:g?.industryLabel??null,
   model_business_group:g?.key??null,model_business_label:g?.label??null,model_taxonomy_version:TAXONOMY_VERSION,
   model_classification_mode:mode,model_classification_status:h?.status??'unavailable_asof',model_classification_id:h?.id??null});
 }
 return output;
}

export async function attachModelIndustries(client,rows,options={}) {
 const history=(await client.query(`select id,ticker,group_key,status,known_at::text,available_from::text from stock_model_industry_history where taxonomy_version=$1 order by known_at desc,id desc`,[TAXONOMY_VERSION])).rows;
 const naver=(await client.query(`with latest as(select max(collected_at) d from stock_naver_industry_membership)
  select ticker,string_agg(distinct industry_no,',' order by industry_no) as industry_nos,
   string_agg(distinct industry_name,' | ' order by industry_name) as industry_names
  from stock_naver_industry_membership n,latest where n.collected_at=latest.d group by ticker`)).rows;
 const naverByTicker=new Map(naver.map(r=>[r.ticker,r]));
 const output=applyIndustryRows(rows,history,options).map(row=>{const n=naverByTicker.get(row.ticker??row.entity_key);return {...row,official_industry_source:'NAVER',naver_industry_known:n?1:0,naver_industry_nos:n?.industry_nos??null,naver_industry_names:n?.industry_names??null};});
 return options.excludeUnclassified===false ? output : output.filter(row=>row.naver_industry_known===1);
}
