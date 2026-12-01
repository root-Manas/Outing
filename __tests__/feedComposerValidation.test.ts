import { getComposerValidationError } from '../src/features/feed/feedComposerValidation.ts';

describe('getComposerValidationError', () => {
  it('prioritizes base post validation before outing checks', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: '   ',
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: null,
    });

    expect(result).toBe('Please add some text or media.');
  });

  it('rejects empty post without media', () => {
    const result = getComposerValidationError({
      composerMode: 'post',
      draft: '   ',
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: null,
    });

    expect(result).toBe('Please add some text or media.');
  });

  it('allows post with media and no text', () => {
    const result = getComposerValidationError({
      composerMode: 'post',
      draft: '   ',
      selectedMediaUri: 'file:///tmp/image.jpg',
      selectedMediaKind: 'image',
      selectedOutingId: null,
    });

    expect(result).toBeNull();
  });

  it('rejects invalid media state when kind exists but uri is missing', () => {
    const result = getComposerValidationError({
      composerMode: 'post',
      draft: 'hello',
      selectedMediaUri: undefined,
      selectedMediaKind: 'video',
      selectedOutingId: null,
    });

    expect(result).toBe('Attached media is invalid.');
  });

  it('requires outing selection in outing mode', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: 'See you there',
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: null,
    });

    expect(result).toBe('Select an outing to announce.');
  });

  it('allows outing mode when media exists and outing selected with empty text', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: '   ',
      selectedMediaUri: 'file:///tmp/video.mp4',
      selectedMediaKind: 'video',
      selectedOutingId: 21,
    });

    expect(result).toBeNull();
  });

  it('enforces 500 character limit in outing mode', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: 'a'.repeat(501),
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: 10,
    });

    expect(result).toBe('Keep caption under 500 characters.');
  });

  it('allows valid outing announcement', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: 'Warm-up starts at 6:15',
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: 10,
    });

    expect(result).toBeNull();
  });

  it('allows exactly 500 chars in outing mode', () => {
    const result = getComposerValidationError({
      composerMode: 'outing',
      draft: 'a'.repeat(500),
      selectedMediaUri: undefined,
      selectedMediaKind: null,
      selectedOutingId: 9,
    });

    expect(result).toBeNull();
  });
});
