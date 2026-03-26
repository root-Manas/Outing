export type ComposerMode = 'post' | 'outing';
export type ComposerMediaKind = 'image' | 'video' | null;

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
  if (draft.trim().length > 500) return 'Keep caption under 500 characters.';
  if (selectedMediaKind && !selectedMediaUri) return 'Attached media is invalid.';
  if (composerMode === 'outing' && !selectedOutingId) return 'Select an outing to announce.';
  if (composerMode === 'post' && !draft.trim() && !selectedMediaUri) return 'Add text or media to post.';
  return null;
};
