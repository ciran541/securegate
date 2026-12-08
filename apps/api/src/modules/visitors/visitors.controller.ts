import type { Request, Response } from 'express';
import {
  CreateVisitorRequestSchema,
  IdParamsSchema,
  ListVisitorsQuerySchema,
  ListVisitsQuerySchema,
  UpdateVisitorRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as visitors from './visitors.service.js';

export async function list(req: Request, res: Response) {
  res.json(await visitors.list(requestContext(req), input(req, 'query', ListVisitorsQuerySchema)));
}

export async function get(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json({ data: await visitors.getById(requestContext(req), id) });
}

export async function create(req: Request, res: Response) {
  const body = input(req, 'body', CreateVisitorRequestSchema);
  res.status(201).json({ data: await visitors.create(requestContext(req), body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdateVisitorRequestSchema);
  res.json({ data: await visitors.update(requestContext(req), id, body) });
}

export async function listVisits(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json(await visitors.listVisits(requestContext(req), id, input(req, 'query', ListVisitsQuerySchema)));
}
