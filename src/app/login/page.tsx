import { Suspense } from "react";
import { LoginForm } from "@/plugins/auth";
import { buildMetadata } from "@/plugins/seo";
import { Section } from "@/plugins/ui";

export const metadata = buildMetadata({ title: "Log in", path: "/login", noIndex: true });

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Section>
      <div style={{ maxWidth: 420, margin: "2rem auto" }}>
        <h1 className="display">Owner login</h1>
        <p style={{ color: "var(--muted)", marginTop: 0 }}>Sign in to manage bookings and time off.</p>
      <Suspense fallback={<LoginForm />}>
        <LoginWithRedirect searchParams={searchParams} />
      </Suspense>
      </div>
    </Section>
  );
}

async function LoginWithRedirect({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : "/admin"} />;
}
