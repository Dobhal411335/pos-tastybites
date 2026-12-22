"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function EmployeeIndexPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/sales/login");
  }, [router]);

  return (
    <div className="min-h-screen bg-background flex items-center justify-center font-serif text-foreground">
      Redirecting to login...
    </div>
  );
}
