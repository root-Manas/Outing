import { Trigger } from "@trigger.dev/sdk";
import { supabase } from "@trigger.dev/supabase";

// 1. New Message Notification Job
export const newMessageNotification = new Trigger({
  id: "new-message-notification",
  name: "New Message Notification",
  on: supabase.onInsert({
    table: "messages",
  }),
  run: async (event, ctx) => {
    const { sender_id, text, conversation_id } = event.record;
    
    // Fetch participants in the conversation (excluding the sender)
    const { data: participants } = await supabase
      .from("conversation_participants")
      .select("user_id")
      .eq("conversation_id", conversation_id)
      .neq("user_id", sender_id);
    
    if (!participants) return;

    // Send Push Notification via FCM/APNS (Mocked)
    for (const participant of participants) {
      await ctx.runTask(`send-push-${participant.user_id}`, async () => {
        ctx.logger.info(`Sending push to user ${participant.user_id}: ${text}`);
        // Integration with FCM/APNS would go here
      });
    }
  },
});

// 2. Gamification Job: Update Points on Attendance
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
