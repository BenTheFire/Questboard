import { Compass } from "lucide-react";
import { useParams } from "react-router-dom";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";

export function GroupPlaceholderPage() {
  const { groupSlug } = useParams<{ groupSlug: string }>();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-crimson-400" />
          URL-Scoped Group Context: <span className="font-mono text-crimson-300">/g/{groupSlug}</span>
        </CardTitle>
      </CardHeader>
      <p className="text-sm leading-relaxed text-stone-300">
        This placeholder confirms URL-scoped multi-tenant routing is wired in the SPA. Phase 1
        Milestone 1 will mount the Group Switcher, Group Ruleset Library, Campaigns, Player
        Profiles, and Questboard under this route boundary.
      </p>
    </Card>
  );
}
