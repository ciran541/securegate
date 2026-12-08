/**
 * Units: listed under their property; edited by id. Reads are scoped in the service.
 */
import { Router } from 'express';
import {
  CreateUnitRequestSchema,
  IdParamsSchema,
  ListUnitsQuerySchema,
  PropertyIdParamsSchema,
  UpdateUnitRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as units from './units.controller.js';

export function unitsRoutes(): Router {
  const router = Router();

  router.get('/properties/:propertyId/units', authenticate, authorize('ADMIN', 'GUARD', 'RESIDENT'), validate({ params: PropertyIdParamsSchema, query: ListUnitsQuerySchema }), units.listForProperty);
  router.post('/properties/:propertyId/units', authenticate, authorize('ADMIN'), validate({ params: PropertyIdParamsSchema, body: CreateUnitRequestSchema }), units.create);
  router.patch('/units/:id', authenticate, authorize('ADMIN'), validate({ params: IdParamsSchema, body: UpdateUnitRequestSchema }), units.update);

  return router;
}
