"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CreatePropertyRequestSchema, PROPERTY_TYPES, type Property } from "@securegate/shared";
import type { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/common/FormField";
import { showApiError } from "@/components/common/form-errors";
import { useCreateProperty, useUpdateProperty } from "@/lib/api/queries";
import { humanize } from "@/lib/format";

type Input_ = z.input<typeof CreatePropertyRequestSchema>;
type Output = z.output<typeof CreatePropertyRequestSchema>;

/** Create (no `property`) or edit (with `property`). Same rules as the API: the shared Zod schema. */
export function PropertyFormDialog({ property, open, onClose }: { property?: Property; open: boolean; onClose: () => void }) {
  const create = useCreateProperty();
  const update = useUpdateProperty();
  const form = useForm<Input_, unknown, Output>({
    resolver: zodResolver(CreatePropertyRequestSchema),
    values: property
      ? { name: property.name, code: property.code, type: property.type, address: property.address, timezone: property.timezone }
      : { name: "", code: "", type: "RESIDENTIAL", address: "", timezone: "Asia/Kuala_Lumpur" },
  });
  const { errors, isSubmitting } = form.formState;
  const type = useWatch({ control: form.control, name: "type" });

  async function onSubmit(values: Output) {
    try {
      if (property) await update.mutateAsync({ id: property.id, body: values });
      else await create.mutateAsync(values);
      toast.success(property ? "Property updated." : `Property ${values.code} created.`);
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
            <DialogTitle>{property ? "Edit property" : "New property"}</DialogTitle>
          </DialogHeader>
          <FormField label="Name" error={errors.name?.message} required>
            <Input {...form.register("name")} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Code" error={errors.code?.message} hint="2–10 letters/digits, e.g. HBT" required>
              <Input className="uppercase" {...form.register("code")} />
            </FormField>
            <FormField label="Type" error={errors.type?.message} required>
              <Select value={type} onValueChange={(v) => form.setValue("type", v as Output["type"], { shouldValidate: true })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROPERTY_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {humanize(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>
          <FormField label="Address" error={errors.address?.message} required>
            <Input {...form.register("address")} />
          </FormField>
          <FormField label="Time zone" error={errors.timezone?.message} hint="IANA name, used for 'today' in reports" required>
            <Input {...form.register("timezone")} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : property ? "Save" : "Create property"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
