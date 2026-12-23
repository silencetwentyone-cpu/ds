import { createFileRoute } from "@tanstack/react-router";
import { Cabinet } from "@/components/ds/cabinet";

export const Route = createFileRoute("/")({
  component: Cabinet,
});
