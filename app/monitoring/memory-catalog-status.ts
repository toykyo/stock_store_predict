import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { VariableRow } from '../operations/data/variable-catalog';

// Read the existing nightly report only; never launch a collector during a request.
export async function attachMemoryCollectionStatus(rows: VariableRow[]) {
  try {
    const report=JSON.parse(await readFile(path.resolve(process.cwd(),'../forex-factory-collector/artifacts/memory-spot/latest-status.json'),'utf8'));
    for (const [key,page] of [['semiconductor_dram_price_spot','dram'],['semiconductor_nand_price_spot','flash']]) {
      const row=rows.find(r=>r.key===key);
      const result=report.trendforce?.pages?.find((p: {page:string;status:string})=>p.page===page);
      if (!row || result?.status!=='success') continue;
      row.source='TrendForce / DRAMeXchange · nightly 원본 수집 보고';
      row.collection=row.models?'원본 수집 보고 있음 / 모델 사용 중':'원본 수집 보고 있음 / 학습 미연결';
      row.date+=` / 원본 수집 확인 ${String(report.trendforce.finished_at_utc??report.collected_at_utc??'').slice(0,10)}`;
      row.availability=`${page==='dram'?'DRAM':'NAND 관련 Flash'} 원본 ${result.rows}행 · 대표 가격 입력과 별도`;
      if(!row.models) row.reason='원본은 별도 저장소에 누적 중이며 현재 활성 모델의 현물가격 입력에는 연결되지 않음';
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[variable-catalog] Memory collection report could not be read');
  }
  return rows;
}
