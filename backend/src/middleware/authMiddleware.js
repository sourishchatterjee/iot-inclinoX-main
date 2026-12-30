// Strict JWT Authentication Middleware
export function authenticate(fastify) {
  return async (req, reply) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return reply.status(401).send({
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Authentication required. Missing Bearer token.',
        });
      }
      const token = authHeader.split(' ')[1];
      if (!token) {
        return reply.status(401).send({
          statusCode: 401,
          error: 'Unauthorized',
          message: 'Authentication required. Invalid Bearer token.',
        });
      }
      const decoded = fastify.jwt.verify(token);
      req.user = decoded;
    } catch (err) {
      return reply.status(401).send({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Invalid or expired authentication token.',
      });
    }
  };
}

// Role-Based Authorization Middleware
export function authorize(...roles) {
  return async (req, reply) => {
    if (!req.user) {
      return reply.status(401).send({
        statusCode: 401,
        error: 'Unauthorized',
        message: 'Authentication required.',
      });
    }
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      return reply.status(403).send({
        statusCode: 403,
        error: 'Forbidden',
        message: 'You do not have permission to access this resource.',
      });
    }
  };
}

// Optional Authentication (never elevates to SUPER_ADMIN; sets req.user = null if unauthenticated)
export function authenticateOptional(fastify) {
  return async (req, reply) => {
    try {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        const decoded = fastify.jwt.verify(token);
        req.user = decoded;
        return;
      }
    } catch (err) {
      // Ignored
    }
    req.user = null;
  };
}

