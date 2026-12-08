/**
 * /api/v1/visits: all roles, scoped in the service (residents: only visits they host).
 * Note: /visits/active is registered BEFORE /visits/:id so "active" is not read as an id.
 */
import { Router } from 'express';
import {
  CancelVisitRequestSchema,
  CreateVisitRequestSchema,
  IdParamsSchema,
  ListActiveVisitsQuerySchema,
  ListVisitsQuerySchema,
  UpdateVisitRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as visits from './visits.controller.js';

export function visitsRoutes(): Router {
  const router = Router();
  const everyone = [authenticate, authorize('ADMIN', 'GUARD', 'RESIDENT')];
  const staff = [authenticate, authorize('ADMIN', 'GUARD')];

  router.get('/visits', ...everyone, validate({ query: ListVisitsQuerySchema }), visits.list);
  router.get('/visits/active', ...staff, validate({ query: ListActiveVisitsQuerySchema }), visits.listActive);
  router.post('/visits', ...everyone, validate({ body: CreateVisitRequestSchema }), visits.create);
  router.get('/visits/:id', ...everyone, validate({ params: IdParamsSchema }), visits.get);
  router.patch('/visits/:id', ...everyone, validate({ params: IdParamsSchema, body: UpdateVisitRequestSchema }), visits.update);
  router.post('/visits/:id/cancel', ...everyone, validate({ params: IdParamsSchema, body: CancelVisitRequestSchema }), visits.cancel);

  return router;
}
