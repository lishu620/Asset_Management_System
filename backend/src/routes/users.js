import {
  ok, idParams, resetPasswordSchema, userQuerySchema, userCreateSchema, userUpdateSchema,
} from './schemas.js';
import { parse } from '../lib/utils.js';
import {
  createUser, listUsers, resetUserPassword, updateUser,
} from '../services/userService.js';

export async function userRoutes(app) {
  const admin = app.requireRole('ADMIN');
  const routeOpts = { preHandler: admin };

  app.get('/api/admin/users', routeOpts, async (request) => {
    const query = parse(userQuerySchema, request.query);
    return ok(await listUsers(app.db, query));
  });

  app.post('/api/admin/users', routeOpts, async (request, reply) => {
    const data = parse(userCreateSchema, request.body);
    reply.code(201);
    return ok(await createUser(app.db, request.user, data));
  });

  app.patch('/api/admin/users/:id', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(userUpdateSchema, request.body);
    return ok(await updateUser(app.db, request.user, id, data));
  });

  app.post('/api/admin/users/:id/reset-password', routeOpts, async (request) => {
    const { id } = parse(idParams, request.params);
    const data = parse(resetPasswordSchema, request.body);
    return ok(await resetUserPassword(app.db, request.user, id, data.newPassword));
  });
}
