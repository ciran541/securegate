/**
 * TanStack Query hooks: one place that knows every endpoint the web app uses.
 *
 * Query keys are arrays like ['visits', 'list', {status: 'EXPECTED'}]. After a change we
 * "invalidate" a prefix such as ['visits'], and every list or detail under it refetches.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  Checkpoint,
  CreateCheckpointRequest,
  CreatePropertyRequest,
  CreateUnitRequest,
  CreateUserRequest,
  CreateVisitRequest,
  Property,
  Unit,
  UpdateCheckpointRequest,
  UpdatePropertyRequest,
  UpdateUnitRequest,
  UpdateUserRequest,
  UpdateVisitorRequest,
  User,
  Visit,
  Visitor,
} from "@securegate/shared";
import { api, type One, type Paged } from "./client";

type Query = Record<string, string | number | boolean | undefined>;

export const keys = {
  users: (q?: Query) => ["users", q ?? {}] as const,
  properties: (q?: Query) => ["properties", "list", q ?? {}] as const,
  property: (id: string) => ["properties", "detail", id] as const,
  units: (propertyId: string, q?: Query) => ["properties", propertyId, "units", q ?? {}] as const,
  checkpoints: (propertyId: string, q?: Query) => ["properties", propertyId, "checkpoints", q ?? {}] as const,
  visitors: (q?: Query) => ["visitors", "list", q ?? {}] as const,
  visitor: (id: string) => ["visitors", "detail", id] as const,
  visitorVisits: (id: string, q?: Query) => ["visitors", "detail", id, "visits", q ?? {}] as const,
  visits: (q?: Query) => ["visits", "list", q ?? {}] as const,
  activeVisits: (q?: Query) => ["visits", "active", q ?? {}] as const,
};

// ---- Reads --------------------------------------------------------------------------

const list = <T,>(path: string, q?: Query) => (ctx: { signal: AbortSignal }) => api.get<Paged<T>>(path, q, ctx.signal);

export const useUsers = (q: Query) =>
  useQuery({ queryKey: keys.users(q), queryFn: list<User>("/users", q), placeholderData: keepPreviousData });

export const useProperties = (q: Query = {}) =>
  useQuery({ queryKey: keys.properties(q), queryFn: list<Property>("/properties", q), placeholderData: keepPreviousData });

export const useProperty = (id: string) =>
  useQuery({ queryKey: keys.property(id), queryFn: ({ signal }) => api.get<One<Property>>(`/properties/${id}`, undefined, signal) });

export const useUnits = (propertyId: string | undefined, q: Query = {}) =>
  useQuery({
    queryKey: keys.units(propertyId ?? "none", q),
    queryFn: list<Unit>(`/properties/${propertyId}/units`, { pageSize: 100, ...q }),
    enabled: Boolean(propertyId),
  });

export const useCheckpoints = (propertyId: string, enabled = true) =>
  useQuery({
    queryKey: keys.checkpoints(propertyId),
    queryFn: list<Checkpoint>(`/properties/${propertyId}/checkpoints`, { pageSize: 100 }),
    enabled,
  });

export const useVisitors = (q: Query) =>
  useQuery({ queryKey: keys.visitors(q), queryFn: list<Visitor>("/visitors", q), placeholderData: keepPreviousData });

export const useVisitor = (id: string) =>
  useQuery({ queryKey: keys.visitor(id), queryFn: ({ signal }) => api.get<One<Visitor>>(`/visitors/${id}`, undefined, signal) });

export const useVisitorVisits = (id: string, q: Query) =>
  useQuery({ queryKey: keys.visitorVisits(id, q), queryFn: list<Visit>(`/visitors/${id}/visits`, q), placeholderData: keepPreviousData });

export const useVisits = (q: Query) =>
  useQuery({ queryKey: keys.visits(q), queryFn: list<Visit>("/visits", q), placeholderData: keepPreviousData });

export const useActiveVisits = (q: Query, enabled = true) =>
  useQuery({ queryKey: keys.activeVisits(q), queryFn: list<Visit>("/visits/active", q), enabled });

// ---- Writes ---------------------------------------------------------------------------

/** A mutation that refetches everything under the given key prefixes when it succeeds. */
function useWrite<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, invalidate: readonly (readonly string[])[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
  });
}

export const useCreateUser = () => useWrite((b: CreateUserRequest) => api.post<One<User>>("/users", b), [["users"]]);
export const useUpdateUser = () =>
  useWrite(({ id, body }: { id: string; body: UpdateUserRequest }) => api.patch<One<User>>(`/users/${id}`, body), [["users"]]);
export const useSetAssignments = () =>
  useWrite(
    ({ id, propertyIds }: { id: string; propertyIds: string[] }) =>
      api.put<One<User>>(`/users/${id}/property-assignments`, { propertyIds }),
    [["users"]],
  );

export const useCreateProperty = () =>
  useWrite((b: CreatePropertyRequest) => api.post<One<Property>>("/properties", b), [["properties"]]);
export const useUpdateProperty = () =>
  useWrite(
    ({ id, body }: { id: string; body: UpdatePropertyRequest }) => api.patch<One<Property>>(`/properties/${id}`, body),
    [["properties"]],
  );

export const useCreateUnit = (propertyId: string) =>
  useWrite((b: CreateUnitRequest) => api.post<One<Unit>>(`/properties/${propertyId}/units`, b), [["properties", propertyId]]);
export const useUpdateUnit = (propertyId: string) =>
  useWrite(
    ({ id, body }: { id: string; body: UpdateUnitRequest }) => api.patch<One<Unit>>(`/units/${id}`, body),
    [["properties", propertyId]],
  );

export const useCreateCheckpoint = (propertyId: string) =>
  useWrite(
    (b: CreateCheckpointRequest) => api.post<One<Checkpoint>>(`/properties/${propertyId}/checkpoints`, b),
    [["properties", propertyId]],
  );
export const useUpdateCheckpoint = (propertyId: string) =>
  useWrite(
    ({ id, body }: { id: string; body: UpdateCheckpointRequest }) => api.patch<One<Checkpoint>>(`/checkpoints/${id}`, body),
    [["properties", propertyId]],
  );

export const useUpdateVisitor = () =>
  useWrite(
    ({ id, body }: { id: string; body: UpdateVisitorRequest }) => api.patch<One<Visitor>>(`/visitors/${id}`, body),
    [["visitors"], ["visits"]],
  );

export const useCreateVisit = () => useWrite((b: CreateVisitRequest) => api.post<One<Visit>>("/visits", b), [["visits"], ["visitors"]]);
export const useCancelVisit = () =>
  useWrite(
    ({ id, reason }: { id: string; reason?: string }) => api.post<One<Visit>>(`/visits/${id}/cancel`, reason ? { reason } : {}),
    [["visits"], ["visitors"]],
  );
