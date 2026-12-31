import knexLib from 'knex';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';

export function buildKnex(config) {
  const isSqlite = config.dbClient === 'sqlite' || config.dbClient === 'better-sqlite3';
  if (isSqlite) {
    fs.mkdirSync(path.dirname(config.sqliteFile), { recursive: true });
  }
  return knexLib({
    client: isSqlite ? 'better-sqlite3' : 'mysql2',
    connection: isSqlite
      ? { filename: config.sqliteFile }
      : {
          host: config.dbHost,
          port: config.dbPort,
          user: config.dbUser,
          password: config.dbPassword,
          database: config.dbName,
          charset: 'utf8mb4',
          timezone: 'Z',
        },
    useNullAsDefault: isSqlite,
    pool: isSqlite
      ? { min: 1, max: 1 }
      : { min: config.dbPoolMin, max: config.dbPoolMax },
    acquireConnectionTimeout: 15000,
  });
}

const migrations = [
  {
    name: '001_init',
    async up(knex) {
      await knex.schema.createTable('users', (t) => {
        t.bigIncrements('id').primary();
        t.string('username', 64).notNullable().unique();
        t.string('password_hash', 255).notNullable();
        t.string('display_name', 64).notNullable();
        t.string('role', 16).notNullable();
        t.boolean('is_active').notNullable().defaultTo(true);
        t.timestamp('last_login_at').nullable();
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.bigInteger('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.index(['role'], 'idx_users_role');
      });

      await knex.schema.createTable('statuses', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 32).notNullable().unique();
        t.string('color', 16).notNullable().defaultTo('#409EFF');
        t.integer('sort_order').notNullable().defaultTo(0);
        t.boolean('is_active').notNullable().defaultTo(true);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      });

      await knex.schema.createTable('departments', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 64).notNullable();
        t.bigInteger('parent_id').unsigned().nullable().references('id').inTable('departments').onDelete('RESTRICT');
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['parent_id'], 'idx_departments_parent');
        t.index(['name'], 'idx_departments_name');
      });

      await knex.schema.createTable('areas', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 64).notNullable();
        t.bigInteger('parent_id').unsigned().nullable().references('id').inTable('areas').onDelete('RESTRICT');
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['parent_id'], 'idx_areas_parent');
      });

      await knex.schema.createTable('locations', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 64).notNullable();
        t.bigInteger('parent_id').unsigned().nullable().references('id').inTable('locations').onDelete('RESTRICT');
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['parent_id'], 'idx_locations_parent');
      });

      await knex.schema.createTable('asset_types', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 32).notNullable().unique();
        t.string('code', 32).notNullable().unique();
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      });

      await knex.schema.createTable('field_definitions', (t) => {
        t.bigIncrements('id').primary();
        t.string('field_key', 64).notNullable().unique();
        t.string('label', 64).notNullable();
        t.string('data_type', 16).notNullable().defaultTo('text');
        t.text('options_json').nullable();
        t.boolean('is_active').notNullable().defaultTo(true);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      });

      await knex.schema.createTable('type_field_templates', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('asset_type_id').unsigned().notNullable().references('id').inTable('asset_types').onDelete('CASCADE');
        t.bigInteger('field_definition_id').unsigned().notNullable().references('id').inTable('field_definitions').onDelete('CASCADE');
        t.boolean('required').notNullable().defaultTo(false);
        t.boolean('show_in_list').notNullable().defaultTo(true);
        t.integer('sort_order').notNullable().defaultTo(0);
        t.unique(['asset_type_id', 'field_definition_id'], 'uq_type_field');
      });

      await knex.schema.createTable('prefixes', (t) => {
        t.bigIncrements('id').primary();
        t.string('prefix', 16).notNullable().unique();
        t.string('name', 64).notNullable();
        t.bigInteger('next_seq').unsigned().notNullable().defaultTo(1);
        t.integer('pad_width').notNullable().defaultTo(4);
        t.boolean('is_active').notNullable().defaultTo(true);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      });

      await knex.schema.createTable('assets', (t) => {
        t.bigIncrements('id').primary();
        t.string('internal_code', 64).notNullable().unique();
        t.string('finance_code', 64).nullable();
        t.string('name', 128).notNullable();
        t.bigInteger('asset_type_id').unsigned().notNullable().references('id').inTable('asset_types').onDelete('RESTRICT');
        t.bigInteger('status_id').unsigned().notNullable().references('id').inTable('statuses').onDelete('RESTRICT');
        t.bigInteger('department_id').unsigned().nullable().references('id').inTable('departments').onDelete('SET NULL');
        t.bigInteger('area_id').unsigned().nullable().references('id').inTable('areas').onDelete('SET NULL');
        t.bigInteger('location_id').unsigned().nullable().references('id').inTable('locations').onDelete('SET NULL');
        t.string('model', 128).nullable();
        t.text('remark').nullable();
        t.bigInteger('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.bigInteger('updated_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.bigInteger('deleted_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.timestamp('deleted_at').nullable();
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['finance_code'], 'idx_assets_finance_code');
        t.index(['status_id'], 'idx_assets_status');
        t.index(['asset_type_id'], 'idx_assets_type');
        t.index(['department_id'], 'idx_assets_department');
        t.index(['area_id'], 'idx_assets_area');
        t.index(['location_id'], 'idx_assets_location');
        t.index(['deleted_at'], 'idx_assets_deleted');
        t.index(['name'], 'idx_assets_name');
      });

      await knex.schema.createTable('asset_field_values', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('asset_id').unsigned().notNullable().references('id').inTable('assets').onDelete('CASCADE');
        t.bigInteger('field_definition_id').unsigned().notNullable().references('id').inTable('field_definitions').onDelete('RESTRICT');
        t.text('value_text').nullable();
        t.unique(['asset_id', 'field_definition_id'], 'uq_asset_field');
      });

      await knex.schema.createTable('asset_groups', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 128).notNullable();
        t.text('description').nullable();
        t.bigInteger('department_id').unsigned().nullable().references('id').inTable('departments').onDelete('SET NULL');
        t.bigInteger('area_id').unsigned().nullable().references('id').inTable('areas').onDelete('SET NULL');
        t.bigInteger('location_id').unsigned().nullable().references('id').inTable('locations').onDelete('SET NULL');
        t.bigInteger('primary_asset_id').unsigned().nullable().references('id').inTable('assets').onDelete('SET NULL');
        t.bigInteger('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['name'], 'idx_groups_name');
      });

      await knex.schema.createTable('asset_group_members', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('group_id').unsigned().notNullable().references('id').inTable('asset_groups').onDelete('CASCADE');
        t.bigInteger('asset_id').unsigned().notNullable().references('id').inTable('assets').onDelete('CASCADE').unique();
        t.timestamp('joined_at').notNullable().defaultTo(knex.fn.now());
        t.index(['group_id'], 'idx_group_members_group');
      });

      await knex.schema.createTable('attachments', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('asset_id').unsigned().nullable().references('id').inTable('assets').onDelete('CASCADE');
        t.string('kind', 16).notNullable().defaultTo('photo');
        t.string('file_name', 255).notNullable();
        t.string('object_key', 255).notNullable().unique();
        t.string('content_type', 128).notNullable();
        t.bigInteger('size').unsigned().notNullable();
        t.bigInteger('uploaded_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.index(['asset_id', 'kind'], 'idx_attachments_asset');
      });

      await knex.schema.createTable('operation_logs', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('asset_id').unsigned().nullable().references('id').inTable('assets').onDelete('SET NULL');
        t.bigInteger('actor_id').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.string('actor_name', 64).notNullable();
        t.string('action', 32).notNullable();
        t.text('changes_json').nullable();
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.index(['asset_id', 'created_at'], 'idx_logs_asset');
        t.index(['created_at'], 'idx_logs_time');
      });
    },
  },
  {
    name: '002_dynamic_types_and_area_locations',
    async up(knex) {
      const isSqlite = knex.client.config.client === 'better-sqlite3';
      await knex.schema.alterTable('asset_types', (t) => {
        t.boolean('is_active').notNullable().defaultTo(true);
      });
      await knex.schema.alterTable('locations', (t) => {
        // 存量位置允许暂未归属区域，新数据由接口强制要求区域
        if (isSqlite) {
          t.bigInteger('area_id').unsigned().nullable();
        } else {
          t.bigInteger('area_id').unsigned().nullable()
            .references('id').inTable('areas').onDelete('RESTRICT');
        }
        t.index(['area_id'], 'idx_locations_area');
      });
    },
  },
  {
    name: '003_offline_sync_idempotency',
    async up(knex) {
      const isSqlite = knex.client.config.client === 'better-sqlite3';
      if (!(await knex.schema.hasColumn('assets', 'client_request_id'))) {
        await knex.schema.alterTable('assets', (t) => {
          t.string('client_request_id', 96).nullable();
        });
      }
      if (!(await knex.schema.hasColumn('attachments', 'client_request_id'))) {
        await knex.schema.alterTable('attachments', (t) => {
          t.string('client_request_id', 96).nullable();
        });
      }
      if (isSqlite) {
        await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS uq_assets_client_request_id ON assets (client_request_id)');
        await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS uq_attachments_client_request_id ON attachments (client_request_id)');
      } else {
        await knex.raw('ALTER TABLE assets ADD UNIQUE INDEX uq_assets_client_request_id (client_request_id)');
        await knex.raw('ALTER TABLE attachments ADD UNIQUE INDEX uq_attachments_client_request_id (client_request_id)');
      }
    },
  },
  {
    name: '004_location_door_no',
    async up(knex) {
      if (!(await knex.schema.hasColumn('locations', 'door_no'))) {
        await knex.schema.alterTable('locations', (t) => {
          t.string('door_no', 64).nullable();
        });
      }
    },
  },
  {
    name: '005_asset_code_reuse',
    async up(knex) {
      // 删除资产时把原编号归档到 deleted_internal_code，并让 internal_code 让位，
      // 从而允许删除后的编号重新使用；历史记录仍在 assets / operation_logs 中保留。
      if (!(await knex.schema.hasColumn('assets', 'deleted_internal_code'))) {
        await knex.schema.alterTable('assets', (t) => {
          t.string('deleted_internal_code', 64).nullable();
        });
      }
      const deletedRows = await knex('assets')
        .whereNotNull('deleted_at')
        .whereNull('deleted_internal_code')
        .select('id', 'internal_code');
      for (const row of deletedRows) {
        const original = String(row.internal_code || '');
        const suffix = `__DEL_${row.id}`;
        const archived = `${original.slice(0, Math.max(0, 64 - suffix.length))}${suffix}`;
        await knex('assets').where({ id: row.id }).update({
          deleted_internal_code: original,
          internal_code: archived,
        });
      }
    },
  },
  {
    name: '006_code_types',
    async up(knex) {
      // 编号类型（电脑编号 / 打印机编号 / 仪器编号 / 仪器主机编号…）：
      // 资产必须归属一个编号类型，内部编号在类型内唯一；财务编号跨类型可重复。
      await knex.schema.createTable('code_types', (t) => {
        t.bigIncrements('id').primary();
        t.string('name', 32).notNullable().unique();
        t.string('code', 16).nullable();
        t.boolean('is_active').notNullable().defaultTo(true);
        t.integer('sort_order').notNullable().defaultTo(0);
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
      });
      if (!(await knex.schema.hasColumn('assets', 'code_type_id'))) {
        await knex.schema.alterTable('assets', (t) => {
          t.bigInteger('code_type_id').unsigned().nullable().references('id').inTable('code_types').onDelete('RESTRICT');
          t.index(['code_type_id'], 'idx_assets_code_type');
        });
      }
      const existing = await knex('code_types').count({ c: '*' }).first();
      if (Number(existing.c) === 0) {
        await knex('code_types').insert([
          { name: '电脑编号', code: 'PC', sort_order: 10 },
          { name: '打印机编号', code: 'PRINTER', sort_order: 20 },
          { name: '显示器编号', code: 'MONITOR', sort_order: 30 },
          { name: '仪器编号', code: 'INSTRUMENT', sort_order: 40 },
          { name: '仪器主机编号', code: 'INSTRUMENT_HOST', sort_order: 50 },
        ]);
      }
      // 旧数据归入第一个编号类型，保证已有资产的编号行为不变。
      const fallback = await knex('code_types').orderBy('id').first('id');
      await knex('assets').whereNull('code_type_id').update({ code_type_id: fallback.id });

      // 内部编号改为“编号类型内唯一”：001_init 在 SQLite 里建的是列级 UNIQUE(internal_code)，
      // MySQL 里是约束名 assets_internal_code_unique 的列级 UNIQUE。两种都改成普通索引，
      // 再用 (code_type_id, internal_code) 唯一索引约束“编号类型内唯一”。
      await knex.schema.alterTable('assets', (t) => {
        t.dropUnique(['internal_code']);
      }).catch(() => {});
      if (knex.client.config.client === 'better-sqlite3') {
        await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS uq_assets_code_type_internal_code ON assets (code_type_id, internal_code)');
      } else {
        const existingIndexes = await knex.raw("SHOW INDEX FROM assets WHERE Key_name = 'uq_assets_code_type_internal_code'");
        if (!(existingIndexes?.[0] || []).length) {
          await knex.raw('ALTER TABLE assets ADD UNIQUE INDEX uq_assets_code_type_internal_code (code_type_id, internal_code)');
        }
      }
    },
  },
  {
    name: '007_floor_plans',
    async up(knex) {
      // 机构平面图：每张图是一张底图（附件 table 中 kind=floorplan），标注点把位置链接到图上坐标。
      await knex.schema.createTable('floor_plans', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('area_id').unsigned().notNullable().references('id').inTable('areas').onDelete('RESTRICT');
        t.string('title', 64).notNullable();
        t.bigInteger('attachment_id').unsigned().notNullable().references('id').inTable('attachments').onDelete('RESTRICT');
        t.boolean('is_published').notNullable().defaultTo(false);
        t.bigInteger('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
        t.index(['area_id'], 'idx_floor_plans_area');
      });
      await knex.schema.createTable('floor_plan_markers', (t) => {
        t.bigIncrements('id').primary();
        t.bigInteger('floor_plan_id').unsigned().notNullable().references('id').inTable('floor_plans').onDelete('CASCADE');
        t.string('label', 64).notNullable();
        t.decimal('x', 7, 5).notNullable();
        t.decimal('y', 7, 5).notNullable();
        t.integer('sort_order').notNullable().defaultTo(0);
        // 标注跟随的位置（若该位置之后被删除，标注变为“未关联”并保留在图上）
        t.bigInteger('location_id').unsigned().nullable().references('id').inTable('locations').onDelete('SET NULL');
        t.bigInteger('created_by').unsigned().nullable().references('id').inTable('users').onDelete('SET NULL');
        t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      });
    },
  },
  {
    name: '008_floor_plan_asset_markers',
    async up(knex) {
      // 标注点直接挂到具体资产：一台资产对应图上一个点。
      // 资产被删除时标注保留但变为“未关联资产”，避免图上散架。
      if (!(await knex.schema.hasColumn('floor_plan_markers', 'asset_id'))) {
        await knex.schema.alterTable('floor_plan_markers', (t) => {
          t.bigInteger('asset_id').unsigned().nullable().references('id').inTable('assets').onDelete('SET NULL');
        });
        await knex.schema.alterTable('floor_plan_markers', (t) => {
          t.index(['asset_id'], 'idx_floor_plan_markers_asset');
        });
      }
      if (!(await knex.schema.hasColumn('floor_plan_markers', 'kind'))) {
        // 'room' = 房间/位置标注，'asset' = 单台资产标注；历史数据都是房间标注。
        await knex.schema.alterTable('floor_plan_markers', (t) => {
          t.string('kind', 16).notNullable().defaultTo('room');
        });
      }
      // 同一张图上同一个资产只允许一个标注点。
      const isSqlite = knex.client.config.client === 'better-sqlite3';
      if (isSqlite) {
        await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS uq_floor_plan_markers_asset ON floor_plan_markers (floor_plan_id, asset_id) WHERE asset_id IS NOT NULL');
      } else {
        const rows = await knex.raw(
          "SELECT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'floor_plan_markers' AND index_name = 'uq_floor_plan_markers_asset'",
        );
        const exists = Array.isArray(rows) && rows[0] && rows[0].length > 0;
        if (!exists) {
          await knex.raw('ALTER TABLE floor_plan_markers ADD UNIQUE INDEX uq_floor_plan_markers_asset (floor_plan_id, asset_id)');
        }
      }
    },
  },
  {
    name: '009_internal_code_repeat_and_drop_code_types',
    async up(knex) {
      // 内部编号允许重复（旧账里存在同号记录），编号类型概念取消：
      // 1) 去掉 (code_type_id, internal_code) 唯一索引，改为普通索引加速按编号查找；
      // 2) 扩展字段可关联到另一个「扩展字段」（如“仪器编号”下拉直接读取“仪器”类型资产的编号），
      //    避免人工输入出错；关联值存的是被引用资产的主键集合，来源资产编号变化时自动同步。
      const isSqlite = knex.client.config.client === 'better-sqlite3';
      if (isSqlite) {
        await knex.raw('DROP INDEX IF EXISTS uq_assets_code_type_internal_code');
        await knex.raw('CREATE INDEX IF NOT EXISTS idx_assets_internal_code ON assets (internal_code)');
      } else {
        const rows = await knex.raw(
          "SELECT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'assets' AND index_name = 'uq_assets_code_type_internal_code'",
        );
        if (Array.isArray(rows) && rows[0] && rows[0].length > 0) {
          await knex.raw('ALTER TABLE assets DROP INDEX uq_assets_code_type_internal_code');
        }
        const plain = await knex.raw(
          "SELECT index_name FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'assets' AND index_name = 'idx_assets_internal_code'",
        );
        if (!(Array.isArray(plain) && plain[0] && plain[0].length > 0)) {
          await knex.raw('ALTER TABLE assets ADD INDEX idx_assets_internal_code (internal_code)');
        }
      }
      if (!(await knex.schema.hasColumn('field_definitions', 'ref_asset_type_id'))) {
        await knex.schema.alterTable('field_definitions', (t) => {
          // 该字段从一个资产类型里取编号（如“仪器编号”取“C类仪器”的编号），值存被引用资产 ID
          t.bigInteger('ref_asset_type_id').unsigned().nullable();
        });
      }
      if (!(await knex.schema.hasColumn('field_definitions', 'ref_field_key'))) {
        await knex.schema.alterTable('field_definitions', (t) => {
          // internal_code / finance_code / 目标类型扩展字段的 field_key
          t.string('ref_field_key', 64).nullable();
        });
      }
    },
  },
];

export const defaultStatuses = [
  { name: '使用中', color: '#16A34A', sort_order: 10 },
  { name: '闲置', color: '#0EA5E9', sort_order: 20 },
  { name: '维修中', color: '#F59E0B', sort_order: 30 },
  { name: '退役', color: '#64748B', sort_order: 40 },
  { name: '报废', color: '#DC2626', sort_order: 50 },
];

export const defaultTypes = [
  { name: '主机', code: 'HOST', sort_order: 10 },
  { name: '显示器', code: 'MONITOR', sort_order: 20 },
  { name: '打印机', code: 'PRINTER', sort_order: 30 },
  { name: '仪器', code: 'INSTRUMENT', sort_order: 40 },
];

export async function initDb(knex, config, logger = console) {
  if (knex.client.config.client === 'better-sqlite3') {
    await knex.raw('PRAGMA foreign_keys = ON');
  }
  const hasMigrations = await knex.schema.hasTable('app_migrations');
  if (!hasMigrations) {
    await knex.schema.createTable('app_migrations', (t) => {
      t.string('name', 128).primary();
      t.timestamp('applied_at').notNullable().defaultTo(knex.fn.now());
    });
  }
  const appliedRows = await knex('app_migrations').select('name');
  const applied = new Set(appliedRows.map((r) => r.name));
  for (const migration of migrations) {
    if (applied.has(migration.name)) continue;
    logger.info?.(`[db] applying migration ${migration.name}`);
    await migration.up(knex);
    await knex('app_migrations').insert({ name: migration.name });
  }
  await seedDefaults(knex, config, logger);
}

export async function seedDefaults(knex, config, logger = console) {
  if (Number((await knex('statuses').count({ c: '*' }).first()).c) === 0) {
    await knex('statuses').insert(defaultStatuses);
    logger.info?.('[db] seeded default statuses');
  }
  if (Number((await knex('asset_types').count({ c: '*' }).first()).c) === 0) {
    await knex('asset_types').insert(defaultTypes);
    logger.info?.('[db] seeded default asset types');
  }
  if (Number((await knex('prefixes').count({ c: '*' }).first()).c) === 0) {
    await knex('prefixes').insert({
      prefix: config.seedDefaultPrefix.toUpperCase(),
      name: '默认资产编号',
      next_seq: 1,
      pad_width: 4,
      is_active: true,
    });
  }

  const users = await knex('users').select('id', 'role', 'is_active');
  if (users.length === 0) {
    const adminHash = await bcrypt.hash(config.adminPassword, 10);
    const operatorHash = await bcrypt.hash(config.operatorPassword, 10);
    await knex('users').insert({
      username: config.adminUsername,
      password_hash: adminHash,
      display_name: config.adminDisplayName,
      role: 'ADMIN',
      is_active: true,
    });
    if (config.operatorUsername !== config.adminUsername) {
      await knex('users').insert({
        username: config.operatorUsername,
        password_hash: operatorHash,
        display_name: config.operatorDisplayName,
        role: 'OPERATOR',
        is_active: true,
      });
    }
    logger.warn?.('[db] 已创建初始账号，请登录后立即修改密码');
  }
}

export async function waitForDb(knex, logger = console, attempts = 30, delayMs = 2000) {
  let lastError;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      await knex.raw('select 1 as ok');
      return;
    } catch (err) {
      lastError = err;
      logger.warn?.(`[db] waiting for database (${i}/${attempts}): ${err.message}`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

export function isDuplicateError(err) {
  if (!err) return false;
  if (err.code === 'ER_DUP_ENTRY' || err.errno === 1062) return true;
  if (String(err.code || '').startsWith('SQLITE_CONSTRAINT')) {
    return /unique/i.test(String(err.message));
  }
  return /duplicate entry|unique constraint/i.test(String(err.message));
}

export function isForeignKeyError(err) {
  if (!err) return false;
  return err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451 ||
    /FOREIGN KEY constraint failed/i.test(String(err.message));
}
