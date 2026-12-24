import { ok, changePasswordSchema, loginSchema } from './schemas.js';
import { parse } from '../lib/utils.js';
import { changeOwnPassword, getUserById, loginUser } from '../services/userService.js';
import { signToken } from '../middleware/auth.js';

export function permissionsFor(role) {
  return {
    assetWrite: role === 'OPERATOR',
    dictionaryWrite: role === 'OPERATOR',
    userManage: role === 'ADMIN',
    assetRead: true,
  };
}

export async function authRoutes(app) {
  app.post('/api/auth/login', {
    config: { rateLimit: { max: app.config.loginRateLimit, timeWindow: '1 minute' } },
  }, async (request) => {
    const data = parse(loginSchema, request.body);
    const user = await loginUser(app.db, data.username, data.password);
    const token = signToken(app, user);
    return ok({ token, user: { ...user, permissions: permissionsFor(user.role) } });
  });

  app.get('/api/auth/me', { preHandler: app.authenticate }, async (request) => {
    const user = await getUserById(app.db, request.user.id);
    return ok({ ...user, permissions: permissionsFor(user.role) });
  });

  app.post('/api/auth/change-password', { preHandler: app.authenticate }, async (request) => {
    const data = parse(changePasswordSchema, request.body);
    await changeOwnPassword(app.db, request.user, data.oldPassword, data.newPassword);
    return ok({ changed: true });
  });
}
