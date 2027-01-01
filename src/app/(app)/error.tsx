"use client";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/ui/display";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div className="panel"><Empty icon={TriangleAlert} title="حدث خطأ أثناء فتح الصفحة" action={<Button variant="primary" onClick={reset}>إعادة المحاولة</Button>}>بياناتك محفوظة. إذا تكررت المشكلة، فأعد تشغيل البرنامج.</Empty></div>;
}
