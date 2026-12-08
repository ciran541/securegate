"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CHECKPOINT_TYPES, type Checkpoint, type CheckpointType, type Unit } from "@securegate/shared";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RoleGate } from "@/components/auth/RoleGate";
import { useCurrentUser } from "@/components/auth/AuthProvider";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { ActiveBadge } from "@/components/common/StatusBadge";
import { PropertyFormDialog } from "@/components/properties/PropertyFormDialog";
import {
  useCheckpoints,
  useCreateCheckpoint,
  useCreateUnit,
  useProperty,
  useUnits,
  useUpdateCheckpoint,
  useUpdateUnit,
} from "@/lib/api/queries";
import { formatDateTime, humanize } from "@/lib/format";

export default function PropertyDetailPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <PropertyDetail />
    </RoleGate>
  );
}

function PropertyDetail() {
  const { id } = useParams<{ id: string }>();
  const isAdmin = useCurrentUser().role === "ADMIN";
  const property = useProperty(id);
  const [editing, setEditing] = useState(false);

  return (
    <>
      <Link href="/properties" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> All properties
      </Link>
      {property.isPending ? (
        <LoadingRows rows={2} />
      ) : property.isError ? (
        <ErrorState error={property.error} onRetry={() => void property.refetch()} />
      ) : (
        <>
          <PageHeader
            title={`${property.data.data.name} (${property.data.data.code})`}
            description={`${humanize(property.data.data.type)} · ${property.data.data.address} · ${property.data.data.timezone}`}
            actions={
              isAdmin ? (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil aria-hidden /> Edit
                </Button>
              ) : null
            }
          />
          {isAdmin ? <PropertyFormDialog property={property.data.data} open={editing} onClose={() => setEditing(false)} /> : null}
          <div className="grid gap-6 lg:grid-cols-2">
            <UnitsCard propertyId={id} isAdmin={isAdmin} />
            <CheckpointsCard propertyId={id} isAdmin={isAdmin} />
          </div>
        </>
      )}
    </>
  );
}

// ---- Units ------------------------------------------------------------------------------

function UnitsCard({ propertyId, isAdmin }: { propertyId: string; isAdmin: boolean }) {
  const units = useUnits(propertyId);
  const [dialog, setDialog] = useState<{ unit?: Unit } | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Units</h2>
        </CardTitle>
        {isAdmin ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setDialog({})}>
              <Plus aria-hidden /> Add unit
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {units.isPending ? (
          <LoadingRows rows={3} />
        ) : units.isError ? (
          <ErrorState error={units.error} onRetry={() => void units.refetch()} />
        ) : units.data.data.length === 0 ? (
          <EmptyState title="No units yet" />
        ) : (
          <Table>
            <TableCaption className="sr-only">Units</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Label</TableHead>
                {isAdmin ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {units.data.data.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>{u.label}</TableCell>
                  {isAdmin ? (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ unit: u })} aria-label={`Rename ${u.label}`}>
                        Rename
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {dialog ? <UnitDialog propertyId={propertyId} unit={dialog.unit} onClose={() => setDialog(null)} /> : null}
    </Card>
  );
}

function UnitDialog({ propertyId, unit, onClose }: { propertyId: string; unit?: Unit; onClose: () => void }) {
  const create = useCreateUnit(propertyId);
  const update = useUpdateUnit(propertyId);
  const [label, setLabel] = useState(unit?.label ?? "");
  const [error, setError] = useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  async function save() {
    if (!label.trim()) return setError("Required");
    try {
      if (unit) await update.mutateAsync({ id: unit.id, body: { label: label.trim() } });
      else await create.mutateAsync({ label: label.trim() });
      toast.success(unit ? "Unit renamed." : "Unit added.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{unit ? "Rename unit" : "Add unit"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="unit-label">Label</Label>
            <Input
              id="unit-label"
              value={label}
              placeholder="e.g. Tower A-12-03"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "unit-label-error" : undefined}
              onChange={(e) => setLabel(e.target.value)}
            />
            {error ? (
              <p id="unit-label-error" role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---- Checkpoints ----------------------------------------------------------------------------

function CheckpointsCard({ propertyId, isAdmin }: { propertyId: string; isAdmin: boolean }) {
  const checkpoints = useCheckpoints(propertyId);
  const [dialog, setDialog] = useState<{ checkpoint?: Checkpoint } | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Checkpoints</h2>
        </CardTitle>
        {isAdmin ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setDialog({})}>
              <Plus aria-hidden /> Add checkpoint
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {checkpoints.isPending ? (
          <LoadingRows rows={3} />
        ) : checkpoints.isError ? (
          <ErrorState error={checkpoints.error} onRetry={() => void checkpoints.refetch()} />
        ) : checkpoints.data.data.length === 0 ? (
          <EmptyState title="No checkpoints yet" />
        ) : (
          <Table>
            <TableCaption className="sr-only">Checkpoints</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Gate</TableHead>
                <TableHead>Status</TableHead>
                {isAdmin ? (
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {checkpoints.data.data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{humanize(c.type)}</TableCell>
                  <TableCell title={`Since ${formatDateTime(c.gateStateChangedAt)}`}>{c.hasGate ? humanize(c.gateState) : "No gate"}</TableCell>
                  <TableCell>
                    <ActiveBadge active={c.isActive} />
                  </TableCell>
                  {isAdmin ? (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ checkpoint: c })} aria-label={`Edit ${c.name}`}>
                        Edit
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {dialog ? <CheckpointDialog propertyId={propertyId} checkpoint={dialog.checkpoint} onClose={() => setDialog(null)} /> : null}
    </Card>
  );
}

function CheckpointDialog({ propertyId, checkpoint, onClose }: { propertyId: string; checkpoint?: Checkpoint; onClose: () => void }) {
  const create = useCreateCheckpoint(propertyId);
  const update = useUpdateCheckpoint(propertyId);
  const [name, setName] = useState(checkpoint?.name ?? "");
  const [type, setType] = useState<CheckpointType>(checkpoint?.type ?? "MAIN_GATE");
  const [hasGate, setHasGate] = useState(checkpoint?.hasGate ?? true);
  const [isActive, setIsActive] = useState(checkpoint?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const pending = create.isPending || update.isPending;

  async function save() {
    if (!name.trim()) return setError("Name is required");
    try {
      if (checkpoint) await update.mutateAsync({ id: checkpoint.id, body: { name: name.trim(), type, hasGate, isActive } });
      else await create.mutateAsync({ name: name.trim(), type, hasGate });
      toast.success(checkpoint ? "Checkpoint updated." : "Checkpoint added.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{checkpoint ? "Edit checkpoint" : "Add checkpoint"}</DialogTitle>
          </DialogHeader>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor="cp-name">Name</Label>
            <Input id="cp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main Gate" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cp-type">Type</Label>
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v as CheckpointType);
                if (!checkpoint) setHasGate(v !== "LOBBY_DESK"); // a desk usually has no barrier
              }}
            >
              <SelectTrigger id="cp-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECKPOINT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {humanize(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="cp-gate" checked={hasGate} onCheckedChange={(v) => setHasGate(v === true)} />
            <Label htmlFor="cp-gate">Has a (simulated) barrier gate</Label>
          </div>
          {checkpoint ? (
            <div className="flex items-center gap-2">
              <Checkbox id="cp-active" checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} />
              <Label htmlFor="cp-active">Active</Label>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
