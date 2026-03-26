import { getComposerValidationError } from '../src/screens/feedComposerValidation';

describe('feed composer validation', () => {
  it('requires text or media for standard posts', () => {
    expect(getComposerValidationError({
      composerMode: 'post',
      draft: '   ',
      selectedOutingId: null,
    })).toBe('Add text or media to post.');

    expect(getComposerValidationError({
      composerMode: 'post',
      draft: 'Photo only',
      selectedOutingId: null,
      selectedMediaKind: 'image',
      selectedMediaUri: 'file:///tmp/photo.jpg',
    })).toBeNull();

    expect(getComposerValidationError({
      composerMode: 'post',
      draft: '',
      selectedOutingId: null,
      selectedMediaKind: 'video',
      selectedMediaUri: 'file:///tmp/clip.mp4',
    })).toBeNull();

    expect(getComposerValidationError({
      composerMode: 'post',
      draft: 'Hello world',
      selectedOutingId: null,
    })).toBeNull();
  });

  it('catches invalid media attachment state', () => {
    expect(getComposerValidationError({
      composerMode: 'post',
      draft: '',
      selectedOutingId: null,
      selectedMediaKind: 'video',
    })).toBe('Attached media is invalid.');
  });

  it('requires outing selection for outing posts', () => {
    expect(getComposerValidationError({
      composerMode: 'outing',
      draft: '',
      selectedOutingId: null,
    })).toBe('Select an outing to announce.');

    expect(getComposerValidationError({
      composerMode: 'outing',
      draft: '',
      selectedOutingId: 42,
    })).toBeNull();
  });

  it('caps max caption length to 500 chars', () => {
    expect(getComposerValidationError({
      composerMode: 'post',
      draft: 'a'.repeat(501),
      selectedOutingId: null,
    })).toBe('Keep caption under 500 characters.');
  });
});
