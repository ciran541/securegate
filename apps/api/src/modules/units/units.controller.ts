import type { Request, Response } from 'express';
import {
  CreateUnitRequestSchema,
  IdParamsSchema,
  ListUnitsQuerySchema,
  PropertyIdParamsSchema,
  UpdateUnitRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as units from './units.service.js';

export async function listForProperty(req: Request, res: Response) {
  const { propertyId } = input(req, 'params', PropertyIdParamsSchema);
  res.json(await units.listForProperty(requestContext(req), propertyId, input(req, 'query', ListUnitsQuerySchema)));
}

export async function create(req: Request, res: Response) {
  const { propertyId } = input(req, 'params', PropertyIdParamsSchema);
  const body = input(req, 'body', CreateUnitRequestSchema);
  res.status(201).json({ data: await units.create(requestContext(req), propertyId, body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdateUnitRequestSchema);
  res.json({ data: await units.update(requestContext(req), id, body) });
}
