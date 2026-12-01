import { Validation } from '../../lib/validation.ts';

export type ComposerMode = 'post' | 'outing';
export type ComposerMediaKind = 'image' | 'video' | null;
export type ComposerReplyPolicy = 'everyone' | 'followers' | 'off';

interface ValidationArgs {
  composerMode: ComposerMode;
  draft: string;
  selectedMediaUri?: string;
  selectedMediaKind?: ComposerMediaKind;
  selectedOutingId: number | null;
}

export const getComposerValidationError = ({
  composerMode,
  draft,
  selectedMediaUri,
  selectedMediaKind,
  selectedOutingId,
}: ValidationArgs): string | null => {
  const v = Validation.postText(draft, !!selectedMediaUri);
  if (!v.isValid) return v.error;
  
  if (selectedMediaKind && !selectedMediaUri) return 'Attached media is invalid.';
  if (composerMode === 'outing' && !selectedOutingId) return 'Select an outing to announce.';
  if (draft.trim().length > 500) return 'Keep caption under 500 characters.';
  
  return null;
};
