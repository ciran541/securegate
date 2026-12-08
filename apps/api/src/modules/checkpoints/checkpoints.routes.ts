/**
 * Checkpoints: ADMIN and GUARD (scoped) may read; only ADMIN writes. Residents have no access.
 */
import { Router } from 'express';
import {
  CreateCheckpointRequestSchema,
  IdParamsSchema,
  ListCheckpointsQuerySchema,
  PropertyIdParamsSchema,
  UpdateCheckpointRequestSchema,
} from '@securegate/shared';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import * as checkpoints from './checkpoints.controller.js';

export function checkpointsRoutes(): Router {
  const router = Router();

  router.get('/properties/:propertyId/checkpoints', authenticate, authorize('ADMIN', 'GUARD'), validate({ params: PropertyIdParamsSchema, query: ListCheckpointsQuerySchema }), checkpoints.listForProperty);
  router.post('/properties/:propertyId/checkpoints', authenticate, authorize('ADMIN'), validate({ params: PropertyIdParamsSchema, body: CreateCheckpointRequestSchema }), checkpoints.create);
  router.get('/checkpoints/:id', authenticate, authorize('ADMIN', 'GUARD'), validate({ params: IdParamsSchema }), checkpoints.get);
  router.patch('/checkpoints/:id', authenticate, authorize('ADMIN'), validate({ params: IdParamsSchema, body: UpdateCheckpointRequestSchema }), checkpoints.update);

  return router;
}
