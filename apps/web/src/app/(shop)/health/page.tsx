import { HealthPanel } from "@/features/home/health-panel";

export default function HealthPage() {
  return (
    <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-5 px-gutter py-8 sm:py-12">
      <h1 className="text-display font-bold">API health</h1>
      <div className="grid gap-3 rounded-card border border-border bg-surface p-5">
        <HealthPanel />
      </div>
    </main>
  );
}
