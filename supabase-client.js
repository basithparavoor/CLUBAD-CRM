// supabase-client.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

// Replace these with your actual Supabase project credentials
const SUPABASE_URL = 'https://nptvbgrmjybqzrxpqxqv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_tkz9I1PLJ-L7eQmX_xVZvw_BjUOTxP5';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);