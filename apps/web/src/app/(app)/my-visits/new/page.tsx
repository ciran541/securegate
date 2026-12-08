"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CreateVisitRequestSchema, CreateVisitorRequestSchema, VehiclePlateSchema } from "@securegate/shared";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RoleGate } from "@/components/auth/RoleGate";
import { useCurrentUser } from "@/components/auth/AuthProvider";
import { FormField } from "@/components/common/FormField";
import { showApiError } from "@/components/common/form-errors";
import { PageHeader } from "@/components/common/PageHeader";
import { useCreateVisit } from "@/lib/api/queries";
import { isoToLocalInput, localInputToIso } from "@/lib/format";

/**
 * The form works with plain strings (what HTML inputs give us). On submit we turn them into
 * the API's request shape and validate with the SAME shared schema the API uses.
 */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const FormSchema = z
  .object({
    fullName: CreateVisitorRequestSchema.shape.fullName,
    phone: CreateVisitorRequestSchema.shape.phone,
    company: optional(z.string().trim().max(120)),
    email: optional(CreateVisitorRequestSchema.shape.email.unwrap()),
    purpose: CreateVisitRequestSchema.shape.purpose,
    arrival: z.string().min(1, { error: "Required" }),
    departure: z.string(),
    vehiclePlate: optional(VehiclePlateSchema),
    notes: optional(z.string().trim().max(500)),
  })
  .refine((v) => !v.departure || v.departure > v.arrival, { path: ["departure"], error: "Must be after arrival" });
type FormIn = z.input<typeof FormSchema>;
type FormOut = z.output<typeof FormSchema>;

export default function InviteGuestPage() {
  return (
    <RoleGate roles={["RESIDENT"]}>
      <InviteGuest />
    </RoleGate>
  );
}

function InviteGuest() {
  const user = useCurrentUser();
  const router = useRouter();
  const create = useCreateVisit();
  const [inOneHour] = useState(() => isoToLocalInput(new Date(Date.now() + 3_600_000).toISOString()));
  const form = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(FormSchema),
    defaultValues: { fullName: "", phone: "", company: "", email: "", purpose: "", arrival: inOneHour, departure: "", vehiclePlate: "", notes: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(v: FormOut) {
    try {
      // No unit or host is sent: the API always uses the logged-in resident's own unit.
      await create.mutateAsync({
        visitor: { fullName: v.fullName, phone: v.phone, company: v.company, email: v.email },
        purpose: v.purpose,
        expectedArrivalAt: localInputToIso(v.arrival),
        expectedDepartureAt: v.departure ? localInputToIso(v.departure) : undefined,
        vehiclePlate: v.vehiclePlate,
        notes: v.notes,
      });
      toast.success(`${v.fullName} is expected. Security can see the visit now.`);
      router.push("/my-visits");
    } catch (err) {
      // API field names differ slightly from ours (expectedArrivalAt vs arrival): map them.
      showApiError(err, (path, error) => {
        const map: Record<string, keyof FormIn> = { expectedArrivalAt: "arrival", expectedDepartureAt: "departure" };
        const field = (map[path] ?? path.replace(/^visitor\./, "")) as keyof FormIn;
        form.setError(field, error);
      });
    }
  }

  return (
    <>
      <Link href="/my-visits" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> My visits
      </Link>
      <PageHeader title="Invite a guest" description={user.unit ? `To ${user.unit.label}.` : undefined} />
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Who is coming?</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField label="Full name" error={errors.fullName?.message} required>
              <Input autoComplete="off" {...form.register("fullName")} />
            </FormField>
            <FormField label="Phone" error={errors.phone?.message} required>
              <Input type="tel" autoComplete="off" {...form.register("phone")} />
            </FormField>
            <FormField label="Company" error={errors.company?.message}>
              <Input {...form.register("company")} />
            </FormField>
            <FormField label="Email" error={errors.email?.message}>
              <Input type="email" {...form.register("email")} />
            </FormField>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>The visit</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormField label="Purpose" error={errors.purpose?.message} required>
                <Input placeholder="e.g. Family visit, parcel delivery" {...form.register("purpose")} />
              </FormField>
            </div>
            <FormField label="Expected arrival" error={errors.arrival?.message} required>
              <Input type="datetime-local" {...form.register("arrival")} />
            </FormField>
            <FormField label="Expected departure" error={errors.departure?.message}>
              <Input type="datetime-local" {...form.register("departure")} />
            </FormField>
            <FormField label="Vehicle plate" error={errors.vehiclePlate?.message} hint="If they are driving in">
              <Input className="uppercase" {...form.register("vehiclePlate")} />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="Notes for security" error={errors.notes?.message}>
                <Textarea rows={3} {...form.register("notes")} />
              </FormField>
            </div>
          </CardContent>
        </Card>
        <div className="flex gap-2">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Invite guest"}
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/my-visits">Cancel</Link>
          </Button>
        </div>
      </form>
    </>
  );
}
