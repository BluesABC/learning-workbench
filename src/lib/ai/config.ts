// Server configuration only; no secret is returned to the browser.
export function modelConfig(env: Record<string, string | undefined> = process.env) {
  const apiKey = (env.AI_API_KEY || env.OPENAI_API_KEY || '').trim();
  const model = (env.AI_MODEL || env.OPENAI_MODEL || '').trim();
  const baseURL = (env.AI_BASE_URL || env.OPENAI_BASE_URL || 'https://api.openai.com/v1')
    .trim()
    .replace(/\/+$/, '');
  const backupModel = (env.AI_BACKUP_MODEL || env.OPENAI_BACKUP_MODEL || '').trim();
  let validURL = false;
  try {
    const u = new URL(baseURL);
    validURL = ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password;
  } catch {}
  return { apiKey, model, baseURL, backupModel, configured: Boolean(apiKey && model && validURL) };
}
