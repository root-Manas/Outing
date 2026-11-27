import { Trigger } from "@trigger.dev/sdk";
import { supabase } from "@trigger.dev/supabase";

// Attendance points
export const updatePointsOnAttendance = new Trigger({
  id: "update-points-on-attendance",
  name: "Update Points on Attendance",
  on: supabase.onUpdate({
    table: "outing_attendees",
    filter: {
      status: ["attended"],
    },
  }),
  run: async (event, ctx) => {
    const { user_id } = event.record;
    
    // Update user points in public.profiles using an RPC
    await ctx.runTask("increment-points", async () => {
      const { error } = await supabase.rpc("increment_user_points", { 
        p_user_id: user_id, 
        p_amount: 10 
      });
      if (error) throw error;
    });
    
    ctx.logger.info(`Updated points for user ${user_id}`);
  },
});
