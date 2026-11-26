-- PostgREST reloads the project catalog as authenticator. On Nano, the time zone
-- query alone took 7.4 seconds and catalog builds repeatedly exceeded 8 seconds.
-- The anon and authenticated impersonation roles retain their 3s/8s timeouts.
ALTER ROLE authenticator SET statement_timeout = '30s';
NOTIFY pgrst, 'reload config';
