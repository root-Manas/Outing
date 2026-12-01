import { feedPreviewUrl } from '../src/features/media/feedPreview.ts';

const owner = 'fc881bb4-b3a6-4c9b-814a-0492026ca87c';
const base = 'posts/' + owner + '/v1-3f0db27e-dd34-41b5-a69e-4b9b14788e99';
const cdn = 'https://media.example/';
const origin = 'https://project.supabase.co/functions/v1/generate-upload-url';

describe('feed previews', () => {
  it.each([[cdn, '.jpg'], [origin, '.mp4']])('uses the published companion for %s %s', (endpoint, extension) => {
    expect(feedPreviewUrl(endpoint + '?key=' + encodeURIComponent(base + extension), owner))
      .toBe(endpoint + '?key=' + encodeURIComponent(base + '.preview.jpg'));
  });
  it('keeps legacy URLs, private namespaces and other users’ objects on their original path', () => {
    for (const key of [base.replace('/v1-', '/old-'), base.replace('/' + owner, '/other'), base.replace('posts/', 'avatars/'), base + '/nested']) {
      expect(feedPreviewUrl(cdn + '?key=' + encodeURIComponent(key + '.jpg'), owner)).toBeUndefined();
    }
    expect(feedPreviewUrl(cdn + '?key=%ZZ', owner)).toBeUndefined();
  });
});
