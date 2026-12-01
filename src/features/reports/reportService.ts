import { supabase } from '../../lib/supabaseClient';

export async function submitReport(kind: string, target: string | null, category: string, details: string, requestId: string): Promise<number> {
  const result = await supabase.rpc('submit_report_v1', {
    p_request: requestId, p_kind: kind, p_target: target,
    p_category: category, p_details: details,
  });
  if (result.error || !result.data) throw result.error ?? new Error('Report failed.');
  return result.data as number;
}
