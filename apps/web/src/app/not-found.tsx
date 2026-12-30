import { Badge, ButtonLink, Card } from "@/components/ui";

export default function NotFoundPage() {
  return (
    <main data-testid="not-found-page" className="mx-auto max-w-2xl px-4 py-12">
      <Card tone="gold" className="space-y-5">
        <Badge tone="ink">404 · Page not found</Badge>
        <h1 className="text-5xl text-ink sm:text-6xl">This plate isn&apos;t on the table.</h1>
        <p className="text-base font-semibold text-ink/85">
          The page you looked for doesn&apos;t exist or may have moved. Jump straight back into the
          rescue loop below.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <ButtonLink href="/" variant="forest">
            Back to home
          </ButtonLink>
          <ButtonLink href="/ngo/discover" variant="cream">
            Discover surplus
          </ButtonLink>
          <ButtonLink href="/help" variant="orange">
            Rescue guide
          </ButtonLink>
        </div>
      </Card>
    </main>
  );
}
