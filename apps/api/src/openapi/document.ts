/**
 * OpenAPI 3.1 description of the API, generated from the SAME Zod schemas that validate
 * requests, so the docs cannot drift from the real validation rules.
 *
 *   GET /api/v1/openapi.json   machine-readable document
 *   GET /api/docs              Swagger UI (development only for now; Phase 6 decides production)
 *
 * Add an entry to ENDPOINTS whenever you add a route.
 */
import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import {
  AuthTokensResponseSchema,
  CancelVisitRequestSchema,
  CreateVisitRequestSchema,
  CreateVisitorRequestSchema,
  ListActiveVisitsQuerySchema,
  ListVisitorsQuerySchema,
  ListVisitsQuerySchema,
  UpdateVisitRequestSchema,
  UpdateVisitorRequestSchema,
  VisitSchema,
  VisitorSchema,
  AuthUserSchema,
  ChangePasswordRequestSchema,
  CheckpointSchema,
  CreateCheckpointRequestSchema,
  CreatePropertyRequestSchema,
  CreateUnitRequestSchema,
  CreateUserRequestSchema,
  IdParamsSchema,
  ListCheckpointsQuerySchema,
  ListPropertiesQuerySchema,
  ListUnitsQuerySchema,
  ListUsersQuerySchema,
  LoginRequestSchema,
  PropertyAssignmentsRequestSchema,
  PropertyIdParamsSchema,
  PropertySchema,
  RefreshRequestSchema,
  UnitSchema,
  UpdateCheckpointRequestSchema,
  UpdatePropertyRequestSchema,
  UpdateUnitRequestSchema,
  UpdateUserRequestSchema,
  UserSchema,
  type Role,
} from '@securegate/shared';
import { z } from 'zod';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

interface Endpoint {
  method: Method;
  /** OpenAPI path syntax: /users/{id} */
  path: string;
  tag: string;
  summary: string;
  /** undefined = public */
  roles?: Role[];
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  /** Schema of `data` in the success response. Omit for 204. */
  data?: z.ZodType;
  status?: 200 | 201 | 204;
  paged?: boolean;
}

const PageMetaSchema = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

const ErrorBodySchema = z.object({
  error: z.object({
    code: z.string().meta({ example: 'VALIDATION_ERROR' }),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});

const HealthSchema = z.object({ status: z.literal('ok') }).catchall(z.unknown());

const ALL: Role[] = ['ADMIN', 'GUARD', 'RESIDENT'];

export const ENDPOINTS: Endpoint[] = [
  // Health
  { method: 'get', path: '/health/live', tag: 'Health', summary: 'Liveness: the process is running (no DB check)', data: HealthSchema },
  { method: 'get', path: '/health/ready', tag: 'Health', summary: 'Readiness: the database answers SELECT 1 (503 if not)', data: HealthSchema },

  // Auth
  { method: 'post', path: '/auth/login', tag: 'Auth', summary: 'Log in. Web: refresh token set as HttpOnly cookie. Mobile: returned in the body.', body: LoginRequestSchema, data: AuthTokensResponseSchema },
  { method: 'post', path: '/auth/refresh', tag: 'Auth', summary: 'Rotate the refresh token (cookie or body) and get a new access token', body: RefreshRequestSchema, data: AuthTokensResponseSchema },
  { method: 'post', path: '/auth/logout', tag: 'Auth', summary: 'End the current session', roles: ALL, status: 204 },
  { method: 'post', path: '/auth/logout-all', tag: 'Auth', summary: 'End all sessions of the current user', roles: ALL, status: 204 },
  { method: 'get', path: '/auth/me', tag: 'Auth', summary: 'The current user', roles: ALL, data: AuthUserSchema },
  { method: 'post', path: '/auth/change-password', tag: 'Auth', summary: 'Change password (ends other sessions)', roles: ALL, body: ChangePasswordRequestSchema, status: 204 },

  // Users
  { method: 'get', path: '/users', tag: 'Users', summary: 'List users', roles: ['ADMIN'], query: ListUsersQuerySchema, data: UserSchema, paged: true },
  { method: 'post', path: '/users', tag: 'Users', summary: 'Create a user', roles: ['ADMIN'], body: CreateUserRequestSchema, data: UserSchema, status: 201 },
  { method: 'get', path: '/users/{id}', tag: 'Users', summary: 'Get a user', roles: ['ADMIN'], params: IdParamsSchema, data: UserSchema },
  { method: 'patch', path: '/users/{id}', tag: 'Users', summary: 'Update a user (deactivating ends their sessions)', roles: ['ADMIN'], params: IdParamsSchema, body: UpdateUserRequestSchema, data: UserSchema },
  { method: 'put', path: '/users/{id}/property-assignments', tag: 'Users', summary: "Replace a guard's assigned properties", roles: ['ADMIN'], params: IdParamsSchema, body: PropertyAssignmentsRequestSchema, data: UserSchema },

  // Properties
  { method: 'get', path: '/properties', tag: 'Properties', summary: 'List properties (scoped)', roles: ALL, query: ListPropertiesQuerySchema, data: PropertySchema, paged: true },
  { method: 'post', path: '/properties', tag: 'Properties', summary: 'Create a property', roles: ['ADMIN'], body: CreatePropertyRequestSchema, data: PropertySchema, status: 201 },
  { method: 'get', path: '/properties/{id}', tag: 'Properties', summary: 'Get a property (scoped)', roles: ALL, params: IdParamsSchema, data: PropertySchema },
  { method: 'patch', path: '/properties/{id}', tag: 'Properties', summary: 'Update a property', roles: ['ADMIN'], params: IdParamsSchema, body: UpdatePropertyRequestSchema, data: PropertySchema },

  // Units
  { method: 'get', path: '/properties/{propertyId}/units', tag: 'Units', summary: "List a property's units (residents see only their own)", roles: ALL, params: PropertyIdParamsSchema, query: ListUnitsQuerySchema, data: UnitSchema, paged: true },
  { method: 'post', path: '/properties/{propertyId}/units', tag: 'Units', summary: 'Create a unit', roles: ['ADMIN'], params: PropertyIdParamsSchema, body: CreateUnitRequestSchema, data: UnitSchema, status: 201 },
  { method: 'patch', path: '/units/{id}', tag: 'Units', summary: 'Rename a unit', roles: ['ADMIN'], params: IdParamsSchema, body: UpdateUnitRequestSchema, data: UnitSchema },

  // Checkpoints
  { method: 'get', path: '/properties/{propertyId}/checkpoints', tag: 'Checkpoints', summary: "List a property's checkpoints (scoped)", roles: ['ADMIN', 'GUARD'], params: PropertyIdParamsSchema, query: ListCheckpointsQuerySchema, data: CheckpointSchema, paged: true },
  { method: 'post', path: '/properties/{propertyId}/checkpoints', tag: 'Checkpoints', summary: 'Create a checkpoint', roles: ['ADMIN'], params: PropertyIdParamsSchema, body: CreateCheckpointRequestSchema, data: CheckpointSchema, status: 201 },
  { method: 'get', path: '/checkpoints/{id}', tag: 'Checkpoints', summary: 'Get a checkpoint (scoped)', roles: ['ADMIN', 'GUARD'], params: IdParamsSchema, data: CheckpointSchema },
  { method: 'patch', path: '/checkpoints/{id}', tag: 'Checkpoints', summary: 'Update a checkpoint', roles: ['ADMIN'], params: IdParamsSchema, body: UpdateCheckpointRequestSchema, data: CheckpointSchema },

  // Visitors
  { method: 'get', path: '/visitors', tag: 'Visitors', summary: 'Search visitors by name, phone or plate (guards: people with visits at their properties)', roles: ['ADMIN', 'GUARD'], query: ListVisitorsQuerySchema, data: VisitorSchema, paged: true },
  { method: 'post', path: '/visitors', tag: 'Visitors', summary: 'Create a visitor record', roles: ['ADMIN', 'GUARD'], body: CreateVisitorRequestSchema, data: VisitorSchema, status: 201 },
  { method: 'get', path: '/visitors/{id}', tag: 'Visitors', summary: 'Get a visitor (scoped)', roles: ['ADMIN', 'GUARD'], params: IdParamsSchema, data: VisitorSchema },
  { method: 'patch', path: '/visitors/{id}', tag: 'Visitors', summary: 'Update a visitor (scoped)', roles: ['ADMIN', 'GUARD'], params: IdParamsSchema, body: UpdateVisitorRequestSchema, data: VisitorSchema },
  { method: 'get', path: '/visitors/{id}/visits', tag: 'Visitors', summary: "A visitor's visit history (scoped)", roles: ['ADMIN', 'GUARD'], params: IdParamsSchema, query: ListVisitsQuerySchema, data: VisitSchema, paged: true },

  // Visits
  { method: 'get', path: '/visits', tag: 'Visits', summary: 'List visits (guards: their properties; residents: visits they host)', roles: ALL, query: ListVisitsQuerySchema, data: VisitSchema, paged: true },
  { method: 'get', path: '/visits/active', tag: 'Visits', summary: 'Who is inside right now (CHECKED_IN)', roles: ['ADMIN', 'GUARD'], query: ListActiveVisitsQuerySchema, data: VisitSchema, paged: true },
  { method: 'post', path: '/visits', tag: 'Visits', summary: 'Pre-register a visit (residents: own unit only, visitor details inline)', roles: ALL, body: CreateVisitRequestSchema, data: VisitSchema, status: 201 },
  { method: 'get', path: '/visits/{id}', tag: 'Visits', summary: 'Get a visit (scoped)', roles: ALL, params: IdParamsSchema, data: VisitSchema },
  { method: 'patch', path: '/visits/{id}', tag: 'Visits', summary: 'Edit a visit while it is EXPECTED (409 otherwise)', roles: ALL, params: IdParamsSchema, body: UpdateVisitRequestSchema, data: VisitSchema },
  { method: 'post', path: '/visits/{id}/cancel', tag: 'Visits', summary: 'Cancel an EXPECTED visit (revokes its pass)', roles: ALL, params: IdParamsSchema, body: CancelVisitRequestSchema, data: VisitSchema },
];

function errorResponse(description: string) {
  return { description, content: { 'application/json': { schema: ErrorBodySchema } } };
}

export function buildOpenApiDocument() {
  const registry = new OpenAPIRegistry();
  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Access token from POST /auth/login or /auth/refresh (valid 15 minutes).',
  });

  for (const e of ENDPOINTS) {
    const status = e.status ?? 200;
    const success =
      status === 204 || !e.data
        ? { description: 'Success (no body)' }
        : {
            description: 'Success',
            content: {
              'application/json': {
                schema: e.paged
                  ? z.object({ data: z.array(e.data), meta: PageMetaSchema })
                  : z.object({ data: e.data }),
              },
            },
          };

    registry.registerPath({
      method: e.method,
      path: e.path,
      tags: [e.tag],
      summary: e.summary,
      description: e.roles ? `Roles: ${e.roles.join(', ')}` : 'Public',
      ...(e.roles ? { security: [{ bearerAuth: [] }] } : {}),
      request: {
        ...(e.params ? { params: e.params } : {}),
        ...(e.query ? { query: e.query } : {}),
        ...(e.body ? { body: { content: { 'application/json': { schema: e.body } } } } : {}),
      },
      responses: {
        [status]: success,
        ...(e.body || e.query || e.params ? { 400: errorResponse('VALIDATION_ERROR') } : {}),
        ...(e.roles ? { 401: errorResponse('UNAUTHENTICATED or TOKEN_EXPIRED') } : {}),
        ...(e.roles && e.roles.length < 3 ? { 403: errorResponse('FORBIDDEN (role not allowed)') } : {}),
        ...(e.params ? { 404: errorResponse('NOT_FOUND (also when outside your scope)') } : {}),
      },
    });
  }

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'SecureGate API',
      version: '0.2.0',
      description:
        'Visitor and access management API. Errors always look like `{ "error": { "code", "message", "details?", "requestId" } }`.',
    },
    servers: [{ url: '/api/v1' }],
  });
}
