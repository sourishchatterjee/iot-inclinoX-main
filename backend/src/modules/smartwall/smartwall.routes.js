import { authenticate } from '../../middleware/authMiddleware.js';
import { tenantScopeGuard } from '../../middleware/tenantScopeMiddleware.js';
import { ensureSmartWallTables } from './smartwall.service.js';
import {
  ensureSmartWallCadTables,
  MAX_CAD_BYTES,
} from './smartwallCad.service.js';
import {
  getStandardsHandler,
  getCatalogueHandler,
  listDesignsHandler,
  getDesignHandler,
  createDesignHandler,
  updateDesignHandler,
  calculateDesignHandler,
  autoSizeDesignHandler,
  transitionDesignHandler,
  compareStandardsHandler,
  previewCalculationHandler,
  listRevisionsHandler,
  deleteDesignHandler,
} from './smartwall.controller.js';
import {
  listCadModelsHandler,
  getCadModelHandler,
  uploadCadModelHandler,
  reparseCadModelHandler,
  updateCadModelHandler,
  deleteCadModelHandler,
} from './smartwallCad.controller.js';

export async function smartwallRoutes(fastify) {
  await ensureSmartWallTables();
  await ensureSmartWallCadTables();

  const authHooks = [authenticate(fastify), tenantScopeGuard()];

  fastify.get('/api/smartwall/standards', { preHandler: authHooks }, getStandardsHandler);
  fastify.get('/api/smartwall/catalogue', { preHandler: authHooks }, getCatalogueHandler);
  fastify.post('/api/smartwall/calculate-preview', { preHandler: authHooks }, previewCalculationHandler);

  fastify.get('/api/smartwall/designs', { preHandler: authHooks }, listDesignsHandler);
  fastify.post('/api/smartwall/designs', { preHandler: authHooks }, createDesignHandler);
  fastify.get('/api/smartwall/designs/:id', { preHandler: authHooks }, getDesignHandler);
  fastify.put('/api/smartwall/designs/:id', { preHandler: authHooks }, updateDesignHandler);
  fastify.delete('/api/smartwall/designs/:id', { preHandler: authHooks }, deleteDesignHandler);

  fastify.post('/api/smartwall/designs/:id/calculate', { preHandler: authHooks }, calculateDesignHandler);
  fastify.post('/api/smartwall/designs/:id/auto-size', { preHandler: authHooks }, autoSizeDesignHandler);
  fastify.post('/api/smartwall/designs/:id/transition', { preHandler: authHooks }, transitionDesignHandler);
  fastify.post('/api/smartwall/designs/:id/compare', { preHandler: authHooks }, compareStandardsHandler);
  fastify.get('/api/smartwall/designs/:id/revisions', { preHandler: authHooks }, listRevisionsHandler);

  // SmartWall CAD (.dwg / .dxf) to 3D Model APIs (encapsulated binary parser plugin)
  fastify.get('/api/smartwall/cad', { preHandler: authHooks }, listCadModelsHandler);
  fastify.get('/api/smartwall/cad/:id', { preHandler: authHooks }, getCadModelHandler);
  fastify.patch('/api/smartwall/cad/:id', { preHandler: authHooks }, updateCadModelHandler);
  fastify.post('/api/smartwall/cad/:id/reparse', { preHandler: authHooks }, reparseCadModelHandler);
  fastify.delete('/api/smartwall/cad/:id', { preHandler: authHooks }, deleteCadModelHandler);

  await fastify.register(async function smartwallCadUploadPlugin(cadApp) {
    for (const mime of ['application/x-smartwall-cad', 'application/octet-stream', 'application/acad', 'application/dwg', 'image/vnd.dwg', 'application/dxf', 'text/plain']) {
      if (cadApp.hasContentTypeParser(mime)) {
        cadApp.removeContentTypeParser(mime);
      }
      cadApp.addContentTypeParser(mime, { parseAs: 'buffer' }, (req, body, done) => {
        done(null, body);
      });
    }

    cadApp.post(
      '/api/smartwall/cad/upload',
      {
        bodyLimit: MAX_CAD_BYTES + 1024 * 1024,
        preHandler: authHooks,
      },
      uploadCadModelHandler
    );
  });
}
