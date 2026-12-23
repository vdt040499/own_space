import { Skeleton } from "@/components/ui/skeleton";

const PARAGRAPH_COUNT = 3;

export default function Loading() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 md:px-8">
      <Skeleton className="h-9 w-2/3" />
      <div className="mt-6 flex flex-col gap-4">
        {Array.from({ length: PARAGRAPH_COUNT }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
