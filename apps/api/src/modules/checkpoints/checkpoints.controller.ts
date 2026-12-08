import type { Request, Response } from 'express';
import {
  CreateCheckpointRequestSchema,
  IdParamsSchema,
  ListCheckpointsQuerySchema,
  PropertyIdParamsSchema,
  UpdateCheckpointRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as checkpoints from './checkpoints.service.js';

export async function listForProperty(req: Request, res: Response) {
  const { propertyId } = input(req, 'params', PropertyIdParamsSchema);
  res.json(
    await checkpoints.listForProperty(requestContext(req), propertyId, input(req, 'query', ListCheckpointsQuerySchema)),
  );
}

export async function get(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json({ data: await checkpoints.getById(requestContext(req), id) });
}

export async function create(req: Request, res: Response) {
  const { propertyId } = input(req, 'params', PropertyIdParamsSchema);
  const body = input(req, 'body', CreateCheckpointRequestSchema);
  res.status(201).json({ data: await checkpoints.create(requestContext(req), propertyId, body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdateCheckpointRequestSchema);
  res.json({ data: await checkpoints.update(requestContext(req), id, body) });
}
