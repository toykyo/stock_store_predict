const CRITICAL_EMPTY_STEPS = new Set([
  'sync_stock_master',
  'load_market_daily_factors',
  'load_stock_daily_snapshot',
]);

export const CURRENT_ONLY_STEPS = new Set([
  'load_kiwoom_stock_info',
  'load_kiwoom_basic_financials',
  'load_kiwoom_foreign_ownership',
  'load_kiwoom_investor_flow_ranks',
  'load_kiwoom_short_sale',
  'load_kiwoom_themes',
  'load_kiwoom_program_trading',
]);

const DEPENDENTS = {
  sync_stock_master: ['build_sector_daily_snapshot', 'build_stock_trait_profiles', 'build_feature_target_daily'],
  load_kiwoom_stock_info: ['build_sector_daily_snapshot', 'build_stock_trait_profiles', 'build_feature_target_daily'],
  load_kiwoom_basic_financials: ['build_stock_financial_daily', 'build_feature_target_daily'],
  load_market_daily_factors: ['build_macro_daily', 'build_feature_target_daily'],
  load_stock_daily_snapshot: ['build_stock_financial_daily', 'build_sector_daily_snapshot', 'build_stock_trait_profiles', 'build_feature_target_daily'],
  load_kiwoom_foreign_ownership: ['build_feature_target_daily'],
  load_kiwoom_investor_flow_ranks: ['build_feature_target_daily'],
  load_kiwoom_short_sale: ['build_feature_target_daily'],
  load_kiwoom_themes: ['build_stock_trait_profiles', 'build_feature_target_daily'],
  load_kiwoom_program_trading: ['build_feature_target_daily'],
  load_dart_disclosure_events: ['load_dart_financial_statements', 'build_stock_disclosure_daily', 'build_stock_financial_daily', 'build_feature_target_daily'],
  load_dart_financial_statements: ['build_stock_financial_daily', 'build_feature_target_daily'],
  build_stock_disclosure_daily: ['build_feature_target_daily'],
  build_stock_financial_daily: ['build_feature_target_daily'],
  build_sector_daily_snapshot: ['build_feature_target_daily'],
  build_stock_trait_profiles: ['build_feature_target_daily'],
  build_macro_daily: ['build_feature_target_daily'],
  build_feature_target_daily: ['run_prediction_models'],
};

function dependentSteps(name) {
  const found = new Set();
  const visit = (current) => {
    for (const next of DEPENDENTS[current] ?? []) {
      if (found.has(next)) continue;
      found.add(next);
      visit(next);
    }
  };
  visit(name);
  found.add('run_quality_checks');
  return found;
}

export function needsResume(step) {
  return ['planned', 'running', 'failed', 'blocked'].includes(step.status)
    || (step.status === 'empty' && CRITICAL_EMPTY_STEPS.has(step.step_name));
}

export function findResumePoint(payload) {
  for (let targetIndex = 0; targetIndex < payload.targets.length; targetIndex += 1) {
    const target = payload.targets[targetIndex];
    if (target.skipped) continue;
    const stepIndex = target.steps.findIndex(needsResume);
    if (stepIndex >= 0) return { targetIndex, stepIndex };
  }
  return null;
}

export function resetFromResumePoint(payload, point, { retainCurrentOnly = false } = {}) {
  const dirty = new Map();
  const mark = (targetIndex, name) => {
    if (!dirty.has(targetIndex)) dirty.set(targetIndex, new Set());
    dirty.get(targetIndex).add(name);
  };
  for (let targetIndex = point.targetIndex; targetIndex < payload.targets.length; targetIndex += 1) {
    const target = payload.targets[targetIndex];
    if (target.skipped) continue;
    const firstStep = targetIndex === point.targetIndex ? point.stepIndex : 0;
    for (const step of target.steps.slice(firstStep)) {
      if (!needsResume(step)) continue;
      mark(targetIndex, step.step_name);
      for (const dependent of dependentSteps(step.step_name)) {
        mark(targetIndex, dependent);
        if (dependent.startsWith('build_') || dependent === 'run_quality_checks' || dependent === 'run_prediction_models') {
          for (let later = targetIndex + 1; later < payload.targets.length; later += 1) mark(later, dependent);
        }
      }
    }
  }
  if (retainCurrentOnly) {
    for (let targetIndex = point.targetIndex; targetIndex < payload.targets.length; targetIndex += 1) {
      const target = payload.targets[targetIndex];
      if (target.skipped) continue;
      for (const step of target.steps) {
        if (dirty.get(targetIndex)?.has(step.step_name) && CURRENT_ONLY_STEPS.has(step.step_name)) {
          throw new Error(`Cannot replay historical Kiwoom snapshot ${target.trade_date} ${step.step_name}; the API has no dated lookup.`);
        }
      }
    }
  }
  for (let targetIndex = point.targetIndex; targetIndex < payload.targets.length; targetIndex += 1) {
    const target = payload.targets[targetIndex];
    if (target.skipped) continue;
    for (const step of target.steps) {
      if (!dirty.get(targetIndex)?.has(step.step_name)) continue;
      if (step.notes?.startsWith('Not selected for this targeted backfill.')
        || step.notes?.startsWith('Deferred until the final backfill date')) continue;
      step.status = 'planned';
      step.started_at = null;
      step.finished_at = null;
      step.notes = 'Waiting for resume.';
    }
  }
}
