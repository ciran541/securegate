/**
 * /api/v1/visitors: ADMIN and GUARD (scoped). Residents add guests inline via POST /visits.
 */
import { Router } from 'express';
import {
  CreateVisitorRequestSchema,
  IdParamsSchema,
  ListVisitorsQuerySchema,
  ListVisitsQuerySchema,
  UpdateVisitorRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as visitors from './visitors.controller.js';

export function visitorsRoutes(): Router {
  const router = Router();
  const staff = [authenticate, authorize('ADMIN', 'GUARD')];

  router.get('/visitors', ...staff, validate({ query: ListVisitorsQuerySchema }), visitors.list);
  router.post('/visitors', ...staff, validate({ body: CreateVisitorRequestSchema }), visitors.create);
  router.get('/visitors/:id', ...staff, validate({ params: IdParamsSchema }), visitors.get);
  router.patch('/visitors/:id', ...staff, validate({ params: IdParamsSchema, body: UpdateVisitorRequestSchema }), visitors.update);
  router.get('/visitors/:id/visits', ...staff, validate({ params: IdParamsSchema, query: ListVisitsQuerySchema }), visitors.listVisits);

  return router;
}
