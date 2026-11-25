/**
 * Core Validation Service for Outing App
 */

export interface ValidationResult {
  isValid: boolean;
  error: string | null;
}

export const Validation = {
  // ─── AUTH & PROFILE ───
  
  name: (val: string): ValidationResult => {
    if (!val || val.trim().length < 2) return { isValid: false, error: "Name must be at least 2 characters." };
    if (val.length > 50) return { isValid: false, error: "Name is too long (max 50)." };
    return { isValid: true, error: null };
  },

  email: (val: string): ValidationResult => {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!val || !regex.test(val.trim())) return { isValid: false, error: "Please enter a valid email address." };
    return { isValid: true, error: null };
  },

  password: (val: string): ValidationResult => {
    if (!val || val.length < 6) return { isValid: false, error: "Password must be at least 6 characters." };
    if (!/[a-z]/.test(val)) return { isValid: false, error: "Add a lowercase letter." };
    if (!/[A-Z]/.test(val)) return { isValid: false, error: "Add an uppercase letter." };
    if (!/[0-9]/.test(val)) return { isValid: false, error: "Add a digit." };
    if (!/[^a-zA-Z0-9]/.test(val)) return { isValid: false, error: "Add a symbol (e.g. @, #, !)." };
    return { isValid: true, error: null };
  },

  age: (val: string | number): ValidationResult => {
    const age = Number(val);
    if (!Number.isInteger(age)) return { isValid: false, error: "Age must be a number." };
    if (age < 13) return { isValid: false, error: "You must be at least 13 to use Outing." };
    if (age > 120) return { isValid: false, error: "Please enter a valid age." };
    return { isValid: true, error: null };
  },

  city: (val: string): ValidationResult => {
    if (!val || val.trim().length < 2) return { isValid: false, error: "Please enter your city." };
    return { isValid: true, error: null };
  },

  phone: (val: string): ValidationResult => {
    if (!val) return { isValid: true, error: null }; // Optional
    const clean = val.replace(/\D/g, '');
    if (clean.length > 0 && clean.length < 10) return { isValid: false, error: "Phone number must be 10 digits." };
    return { isValid: true, error: null };
  },

  // ─── OUTINGS ───

  outingTitle: (val: string): ValidationResult => {
    if (!val || val.trim().length < 5) return { isValid: false, error: "Title must be at least 5 characters." };
    if (val.length > 100) return { isValid: false, error: "Title is too long." };
    return { isValid: true, error: null };
  },

  outingDate: (date: string, time: string): ValidationResult => {
    try {
      const now = new Date();
      const selected = new Date(`${date}T${time}`);
      const actualDate = [selected.getFullYear(), String(selected.getMonth() + 1).padStart(2, '0'),
        String(selected.getDate()).padStart(2, '0')].join('-');
      const actualTime = [selected.getHours(), selected.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
      if (actualDate !== date || actualTime !== time) return { isValid: false, error: "Invalid date or time format." };
      if (selected < now) return { isValid: false, error: "Outing cannot be in the past." };
      return { isValid: true, error: null };
    } catch {
      return { isValid: false, error: "Invalid date/time." };
    }
  },

  maxAttendees: (val: number): ValidationResult => {
    if (!Number.isInteger(val)) return { isValid: false, error: "Enter a whole number of attendees." };
    if (val < 2) return { isValid: false, error: "Outings need at least 2 people." };
    if (val > 1000) return { isValid: false, error: "Max attendees cannot exceed 1000." };
    return { isValid: true, error: null };
  },

  // ─── SOCIAL ───

  postText: (val: string, hasMedia: boolean): ValidationResult => {
    if (!val.trim() && !hasMedia) return { isValid: false, error: "Please add some text or media." };
    if (val.length > 2000) return { isValid: false, error: "Post is too long." };
    return { isValid: true, error: null };
  },

  commentText: (val: string): ValidationResult => {
    if (!val.trim()) return { isValid: false, error: "Comment cannot be empty." };
    if (val.length > 500) return { isValid: false, error: "Comment is too long." };
    return { isValid: true, error: null };
  }
};
