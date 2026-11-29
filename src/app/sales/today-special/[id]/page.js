"use client";

import { useParams } from "next/navigation";
import TodaySpecialForm from "@/components/sales/TodaySpecialForm";

export default function EditTodaySpecialPage() {
  const { id } = useParams();
  return <TodaySpecialForm mode="edit" specialId={id} />;
}
