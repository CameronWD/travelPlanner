import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { markFlagFine, unmarkFlagFine } from "@/server/actions/flag-dismissals";
import { runWrite } from "../run-tool";
import { loadFlagsForMcp } from "../reads/flags";

export function registerMarkedFineTools(server: McpServer): void {
  server.registerTool(
    "mark_flag_fine",
    {
      title: "Mark flag fine",
      description:
        "Marks one flag from get_flags as fine, when the person says it is not a problem. Pass its flagId and the fingerprint get_flags returned with it; if the flag has changed since, it is refused, so read get_flags again and check with the person. A travel-time flag is hidden for every Traveller until either thing's time or place, or the travel time, changes; a very short stay flag until that Stop's number of nights changes. Only flags get_flags gives a flagId (travel-time flags and very short stays) can be marked fine. Never mark a flag fine on your own judgement; only when the person says so. Returns the trip's flags as they now stand.",
      inputSchema: { tripId: z.string(), flagId: z.string(), fingerprint: z.string() },
    },
    ({ tripId, flagId, fingerprint }) =>
      runWrite("mark_flag_fine", () => markFlagFine(tripId, flagId, fingerprint), () => loadFlagsForMcp(tripId)),
  );

  server.registerTool(
    "unmark_flag_fine",
    {
      title: "Unmark flag fine",
      description: "Shows a flag that was marked fine again (its flagId from get_flags' markedFine). Returns the trip's flags as they now stand.",
      inputSchema: { tripId: z.string(), flagId: z.string() },
    },
    ({ tripId, flagId }) =>
      runWrite("unmark_flag_fine", () => unmarkFlagFine(tripId, flagId), () => loadFlagsForMcp(tripId)),
  );
}
