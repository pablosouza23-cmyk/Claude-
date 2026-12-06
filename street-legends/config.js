// Public runtime configuration. The deploy build (tools/build.mjs) regenerates this file
// from environment variables. Only PUBLIC values belong here: the Supabase project URL and
// its anon key (safe to expose: Row Level Security protects the data). Never put the
// service-role key in this file or anywhere in the client.
window.SL_CONFIG = window.SL_CONFIG || { supabaseUrl: '', supabaseAnonKey: '', multiplayerUrl: '' };
