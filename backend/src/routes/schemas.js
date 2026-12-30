import { z } from 'zod';
import { splitIds } from '../lib/utils.js';

export const ok = (data) => ({ ok: true, data });

export const idParams = z.object({ id: z.coerce.number().int().positive() });

export const queryIds = z.preprocess((v) => splitIds(v), z.array(z.number().int().positive()));

export const optionalQueryId = z.preprocess(
  (v) => (v === undefined || v === null || v === '' ? undefined : Number(v)),
  z.number().int().positive().optional(),
);

export const nullableBodyId = z.preprocess(
  (v) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return Number(v);
  },
  z.number().int().positive().nullable().optional(),
);

const nullableText = (max) => z.string().trim().max(max).nullable().optional();

export const clientRequestIdSchema = z.string().trim().min(8).max(96)
  .regex(/^[A-Za-z0-9:_-]+$/, '离线同步标识格式无效');

export const assetFilterQuery = z.object({
  keyword: z.string().trim().max(128).optional(),
  statusIds: queryIds,
  typeIds: queryIds,
  codeTypeIds: queryIds,
  departmentId: optionalQueryId,
  areaId: optionalQueryId,
  locationId: optionalQueryId,
  financeCode: z.string().trim().max(64).optional(),
  groupId: optionalQueryId,
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  sortBy: z.string().max(32).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

export const customFieldsSchema = z.array(z.object({
  fieldId: z.coerce.number().int().positive(),
  value: z.union([z.string(), z.number(), z.null()]).optional(),
})).optional();

export const createAssetSchema = z.object({
  mode: z.enum(['auto', 'manual', 'suffix']).default('auto'),
  prefixId: z.coerce.number().int().positive().optional(),
  internalCode: z.string().trim().max(64).optional(),
  internalCodeSuffix: z.string().trim().regex(/^\d{1,10}$/, '编号后缀只能是数字').optional(),
  name: z.string().trim().min(1, '资产名称不能为空').max(128),
  typeId: z.coerce.number().int().positive(),
  codeTypeId: z.coerce.number().int().positive(),
  statusId: z.coerce.number().int().positive(),
  departmentId: nullableBodyId,
  areaId: nullableBodyId,
  locationId: nullableBodyId,
  model: nullableText(128),
  financeCode: nullableText(64),
  remark: nullableText(2000),
  customFields: customFieldsSchema,
  photoAttachmentIds: z.array(z.coerce.number().int().positive()).max(30).optional(),
  clientRequestId: clientRequestIdSchema.optional(),
});

export const updateAssetSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  typeId: z.coerce.number().int().positive().optional(),
  statusId: z.coerce.number().int().positive().optional(),
  departmentId: nullableBodyId,
  areaId: nullableBodyId,
  locationId: nullableBodyId,
  model: nullableText(128),
  financeCode: nullableText(64),
  remark: nullableText(2000),
  customFields: customFieldsSchema,
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const bulkUpdateSchema = z.object({
  ids: z.array(z.coerce.number().int().positive()).min(1).max(500),
  departmentId: nullableBodyId,
  areaId: nullableBodyId,
  locationId: nullableBodyId,
  statusId: z.coerce.number().int().positive().optional(),
}).refine(
  (v) => v.departmentId !== undefined || v.areaId !== undefined || v.locationId !== undefined || v.statusId !== undefined,
  '请至少选择一项要修改的内容',
);

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(200),
});

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(72),
});

export const statusSchema = z.object({
  name: z.string().trim().min(1).max(32),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色格式应为 #RRGGBB').optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
});

export const statusUpdateSchema = z.object({
  name: z.string().trim().min(1).max(32).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, '颜色格式应为 #RRGGBB').optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const nodeSchema = z.object({
  name: z.string().trim().min(1).max(64),
  parentId: nullableBodyId,
  areaId: nullableBodyId,
  doorNo: nullableText(64),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
});

export const nodeUpdateSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  parentId: nullableBodyId,
  areaId: nullableBodyId,
  doorNo: nullableText(64),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
});

export const assetTypeSchema = z.object({
  name: z.string().trim().min(1).max(32),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
});

export const assetTypeUpdateSchema = z.object({
  name: z.string().trim().min(1).max(32).optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const codeTypeSchema = z.object({
  name: z.string().trim().min(1).max(32),
  code: z.string().trim().max(16).optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
});

export const codeTypeUpdateSchema = z.object({
  name: z.string().trim().min(1).max(32).optional(),
  code: z.string().trim().max(16).optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

const markerCoord = z.coerce.number().min(0, '坐标需为 0~1 之间的比例值').max(1, '坐标需为 0~1 之间的比例值');

export const codeTypeRenameSchema = z.object({
  name: z.string().trim().min(1).max(32),
  from: z.string().trim().min(1).max(16),
  to: z.string().trim().min(1).max(16),
});

export const createLocationSchema = nodeSchema.extend({
  // 新建位置时可直接在平面图上标出（id 为平面图 ID，x/y 为 0~1 相对坐标）。
  floorPlanMarkers: z.array(z.object({
    id: z.coerce.number().int().positive(),
    label: z.string().trim().max(64).optional(),
    x: markerCoord,
    y: markerCoord,
  })).max(50).optional(),
});

export const locationMarkersSchema = z.object({
  markers: z.array(z.object({
    id: z.coerce.number().int().positive().optional(),
    floorPlanId: z.coerce.number().int().positive().optional(),
    x: markerCoord,
    y: markerCoord,
  })).max(20),
});

export const locationMarkerSchema = z.object({
  floorPlanId: z.coerce.number().int().positive(),
  x: markerCoord,
  y: markerCoord,
});

// multipart 表单字段一律是字符串，布尔值需从 "true"/"false"/"1"/"0" 解析。
const formBoolean = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (typeof v === 'string') return ['true', '1', 'yes', 'on'].includes(v.toLowerCase());
  return v;
}, z.boolean());

export const floorPlanSchema = z.object({
  title: z.string().trim().min(1, '平面图名称不能为空').max(64),
  areaId: z.coerce.number().int().positive(),
  isPublished: formBoolean.optional(),
});

export const floorPlanUpdateSchema = z.object({
  title: z.string().trim().min(1).max(64).optional(),
  areaId: z.coerce.number().int().positive().optional(),
  isPublished: formBoolean.optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const markerSchema = z.object({
  label: z.string().trim().max(64).optional(),
  locationId: nullableBodyId,
  // 直接标注一台资产（一台资产在图上只占一个点）
  assetId: nullableBodyId,
  x: markerCoord,
  y: markerCoord,
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
});

export const markerUpdateSchema = z.object({
  label: z.string().trim().min(1, '标注名称不能为空').max(64).optional(),
  planId: z.coerce.number().int().positive().optional(),
  locationId: nullableBodyId,
  assetId: nullableBodyId,
  x: markerCoord.optional(),
  y: markerCoord.optional(),
  sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const prefixSchema = z.object({
  prefix: z.string().trim().min(1).max(16),
  nextSeq: z.coerce.number().int().min(1).optional(),
  padWidth: z.coerce.number().int().min(1).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const prefixUpdateSchema = z.object({
  name: z.string().trim().max(64).optional(),
  nextSeq: z.coerce.number().int().min(1).optional(),
  padWidth: z.coerce.number().int().min(1).max(10).optional(),
  isActive: z.boolean().optional(),
});

export const fieldSchema = z.object({
  key: z.string().trim().min(2).max(64),
  label: z.string().trim().min(1).max(64),
  dataType: z.enum(['text', 'number', 'date', 'select', 'textarea', 'attachment']),
  options: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const fieldUpdateSchema = z.object({
  label: z.string().trim().min(1).max(64).optional(),
  dataType: z.enum(['text', 'number', 'date', 'select', 'textarea', 'attachment']).optional(),
  options: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const typeTemplateSchema = z.object({
  fields: z.array(z.object({
    fieldId: z.coerce.number().int().positive(),
    required: z.boolean().optional(),
    showInList: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(99999).optional(),
  })).max(100),
});

export const groupSchema = z.object({
  name: z.string().trim().min(1).max(128),
  description: z.string().trim().max(2000).nullable().optional(),
  departmentId: nullableBodyId,
  areaId: nullableBodyId,
  locationId: nullableBodyId,
});

export const groupUpdateSchema = z.object({
  name: z.string().trim().min(1).max(128).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  departmentId: nullableBodyId,
  areaId: nullableBodyId,
  locationId: nullableBodyId,
});

export const groupMemberSchema = z.object({
  assetId: z.coerce.number().int().positive(),
});

export const userCreateSchema = z.object({
  username: z.string().trim().min(3).max(32),
  displayName: z.string().trim().max(64).optional(),
  password: z.string().min(8).max(72),
  role: z.enum(['ADMIN', 'OPERATOR']),
});

export const userUpdateSchema = z.object({
  displayName: z.string().trim().max(64).optional(),
  role: z.enum(['ADMIN', 'OPERATOR']).optional(),
  isActive: z.boolean().optional(),
}).refine((v) => Object.keys(v).length > 0, '没有需要修改的内容');

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(8).max(72),
});

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().trim().max(128).optional(),
});

export const userQuerySchema = paginationQuery.extend({
  role: z.enum(['ADMIN', 'OPERATOR']).optional(),
});
