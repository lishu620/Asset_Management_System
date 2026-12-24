import { notFound, toIso } from '../lib/utils.js';

export async function writeLog(trx, { assetId, actorId, actorName, action, changes }) {
  await trx('operation_logs').insert({
    asset_id: assetId || null,
    actor_id: actorId || null,
    actor_name: actorName || '系统',
    action,
    changes_json: changes == null ? null : JSON.stringify(changes),
  });
}

export async function listAssetHistory(db, assetId, { page, pageSize, offset }) {
  const asset = await db('assets').where({ id: assetId }).first('id');
  if (!asset) throw notFound('资产不存在');
  const countRow = await db('operation_logs').where({ asset_id: assetId }).count({ c: '*' }).first();
  const rows = await db('operation_logs')
    .where({ asset_id: assetId })
    .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }])
    .limit(pageSize)
    .offset(offset);
  return {
    items: rows.map((row) => {
      let changes = null;
      if (row.changes_json) {
        try { changes = JSON.parse(row.changes_json); } catch { changes = null; }
      }
      return {
        id: Number(row.id),
        action: row.action,
        actorName: row.actor_name,
        changes,
        createdAt: toIso(row.created_at),
      };
    }),
    total: Number(countRow.c),
    page,
    pageSize,
  };
}
