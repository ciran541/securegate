"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CreateUserRequestSchema, ROLES, type Role, type User } from "@securegate/shared";
import type { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/common/FormField";
import { showApiError } from "@/components/common/form-errors";
import { useCreateUser, useProperties, useSetAssignments, useUnits, useUpdateUser } from "@/lib/api/queries";
import { humanize } from "@/lib/format";

/** Property → unit picker for residents. */
function UnitPicker({ unitId, onChange, error }: { unitId: string | undefined; onChange: (id: string) => void; error?: string | undefined }) {
  const properties = useProperties({ pageSize: 100 });
  const [propertyId, setPropertyId] = useState<string | undefined>(undefined);
  const units = useUnits(propertyId);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="unit-property">Property</Label>
        <Select value={propertyId ?? ""} onValueChange={setPropertyId}>
          <SelectTrigger id="unit-property" className="w-full">
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {properties.data?.data.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.code} · {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <FormField label="Unit" error={error} required>
        <Select value={unitId ?? ""} onValueChange={onChange} disabled={!propertyId}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder={propertyId ? "Choose…" : "Pick a property first"} />
          </SelectTrigger>
          <SelectContent>
            {units.data?.data.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                {u.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
    </div>
  );
}

type CreateIn = z.input<typeof CreateUserRequestSchema>;
type CreateOut = z.output<typeof CreateUserRequestSchema>;

export function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const form = useForm<CreateIn, unknown, CreateOut>({
    resolver: zodResolver(CreateUserRequestSchema),
    defaultValues: { email: "", password: "", fullName: "", role: "GUARD" },
  });
  const { errors, isSubmitting } = form.formState;
  const role = useWatch({ control: form.control, name: "role" });
  const unitId = useWatch({ control: form.control, name: "unitId" });

  async function onSubmit(values: CreateOut) {
    try {
      const res = await create.mutateAsync({ ...values, phone: values.phone || undefined });
      toast.success(`${res.data.fullName} can now log in.`);
      form.reset();
      onClose();
    } catch (err) {
      showApiError(err, form.setError);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New user</DialogTitle>
            <DialogDescription>Give them this initial password; they can change it after logging in.</DialogDescription>
          </DialogHeader>
          <FormField label="Full name" error={errors.fullName?.message} required>
            <Input {...form.register("fullName")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Email" error={errors.email?.message} required>
              <Input type="email" autoComplete="off" {...form.register("email")} />
            </FormField>
            <FormField label="Phone" error={errors.phone?.message}>
              <Input type="tel" {...form.register("phone", { setValueAs: (v: string) => v || undefined })} />
            </FormField>
          </div>
          <FormField label="Initial password" error={errors.password?.message} hint="At least 10 characters" required>
            <Input type="password" autoComplete="new-password" {...form.register("password")} />
          </FormField>
          <FormField label="Role" error={errors.role?.message} required>
            <Select
              value={role}
              onValueChange={(v) => {
                form.setValue("role", v as Role, { shouldValidate: true });
                form.setValue("unitId", undefined);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {humanize(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {role === "RESIDENT" ? (
            <UnitPicker
              unitId={unitId}
              onChange={(id) => form.setValue("unitId", id, { shouldValidate: true })}
              error={errors.unitId?.message}
            />
          ) : null}
          {role === "GUARD" ? <p className="text-xs text-muted-foreground">Assign properties after creating the guard.</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating…" : "Create user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditUserDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const update = useUpdateUser();
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [role, setRole] = useState<Role>(user.role);
  const [unitId, setUnitId] = useState<string | undefined>(user.unitId ?? undefined);
  const [isActive, setIsActive] = useState(user.isActive);

  async function save() {
    try {
      await update.mutateAsync({
        id: user.id,
        body: {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          role,
          ...(role === "RESIDENT" ? { unitId: unitId ?? null } : {}),
          isActive,
        },
      });
      toast.success(isActive ? "User updated." : `${user.fullName} is deactivated and logged out everywhere.`);
      onClose();
    } catch (err) {
      showApiError(err);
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
            <DialogTitle>Edit {user.fullName}</DialogTitle>
            <DialogDescription>{user.email}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-name">Full name</Label>
            <Input id="edit-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-phone">Phone</Label>
            <Input id="edit-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-role">Role</Label>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger id="edit-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {humanize(r)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {role === "RESIDENT" && (user.role !== "RESIDENT" || !user.unitId) ? <UnitPicker unitId={unitId} onChange={setUnitId} /> : null}
          <div className="flex items-center gap-2">
            <Checkbox id="edit-active" checked={isActive} onCheckedChange={(v) => setIsActive(v === true)} />
            <Label htmlFor="edit-active">Active (unticking logs them out everywhere)</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AssignmentsDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const properties = useProperties({ pageSize: 100 });
  const assign = useSetAssignments();
  const [selected, setSelected] = useState<Set<string>>(new Set(user.propertyIds));
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function save() {
    try {
      await assign.mutateAsync({ id: user.id, propertyIds: [...selected] });
      toast.success("Assignments saved. They apply to the guard's very next request.");
      onClose();
    } catch (err) {
      showApiError(err);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Properties for {user.fullName}</DialogTitle>
          <DialogDescription>The guard can only see visitors, visits and checkpoints of these properties.</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="sr-only">Assigned properties</legend>
          {properties.data?.data.map((p) => (
            <div key={p.id} className="flex items-center gap-2">
              <Checkbox id={`assign-${p.id}`} checked={selected.has(p.id)} onCheckedChange={(v) => toggle(p.id, v === true)} />
              <Label htmlFor={`assign-${p.id}`}>
                {p.code} · {p.name}
              </Label>
            </div>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={assign.isPending}>
            {assign.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
