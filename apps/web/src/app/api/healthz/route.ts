export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    {
      status: "ok",
      sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      deploymentId: process.env.VERCEL_DEPLOYMENT_ID ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
