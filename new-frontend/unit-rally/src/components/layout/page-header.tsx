export function PageHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold tracking-[0.12em] text-primary uppercase">
        {eyebrow}
      </p>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
        {title}
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
