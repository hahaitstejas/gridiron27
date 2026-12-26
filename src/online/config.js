// Supabase project for Gridiron 27's online features (accounts, cloud saves, community files). The anon key is meant
// to be public (it ships in every browser build); what each player may read or write is enforced by the row-level
// security in supabase/schema.sql. Empty = online features stay off. A .env with VITE_SUPABASE_URL /
// VITE_SUPABASE_ANON_KEY overrides these (a fork with its own project).
const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};
// Needs supabase/linkgames.sql run once in the project (done for the default one).
export const PLAY_BY_LINK = true;
export const SUPABASE_URL = env.VITE_SUPABASE_URL || 'https://clnugyyjwlbkccgesnsx.supabase.co';
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_xRwHkyNDB6HPHxKzp7jQfw_Gmi98cUX';
