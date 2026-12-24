import {
  ok, groupMemberSchema, groupSchema, groupUpdateSchema, idParams,
} from './schemas.js';
import { parse } from '../lib/utils.js';
import {
  addMember, createGroup, deleteGroup, removeMember, setPrimary, updateGroup,
} from '../services/groupService.js';

export async function groupRoutes(app) {
  const operator = app.requireRole('OPERATOR');

  app.post('/api/admin/groups', { preHandler: operator }, async (request, reply) => {
    const data = parse(groupSchema, request.body);
    reply.code(201);
    return ok(await createGroup(app.db, request.user, data));
  });

  app.patch('/api/admin/groups/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(groupUpdateSchema, request.body);
    return ok(await updateGroup(app.db, request.user, id, data));
  });

  app.delete('/api/admin/groups/:id', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    return ok(await deleteGroup(app.db, id));
  });

  app.post('/api/admin/groups/:id/members', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(groupMemberSchema, request.body);
    return ok(await addMember(app.db, request.user, id, data));
  });

  app.delete('/api/admin/groups/:id/members/:assetId', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const assetId = parse(groupMemberSchema.shape.assetId, request.params.assetId);
    return ok(await removeMember(app.db, request.user, id, Number(assetId)));
  });

  app.post('/api/admin/groups/:id/primary', { preHandler: operator }, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(groupMemberSchema, request.body);
    return ok(await setPrimary(app.db, request.user, id, data));
  });
}
