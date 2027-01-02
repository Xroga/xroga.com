import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WORKFORCE_ON } from "@/components/workforce/api";
import { EmployeesApp } from "@/components/workforce/EmployeesApp";

export const metadata: Metadata = { title: "AI Employees | Xroga", robots: { index: false, follow: false } };

export default function EmployeesPage() {
  if (!WORKFORCE_ON) notFound();
  return <EmployeesApp />;
}
