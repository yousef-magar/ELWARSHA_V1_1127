"use client";
import { Button } from "@/components/ui/button";
import { Field, Input, useForm } from "@/components/ui/form";
import { FeedbackProvider } from "@/components/ui/overlay";
import { api } from "@/lib/api";

function Login() {
  const f = useForm({ username: "", password: "" });
  return (
    <form noValidate className="space-y-4" onSubmit={f.submit(async () => { await api("POST", "/api/auth/login", f.values); location.assign("/"); })}>
      <Field label="اسم المستخدم" {...f.state("username")}>{(p) => <Input {...p} {...f.bind("username")} dir="ltr" autoComplete="username" autoFocus />}</Field>
      <Field label="كلمة المرور" {...f.state("password")}>{(p) => <Input {...p} {...f.bind("password")} dir="ltr" type="password" autoComplete="current-password" />}</Field>
      <Button type="submit" variant="primary" className="w-full" loading={f.saving}>دخول</Button>
    </form>
  );
}
function Setup() {
  const f = useForm({ workshopName: "", name: "", username: "", password: "" });
  return (
    <form noValidate className="space-y-4" onSubmit={f.submit(async () => { await api("POST", "/api/auth/setup", f.values); location.assign("/"); })}>
      <Field label="اسم الورشة" {...f.state("workshopName")}>{(p) => <Input {...p} {...f.bind("workshopName")} autoFocus />}</Field>
      <Field label="اسمك" {...f.state("name")}>{(p) => <Input {...p} {...f.bind("name")} autoComplete="name" />}</Field>
      <Field label="اسم المستخدم (بالإنجليزية)" {...f.state("username")}>{(p) => <Input {...p} {...f.bind("username")} dir="ltr" autoComplete="username" />}</Field>
      <Field label="كلمة المرور" hint="8 أحرف على الأقل" {...f.state("password")}>{(p) => <Input {...p} {...f.bind("password")} dir="ltr" type="password" autoComplete="new-password" />}</Field>
      <Button type="submit" variant="primary" className="w-full" loading={f.saving}>بدء الاستخدام</Button>
    </form>
  );
}
export const LoginForm = () => <FeedbackProvider><Login /></FeedbackProvider>;
export const SetupForm = () => <FeedbackProvider><Setup /></FeedbackProvider>;
