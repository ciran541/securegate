/**
 * /api/v1/properties: everyone logged in may read (scoped in the service); only ADMIN writes.
 */
import { Router } from 'express';
import {
  CreatePropertyRequestSchema,
  IdParamsSchema,
  ListPropertiesQuerySchema,
  UpdatePropertyRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as properties from './properties.controller.js';

export function propertiesRoutes(): Router {
  const router = Router();

  router.get('/properties', authenticate, authorize('ADMIN', 'GUARD', 'RESIDENT'), validate({ query: ListPropertiesQuerySchema }), properties.list);
  router.post('/properties', authenticate, authorize('ADMIN'), validate({ body: CreatePropertyRequestSchema }), properties.create);
  router.get('/properties/:id', authenticate, authorize('ADMIN', 'GUARD', 'RESIDENT'), validate({ params: IdParamsSchema }), properties.get);
  router.patch('/properties/:id', authenticate, authorize('ADMIN'), validate({ params: IdParamsSchema, body: UpdatePropertyRequestSchema }), properties.update);

  return router;
}
