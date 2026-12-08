import type { Request, Response } from 'express';
import {
  CreateUserRequestSchema,
  IdParamsSchema,
  ListUsersQuerySchema,
  PropertyAssignmentsRequestSchema,
  UpdateUserRequestSchema,
} from '@securegate/shared';
import { requestContext } from '../../lib/request-context.js';
import { input } from '../../middleware/validate.js';
import * as users from './users.service.js';

export async function list(req: Request, res: Response) {
  res.json(await users.list(input(req, 'query', ListUsersQuerySchema)));
}

export async function get(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  res.json({ data: await users.getById(id) });
}

export async function create(req: Request, res: Response) {
  const body = input(req, 'body', CreateUserRequestSchema);
  res.status(201).json({ data: await users.create(requestContext(req), body) });
}

export async function update(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', UpdateUserRequestSchema);
  res.json({ data: await users.update(requestContext(req), id, body) });
}

export async function setPropertyAssignments(req: Request, res: Response) {
  const { id } = input(req, 'params', IdParamsSchema);
  const body = input(req, 'body', PropertyAssignmentsRequestSchema);
  res.json({ data: await users.setPropertyAssignments(requestContext(req), id, body) });
}
