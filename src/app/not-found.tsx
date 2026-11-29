import { Button, Section } from "@/plugins/ui";

export default function NotFound() {
  return (
    <Section>
      <h1>Page not found</h1>
      <p>That page or booking doesn&apos;t exist. If you followed a link from an email, check that the whole link was copied.</p>
      <Button href="/">Back to home</Button>
    </Section>
  );
}
