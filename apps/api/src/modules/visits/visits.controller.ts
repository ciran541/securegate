import type { Request, Response } from 'express';
import {
  CancelVisitRequestSchema,
  CreateVisitRequestSchema,
  IdParamsSchema,
  ListActiveVisitsQuerySchema,
  ListVisitsQuerySchema,
  UpdateVisitRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as visits from './visits.service.js';

export async function list(req: Request, res: Response) {
  res.json(await visits.list(requestContext(req), input(req, 'query', ListVisitsQuerySchema)));
}

export async function listActive(req: Request, res: Response) {
  res.json(await visits.listActive(requestContext(req), input(req, 'query', ListActiveVisitsQuerySchema)));
}

export async function get(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json({ data: await visits.getById(requestContext(req), id) });
}

export async function create(req: Request, res: Response) {
  const body = input(req, 'body', CreateVisitRequestSchema);
  res.status(201).json({ data: await visits.create(requestContext(req), body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdateVisitRequestSchema);
  res.json({ data: await visits.update(requestContext(req), id, body) });
}

export async function cancel(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', CancelVisitRequestSchema);
  res.json({ data: await visits.cancel(requestContext(req), id, body) });
}
