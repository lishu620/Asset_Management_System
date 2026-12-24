import jwt from '@fastify/jwt';
import { forbidden, unauthorized } from '../lib/utils.js';

export async function registerAuth(app) {
  await app.register(jwt, {
    secret: app.config.jwtSecret,
    sign: { expiresIn: app.config.jwtExpiresIn },
  });

  app.decorate('authenticate', async (request) => {
    let payload;
    try {
      payload = await request.jwtVerify();
    } catch {
      throw unauthorized('登录已过期，请重新登录');
    }
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) throw unauthorized();
    const row = await app.db('users').where({ id }).first();
    if (!row || !(row.is_active === true || row.is_active === 1)) {
      throw unauthorized('账号不存在或已停用');
    }
    request.user = {
      id: Number(row.id),
      username: row.username,
      displayName: row.display_name,
      role: row.role,
    };
    request.authPayload = payload;
  });

  app.decorate('requireRole', (...roles) => async (request, reply) => {
    await app.authenticate(request, reply);
    if (!roles.includes(request.user.role)) throw forbidden();
  });
}

export function signToken(app, user) {
  return app.jwt.sign({ sub: String(user.id), role: user.role });
}
