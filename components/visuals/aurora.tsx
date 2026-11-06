import { cn } from "@/lib/utils";

export function Aurora({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
    >
      <div className="animate-aurora-a absolute -top-56 left-1/2 h-[620px] w-[980px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(231,138,83,0.20),rgba(231,138,83,0.04)_45%,transparent_70%)] blur-2xl" />
      <div className="animate-aurora-b absolute top-40 -left-40 h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(95,135,135,0.20),transparent_66%)] blur-3xl" />
      <div className="animate-aurora-b absolute -right-32 top-10 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(217,179,108,0.12),transparent_66%)] blur-3xl [animation-delay:-8s]" />
      <div className="absolute bottom-0 left-1/2 h-64 w-[80%] -translate-x-1/2 bg-[radial-gradient(ellipse_at_bottom,rgba(231,138,83,0.08),transparent_70%)]" />
    </div>
  );
}
