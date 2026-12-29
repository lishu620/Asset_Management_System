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
      // <img>/<a download> 这类浏览器直接发起的请求带不了 Authorization 头，
      // 仅对图片类 GET 接口允许用 ?token= 传入同一个 JWT（其他接口一律只认 Bearer 头）。
      const queryToken = request.query?.token;
      const isMediaGet = request.method === 'GET' && /\/(image|content)$/.test(request.url.split('?')[0]);
      if (isMediaGet && typeof queryToken === 'string' && queryToken) {
        try {
          payload = await request.server.jwt.verify(queryToken);
        } catch {
          throw unauthorized('登录已过期，请重新登录');
        }
      } else {
        throw unauthorized('登录已过期，请重新登录');
      }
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
