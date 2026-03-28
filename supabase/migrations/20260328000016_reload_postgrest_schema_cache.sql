-- Force PostgREST to reload schema cache after RPC additions/renames.
NOTIFY pgrst, 'reload schema';
