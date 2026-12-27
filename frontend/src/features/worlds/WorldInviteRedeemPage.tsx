import { ArrowRight, Globe } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { usePreviewWorldInvite, useRedeemWorldInvite } from "@/features/worlds/useWorlds";

export function WorldInviteRedeemPage() {
  const { token = "" } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const previewQuery = usePreviewWorldInvite(token);
  const redeemMutation = useRedeemWorldInvite();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleJoin = async () => {
    setErrorMsg(null);
    try {
      const world = await redeemMutation.mutateAsync(token);
      navigate(`/w/${world.slug}`, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to redeem invite");
    }
  };

  if (previewQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-stone-400">Checking invite link...</div>;
  }

  if (previewQuery.isError || !previewQuery.data) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <h1 className="text-lg font-bold text-stone-100">Invalid Invite Link</h1>
        <p className="mt-2 text-xs text-stone-400">
          This Foundry World invite link was not found or has been deleted.
        </p>
        <div className="mt-4">
          <Button asChild variant="secondary" size="sm">
            <Link to="/">Return to Worlds Hub</Link>
          </Button>
        </div>
      </Card>
    );
  }

  const invite = previewQuery.data;

  return (
    <Card className="mx-auto max-w-md space-y-4 p-6 text-center">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-crimson-950 text-crimson-300 ring-1 ring-crimson-700/60">
        <Globe className="h-6 w-6" />
      </div>
      <div>
        <h1 className="text-xl font-bold text-stone-100">Join {invite.world_title}</h1>
        <p className="mt-1 text-xs text-stone-400">
          Role: <strong className="uppercase text-stone-200">{invite.default_role}</strong>
          {invite.label ? ` • ${invite.label}` : ""}
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-800/70 bg-red-950/60 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {invite.is_usable ? (
        <Button className="w-full" disabled={redeemMutation.isPending} onClick={() => void handleJoin()}>
          {redeemMutation.isPending ? "Joining..." : "Join Foundry World"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      ) : (
        <p className="text-xs text-amber-300">
          This invite has expired, been revoked, or reached its maximum number of uses.
        </p>
      )}
    </Card>
  );
}
