"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UpdateVisitorRequestSchema, type Visitor } from "@securegate/shared";
import { z } from "zod";
import { ArrowLeft, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RoleGate } from "@/components/auth/RoleGate";
import { FormField } from "@/components/common/FormField";
import { showApiError } from "@/components/common/form-errors";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { EmptyState, ErrorState, LoadingRows } from "@/components/common/QueryStates";
import { VisitsTable } from "@/components/visits/VisitsTable";
import { useUpdateVisitor, useVisitor, useVisitorVisits } from "@/lib/api/queries";
import { formatDate } from "@/lib/format";

export default function VisitorDetailPage() {
  return (
    <RoleGate roles={["ADMIN", "GUARD"]}>
      <VisitorDetail />
    </RoleGate>
  );
}

function VisitorDetail() {
  const { id } = useParams<{ id: string }>();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(false);
  const visitor = useVisitor(id);
  const visits = useVisitorVisits(id, { page, pageSize: 10 });

  return (
    <>
      <Link href="/visitors" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> All visitors
      </Link>
      {visitor.isPending ? (
        <LoadingRows rows={3} />
      ) : visitor.isError ? (
        <ErrorState error={visitor.error} onRetry={() => void visitor.refetch()} />
      ) : (
        <>
          <PageHeader
            title={visitor.data.data.fullName}
            description={`Recorded ${formatDate(visitor.data.data.createdAt)}`}
            actions={
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden /> Edit details
              </Button>
            }
          />
          <Card className="mb-6">
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-4">
                {(
                  [
                    ["Phone", visitor.data.data.phone],
                    ["Email", visitor.data.data.email],
                    ["Company", visitor.data.data.company],
                    ["ID (last 4)", visitor.data.data.idLast4],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="font-medium">{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <EditVisitorDialog visitor={visitor.data.data} open={editing} onClose={() => setEditing(false)} />
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Visit history</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {visits.isPending ? (
            <LoadingRows />
          ) : visits.isError ? (
            <ErrorState error={visits.error} onRetry={() => void visits.refetch()} />
          ) : visits.data.data.length === 0 ? (
            <EmptyState title="No visits you can see" />
          ) : (
            <>
              <VisitsTable visits={visits.data.data} caption="Visit history" linkVisitor={false} />
              <Pagination meta={visits.data.meta} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}

// Form values are strings; empty optional fields are sent as null (= clear the value).
const EditSchema = z.object({
  fullName: z.string(),
  phone: z.string(),
  email: z.string(),
  company: z.string(),
  idLast4: z.string(),
});
type EditValues = z.infer<typeof EditSchema>;

function EditVisitorDialog({ visitor, open, onClose }: { visitor: Visitor; open: boolean; onClose: () => void }) {
  const update = useUpdateVisitor();
  const form = useForm<EditValues>({
    resolver: zodResolver(EditSchema),
    values: {
      fullName: visitor.fullName,
      phone: visitor.phone,
      email: visitor.email ?? "",
      company: visitor.company ?? "",
      idLast4: visitor.idLast4 ?? "",
    },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: EditValues) {
    // Validate with the shared API schema so the rules are identical to the server's.
    const parsed = UpdateVisitorRequestSchema.safeParse({
      fullName: values.fullName,
      phone: values.phone,
      email: values.email.trim() || null,
      company: values.company.trim() || null,
      idLast4: values.idLast4.trim() || null,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) form.setError(String(issue.path[0]) as keyof EditValues, { message: issue.message });
      return;
    }
    try {
      await update.mutateAsync({ id: visitor.id, body: parsed.data });
      toast.success("Visitor updated.");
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
            <DialogTitle>Edit visitor</DialogTitle>
          </DialogHeader>
          <FormField label="Full name" error={errors.fullName?.message} required>
            <Input {...form.register("fullName")} />
          </FormField>
          <FormField label="Phone" error={errors.phone?.message} required>
            <Input type="tel" {...form.register("phone")} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" {...form.register("email")} />
          </FormField>
          <FormField label="Company" error={errors.company?.message}>
            <Input {...form.register("company")} />
          </FormField>
          <FormField label="ID document (last 4 only)" error={errors.idLast4?.message} hint="Never store the full ID number.">
            <Input maxLength={4} {...form.register("idLast4")} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
