import {
  getStandardsMetadata,
  getCatalogueProducts,
  listDesigns,
  getDesignById,
  createDesign,
  updateDesign,
  runDesignCalculation,
  runAutoSize,
  transitionDesignStatus,
  compareStandardsForDesign,
  previewCalculation,
  deleteDesign,
  listDesignRevisions,
} from './smartwall.service.js';

function handleError(reply, err) {
  const status = err?.statusCode || 500;
  return reply.status(status).send({
    statusCode: status,
    error: err?.error || 'Internal Server Error',
    message: err?.message || 'An unexpected error occurred',
  });
}

export async function getStandardsHandler(req, reply) {
  try {
    return reply.send({ statusCode: 200, ...(await getStandardsMetadata()) });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function getCatalogueHandler(req, reply) {
  try {
    const products = await getCatalogueProducts(req.query?.category);
    return reply.send({ statusCode: 200, products });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function listDesignsHandler(req, reply) {
  try {
    const designs = await listDesigns(req.user, req.query || {});
    return reply.send({ statusCode: 200, designs });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function getDesignHandler(req, reply) {
  try {
    const design = await getDesignById(req.params.id, req.user);
    return reply.send({ statusCode: 200, design });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function createDesignHandler(req, reply) {
  try {
    const design = await createDesign(req.body || {}, req.user);
    return reply.status(201).send({ statusCode: 201, design });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function updateDesignHandler(req, reply) {
  try {
    const design = await updateDesign(req.params.id, req.body || {}, req.user);
    return reply.send({ statusCode: 200, design });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function calculateDesignHandler(req, reply) {
  try {
    const result = await runDesignCalculation(req.params.id, req.body || {}, req.user);
    return reply.send({ statusCode: 200, ...result });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function autoSizeDesignHandler(req, reply) {
  try {
    const result = await runAutoSize(req.params.id, req.body || {}, req.user);
    return reply.send({ statusCode: 200, ...result });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function transitionDesignHandler(req, reply) {
  try {
    const design = await transitionDesignStatus(req.params.id, req.body || {}, req.user);
    return reply.send({ statusCode: 200, design });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function compareStandardsHandler(req, reply) {
  try {
    const comparison = await compareStandardsForDesign(req.params.id, req.user);
    return reply.send({ statusCode: 200, comparison });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function previewCalculationHandler(req, reply) {
  try {
    const calculationResult = await previewCalculation(req.body || {});
    return reply.send({ statusCode: 200, calculationResult });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function listRevisionsHandler(req, reply) {
  try {
    const revisions = await listDesignRevisions(req.params.id, req.user);
    return reply.send({ statusCode: 200, revisions });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function deleteDesignHandler(req, reply) {
  try {
    await deleteDesign(req.params.id, req.user);
    return reply.send({ statusCode: 200, message: 'SmartWall design deleted successfully' });
  } catch (err) {
    return handleError(reply, err);
  }
}
