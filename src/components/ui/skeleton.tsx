import { cn } from "cn";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("shine rounded-md bg-muted", className)}
      {...props}
    />
  );
}

export { Skeleton };
