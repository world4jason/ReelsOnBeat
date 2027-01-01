const key = 'reelsonbeat.trial.choice.v1';
let chosen = false;

export function preferTrial() {
  try { return !chosen && localStorage.getItem(key) !== '1'; }
  catch { return !chosen; }
}

export function markTrialChoiceMade() {
  chosen = true;
  try { localStorage.setItem(key, '1'); } catch {}
}

export function resetTrialChoice() {
  chosen = false;
  try { localStorage.removeItem(key); } catch {}
}
