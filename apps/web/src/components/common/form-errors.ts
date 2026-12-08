/**
 * Shows the API's validation details next to the matching form fields.
 * The API reports body fields by name (e.g. "email"), exactly like the form's field names.
 */
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import { ApiError } from "@/lib/api/client";

export function showApiError<T extends FieldValues>(error: unknown, setError?: UseFormSetError<T>): void {
  if (error instanceof ApiError && Array.isArray(error.details) && setError) {
    let placed = false;
    for (const d of error.details as { path?: string; message?: string }[]) {
      if (d.path && d.message) {
        setError(d.path as Path<T>, { type: "server", message: d.message });
        placed = true;
      }
    }
    if (placed) return;
  }
  toast.error(error instanceof Error ? error.message : "Something went wrong.");
}
