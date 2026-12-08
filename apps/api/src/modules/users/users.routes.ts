/**
 * /api/v1/users/*: ADMIN only.
 */
import { Router } from 'express';
import {
  CreateUserRequestSchema,
  IdParamsSchema,
  ListUsersQuerySchema,
  PropertyAssignmentsRequestSchema,
  UpdateUserRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as users from './users.controller.js';

export function usersRoutes(): Router {
  const router = Router();
  const adminOnly = [authenticate, authorize('ADMIN')];

  router.get('/users', ...adminOnly, validate({ query: ListUsersQuerySchema }), users.list);
  router.post('/users', ...adminOnly, validate({ body: CreateUserRequestSchema }), users.create);
  router.get('/users/:id', ...adminOnly, validate({ params: IdParamsSchema }), users.get);
  router.patch('/users/:id', ...adminOnly, validate({ params: IdParamsSchema, body: UpdateUserRequestSchema }), users.update);
  router.put(
    '/users/:id/property-assignments',
    ...adminOnly,
    validate({ params: IdParamsSchema, body: PropertyAssignmentsRequestSchema }),
    users.setPropertyAssignments,
  );

  return router;
}
