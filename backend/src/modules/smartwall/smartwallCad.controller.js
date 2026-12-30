import {
  listCadModels,
  getCadModelById,
  uploadAndParseCadModel,
  reparseCadModelById,
  updateCadModelMeta,
  deleteCadModelById,
} from './smartwallCad.service.js';

function handleError(reply, err) {
  if (err?.statusCode) {
    return reply.code(err.statusCode).send({
      statusCode: err.statusCode,
      error: err.error || 'Error',
      message: err.message,
    });
  }
  console.error('[SmartWall CAD Controller Error]', err);
  return reply.code(500).send({
    statusCode: 500,
    error: 'Internal Server Error',
    message: err?.message || 'Unexpected SmartWall CAD error',
  });
}

export async function listCadModelsHandler(req, reply) {
  try {
    const models = await listCadModels(req.user, req.query || {});
    return reply.send({ statusCode: 200, models });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function getCadModelHandler(req, reply) {
  try {
    const model = await getCadModelById(req.params.id, req.user);
    return reply.send({ statusCode: 200, model });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function uploadCadModelHandler(req, reply) {
  try {
    const fileName = req.headers['x-file-name'] || req.query?.fileName || 'drawing.dwg';
    const model = await uploadAndParseCadModel({
      fileBuffer: req.body,
      fileName,
      query: req.query || {},
      user: req.user,
    });
    return reply.code(201).send({
      statusCode: 201,
      message: 'CAD file uploaded and 3D geometry generated successfully',
      model,
    });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function reparseCadModelHandler(req, reply) {
  try {
    const model = await reparseCadModelById(req.params.id, req.user);
    return reply.send({ statusCode: 200, model });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function updateCadModelHandler(req, reply) {
  try {
    const model = await updateCadModelMeta(req.params.id, req.body || {}, req.user);
    return reply.send({ statusCode: 200, model });
  } catch (err) {
    return handleError(reply, err);
  }
}

export async function deleteCadModelHandler(req, reply) {
  try {
    await deleteCadModelById(req.params.id, req.user);
    return reply.send({ statusCode: 200, message: 'CAD model deleted successfully' });
  } catch (err) {
    return handleError(reply, err);
  }
}
