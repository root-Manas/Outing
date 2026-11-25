import { Validation } from '../src/services/validation';

describe('Validation service', () => {
  describe('name', () => {
    it('rejects too-short names', () => {
      expect(Validation.name('A')).toEqual({
        isValid: false,
        error: 'Name must be at least 2 characters.',
      });
    });

    it('rejects names longer than 50 chars', () => {
      const longName = 'a'.repeat(51);
      expect(Validation.name(longName)).toEqual({
        isValid: false,
        error: 'Name is too long (max 50).',
      });
    });
  });

  describe('email', () => {
    it('accepts valid email', () => {
      expect(Validation.email('user@example.com').isValid).toBe(true);
    });

    it('rejects invalid email', () => {
      const result = Validation.email('bad-email');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Please enter a valid email address.');
    });
  });

  describe('password', () => {
    it('accepts strong password', () => {
      expect(Validation.password('Abcd@123').isValid).toBe(true);
    });

    it('rejects password missing symbol', () => {
      const result = Validation.password('Abcd1234');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Add a symbol (e.g. @, #, !).');
    });

    it('rejects password missing uppercase first (ordered rule checks)', () => {
      expect(Validation.password('abcd@123').error).toBe('Add an uppercase letter.');
    });

    it('rejects password missing digit', () => {
      expect(Validation.password('Abcd@xyz').error).toBe('Add a digit.');
    });
  });

  describe('age', () => {
    it('rejects non-numeric age', () => {
      expect(Validation.age('abc')).toEqual({
        isValid: false,
        error: 'Age must be a number.',
      });
    });

    it('enforces minimum and maximum bounds', () => {
      expect(Validation.age(12).error).toBe('You must be at least 13 to use Outing.');
      expect(Validation.age(121).error).toBe('Please enter a valid age.');
      expect(Validation.age(25).isValid).toBe(true);
    });
  });

  describe('phone', () => {
    it('allows empty phone (optional)', () => {
      expect(Validation.phone('').isValid).toBe(true);
    });

    it('normalizes non-digit characters and validates length', () => {
      expect(Validation.phone('+91 98765').error).toBe('Phone number must be 10 digits.');
      expect(Validation.phone('+91 98765 43210').isValid).toBe(true);
    });
  });

  describe('outingDate', () => {
    it('rejects invalid date/time format', () => {
      const result = Validation.outingDate('not-a-date', 'xx:yy');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid date or time format.');
    });

    it('rejects a calendar date that rolls over to another month', () => {
      expect(Validation.outingDate('2099-02-30', '12:00').isValid).toBe(false);
    });

    it('rejects past date', () => {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const date = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      const result = Validation.outingDate(date, '09:00');
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Outing cannot be in the past.');
    });
  });

  describe('maxAttendees', () => {
    it('enforces attendee limits', () => {
      expect(Validation.maxAttendees(1).error).toBe('Outings need at least 2 people.');
      expect(Validation.maxAttendees(1001).error).toBe('Max attendees cannot exceed 1000.');
      expect(Validation.maxAttendees(NaN).isValid).toBe(false);
      expect(Validation.maxAttendees(2.5).isValid).toBe(false);
      expect(Validation.maxAttendees(20).isValid).toBe(true);
    });
  });

  describe('postText', () => {
    it('rejects empty post without media', () => {
      const result = Validation.postText('   ', false);
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Please add some text or media.');
    });

    it('accepts empty post with media', () => {
      expect(Validation.postText('   ', true).isValid).toBe(true);
    });

    it('rejects overly long post text', () => {
      expect(Validation.postText('x'.repeat(2001), false).error).toBe('Post is too long.');
    });
  });

  describe('commentText', () => {
    it('rejects empty and oversized comments', () => {
      expect(Validation.commentText('   ').error).toBe('Comment cannot be empty.');
      expect(Validation.commentText('x'.repeat(501)).error).toBe('Comment is too long.');
      expect(Validation.commentText('Looks good').isValid).toBe(true);
    });
  });
});
