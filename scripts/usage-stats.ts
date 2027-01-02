#!/usr/bin/env bun
import { zhHant } from '../src/i18n/zh-Hant';
import { TEMPLATE_IDS } from '../src/core/template-ids';
import { templateName } from '../src/ui/template-names';
import type { TemplateId } from '../src/templates/contract';

const days = Number(process.argv[2] ?? 30);
if (!Number.isInteger(days) || days < 1 || days > 90) throw Error('天數請填 1 到 90，例如 bun run stats 7');
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) throw Error('請先設定 CLOUDFLARE_ACCOUNT_ID 與 CLOUDFLARE_API_TOKEN（權限：Account Analytics Read），見 docs/deploy.md');

// Cloudflare may sample busy datasets; _sample_interval restores the real count.
const query = `SELECT blob1 AS event, blob2 AS template, SUM(_sample_interval) AS total
FROM reelsonbeat_usage WHERE timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY event, template FORMAT JSON`;
const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: query,
});
if (!response.ok) throw Error(`Cloudflare 查詢失敗（${response.status}）：${await response.text()}`);
const { data } = await response.json() as { data: { event: string; template: string; total: number | string }[] };

const total = (template: string, event: string) =>
  Number(data.find(row => row.template === template && row.event === event)?.total ?? 0);
const rows = [...new Set(data.map(row => row.template))]
  .map(id => ({
    模板: (TEMPLATE_IDS as readonly string[]).includes(id) ? templateName('zh-Hant', zhHant, id as TemplateId) : id,
    代號: id, 匯出成功: total(id, 'export'), 打開: total(id, 'open'),
  }))
  .sort((a, b) => b.匯出成功 - a.匯出成功 || b.打開 - a.打開);
console.log(`最近 ${days} 天`);
if (rows.length) console.table(rows);
else console.log('還沒有紀錄');
