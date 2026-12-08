import type { Request, Response } from 'express';
import {
  CreatePropertyRequestSchema,
  IdParamsSchema,
  ListPropertiesQuerySchema,
  UpdatePropertyRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as properties from './properties.service.js';

export async function list(req: Request, res: Response) {
  res.json(await properties.list(requestContext(req), input(req, 'query', ListPropertiesQuerySchema)));
}

export async function get(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json({ data: await properties.getById(requestContext(req), id) });
}

export async function create(req: Request, res: Response) {
  const body = input(req, 'body', CreatePropertyRequestSchema);
  res.status(201).json({ data: await properties.create(requestContext(req), body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdatePropertyRequestSchema);
  res.json({ data: await properties.update(requestContext(req), id, body) });
}
