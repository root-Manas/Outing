import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@env';

const supabaseUrl = SUPABASE_URL;
const supabaseAnonKey = SUPABASE_ANON_KEY;
const FALLBACK_SUPABASE_URL = 'https://invalid.local';
const FALLBACK_SUPABASE_ANON_KEY = 'invalid-anon-key';

const missingEnvVars: string[] = [];
if (!supabaseUrl) missingEnvVars.push('SUPABASE_URL');
if (!supabaseAnonKey) missingEnvVars.push('SUPABASE_ANON_KEY');

export const supabaseConfigError =
  missingEnvVars.length > 0
    ? `Missing required environment variables: ${missingEnvVars.join(', ')}`
    : null;

export const supabase = createClient(
  supabaseUrl || FALLBACK_SUPABASE_URL,
  supabaseAnonKey || FALLBACK_SUPABASE_ANON_KEY,
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);
