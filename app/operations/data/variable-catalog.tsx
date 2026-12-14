"use client";
import { useState } from 'react';

export type VariableRow = {
  key: string; name: string; scope: string; source: string; cadence: string;
  collection: string; date: string; availability: string; reason: string;
  models: number; sectors: string[];
  users: { version: string; sector: string | null; ticker: string | null; horizon: number }[];
};

export default function VariableCatalog({ rows }: { rows: VariableRow[] }) {
  const [search,setSearch] = useState('');
  const [scope,setScope] = useState('전체');
  const [usage,setUsage] = useState('전체');
  const [page,setPage] = useState(0);
  const filtered=rows.filter(r => (scope==='전체'||r.scope===scope) &&
    (usage==='전체'||(usage==='사용 중'?r.models>0:r.models===0)) &&
    `${r.key} ${r.name} ${r.source} ${r.sectors.join(' ')} ${r.users.map(u=>`${u.sector} ${u.ticker}`).join(' ')}`.toLowerCase().includes(search.toLowerCase()));
  const pages=Math.max(1,Math.ceil(filtered.length/20));
  return <section className="panel">
    <div className="panel-header"><div><p className="eyebrow">VARIABLE CATALOG</p><h2>변수 수집 및 모델 사용 현황</h2>
      <p>활성 모델의 실제 입력 목록과 DB 적재 상태를 조회합니다. 수집된 변수라도 모든 모델에서 사용하지는 않습니다.</p>
      <small>학습 입력의 날짜는 최신 일자 파티션 기준입니다. 수집 기록 날짜는 업종 관측·반도체 전용 테이블 기준이며, 원본 발표일과 다를 수 있습니다.</small>
    </div></div>
    <div className="factor-controls" style={{flexWrap:'wrap',marginBottom:16}}>
      <input aria-label="변수 검색" placeholder="변수·설정 업종 검색" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} />
      <select aria-label="변수 구분" value={scope} onChange={e=>{setScope(e.target.value);setPage(0);}}>{['전체',...new Set(rows.map(r=>r.scope))].map(v=><option key={v}>{v}</option>)}</select>
      <select aria-label="모델 사용 여부" value={usage} onChange={e=>{setUsage(e.target.value);setPage(0);}}>{['전체','사용 중','미사용'].map(v=><option key={v}>{v}</option>)}</select>
      <span>{filtered.length}개 변수 · 실제 사용 {rows.filter(r=>r.models>0).length}개</span>
    </div>
    <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',minWidth:1050,textAlign:'left'}}>
      <thead style={{background:'#1d382e',color:'white'}}><tr>{['변수 / 의미','구분 / 적용 업종','출처 / 주기','수집 현황 / 날짜','실제 모델 사용 / 미사용 사유'].map(v=><th key={v} style={{padding:12}}>{v}</th>)}</tr></thead>
      <tbody>{filtered.slice(page*20,page*20+20).map(r=><tr key={r.key} style={{borderBottom:'1px solid #d4d9cc',verticalAlign:'top'}}>
        <td style={{padding:12,maxWidth:280,overflowWrap:'anywhere'}}><strong>{r.name}</strong><br/><small>{r.key}</small></td>
        <td style={{padding:12}}>{r.scope}{r.sectors.length>0&&<details><summary>설정상 적용 {r.sectors.length}업종</summary><small>{r.sectors.join(', ')}</small></details>}</td>
        <td style={{padding:12,maxWidth:220,overflowWrap:'anywhere'}}>{r.source}<br/><small>{r.cadence}</small></td>
        <td style={{padding:12}}><strong>{r.collection}</strong><br/><small>{r.date}</small><br/><small>{r.availability}</small></td>
        <td style={{padding:12,maxWidth:350}}>{r.models>0?<ModelUsage feature={r.key} count={r.models} />:<strong>활성 모델 입력에 없음</strong>}<small style={{display:'block',marginTop:6}}>{r.reason}</small></td>
      </tr>)}</tbody>
    </table></div>
    {filtered.length===0&&<p>조건에 맞는 변수가 없습니다.</p>}
    <div className="factor-controls" style={{marginTop:16}}><button disabled={page===0} onClick={()=>setPage(page-1)}>이전</button><span>{page+1} / {pages}</span><button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>다음</button></div>
    <p>미사용 원인은 학습 로그에 기록되지 않은 경우 단정하지 않습니다. 재무 통과 필터에서만 쓰이는 항목은 모델 입력 사용 건수에 포함되지 않습니다.</p>
  </section>;
}

function ModelUsage({feature,count}:{feature:string;count:number}) {
  const [users,setUsers]=useState<VariableRow['users']|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  async function load() {
    if(users || loading) return;
    setLoading(true);setError(false);
    try {
      const result=await fetch(`/api/monitoring/variable-models?feature=${encodeURIComponent(feature)}`);
      if(!result.ok) throw new Error('조회 실패');
      setUsers(await result.json());
    } catch { setError(true); } finally { setLoading(false); }
  }
  return <details onToggle={e=>{if(e.currentTarget.open) void load();}}>
    <summary>활성 모델 {count}개에서 사용</summary>
    {loading&&<p role="status">모델 목록 조회 중…</p>}
    {error&&<p>조회하지 못했습니다. <button onClick={()=>void load()}>다시 시도</button></p>}
    <div style={{maxHeight:240,overflow:'auto'}}>{users?.map(u=><p key={u.version} style={{overflowWrap:'anywhere'}}><strong>{u.sector??'업종 미기록'} · {u.ticker??'업종 전체'} · {u.horizon}D</strong><br/><small>{u.version}</small></p>)}</div>
  </details>;
}
