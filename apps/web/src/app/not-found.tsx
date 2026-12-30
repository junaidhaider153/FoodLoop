import { ButtonLink, Card, Stamp } from "@/components/ui";

export default function NotFoundPage() {
  return (
    <main data-testid="not-found-page" className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <div className="relative">
        <div className="mb-4 sm:absolute sm:-right-3 sm:-top-5 sm:z-10">
          <Stamp label="Loop broken" tone="urgent" size="md" />
        </div>

        <Card tone="gold" className="space-y-5 p-6 shadow-brutal-xl sm:p-10">
          <p className="font-display-heading text-[clamp(96px,18vw,200px)] leading-[0.85] text-ink">
            404
          </p>
          <h1 className="text-4xl text-ink sm:text-5xl">
            This plate isn&apos;t on the table.
          </h1>
          <p className="max-w-lg text-base font-semibold text-ink/85">
            The route you opened doesn&apos;t exist or may have moved. Jump straight back into the
            rescue loop below.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <ButtonLink href="/" variant="forest" size="lg">
              Back to home
            </ButtonLink>
            <ButtonLink href="/ngo/discover" variant="cream" size="lg">
              Discover surplus
            </ButtonLink>
            <ButtonLink href="/donor/listings" variant="orange" size="lg">
              Donor listings
            </ButtonLink>
            <ButtonLink href="/help" variant="sage" size="lg">
              Rescue guide
            </ButtonLink>
          </div>
        </Card>
      </div>
    </main>
  );
}
