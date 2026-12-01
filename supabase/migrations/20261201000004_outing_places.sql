CREATE SCHEMA outing_places_private;
REVOKE ALL ON SCHEMA outing_places_private FROM PUBLIC, anon, authenticated;

CREATE TABLE outing_places_private.outing_places (
  outing_id bigint PRIMARY KEY REFERENCES public.outings(id) ON DELETE CASCADE,
  place_id bytea NOT NULL,
  label_key text NOT NULL,
  latitude numeric(8,5) NOT NULL,
  longitude numeric(8,5) NOT NULL
);
ALTER TABLE outing_places_private.outing_places ENABLE ROW LEVEL SECURITY;
CREATE INDEX outing_places_by_place ON outing_places_private.outing_places(place_id, outing_id);
CREATE VIEW outing_places_private.places WITH (security_invoker=true) AS
  SELECT DISTINCT place_id, label_key, latitude, longitude FROM outing_places_private.outing_places;

CREATE FUNCTION outing_places_private.resolve_pin(venue text, point public.geography)
RETURNS TABLE(place_id bytea, label_key text, latitude numeric, longitude numeric, exact_point public.geography)
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  pin text[];
  digits integer;
BEGIN
  IF venue IS NULL OR length(venue) > 2048 THEN RETURN; END IF;
  pin := regexp_match(btrim(venue),
    '^(?:(.*?)\s+@\s*)?([+-]?[0-9]{1,3}(?:[.][0-9]+)?)\s*,\s*([+-]?[0-9]{1,3}(?:[.][0-9]+)?)$');
  IF pin IS NULL THEN RETURN; END IF;
  IF abs(pin[2]::float8)>90 OR abs(pin[3]::float8)>180
     OR abs(public.st_y(point::public.geometry)-pin[2]::float8)>0.0000001
     OR abs(public.st_x(point::public.geometry)-pin[3]::float8)>0.0000001 THEN RETURN; END IF;
  label_key := btrim(regexp_replace(lower(normalize(coalesce(pin[1], ''), NFC)), '[[:space:][:punct:]]+', ' ', 'g'));
  IF label_key IN ('pinned location','google maps location','current location') THEN label_key := ''; END IF;
  digits := CASE WHEN label_key='' THEN 5 ELSE 4 END;
  latitude := round(pin[2]::numeric, digits);
  longitude := round(pin[3]::numeric, digits);
  place_id := sha256(convert_to(label_key || '|' || latitude::text || '|' || longitude::text, 'UTF8'));
  exact_point := public.st_setsrid(public.st_makepoint(pin[3]::float8,pin[2]::float8),4326)::public.geography;
  RETURN NEXT;
END $$;

CREATE FUNCTION outing_places_private.link_outing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  resolved record;
BEGIN
  SELECT * INTO resolved FROM outing_places_private.resolve_pin(NEW.location_name, NEW.location);
  IF FOUND AND NEW.location IS NOT NULL THEN
    INSERT INTO outing_places_private.outing_places AS links(outing_id, place_id, label_key, latitude, longitude)
    VALUES (NEW.id, resolved.place_id, resolved.label_key, resolved.latitude, resolved.longitude)
    ON CONFLICT (outing_id) DO UPDATE SET place_id=excluded.place_id, label_key=excluded.label_key,
      latitude=excluded.latitude, longitude=excluded.longitude WHERE links.place_id<>excluded.place_id;
  ELSIF TG_OP='UPDATE' THEN
    DELETE FROM outing_places_private.outing_places WHERE outing_id=NEW.id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER link_outing_place AFTER INSERT OR UPDATE OF location_name, location ON public.outings
  FOR EACH ROW EXECUTE FUNCTION outing_places_private.link_outing();

WITH missing_pins AS MATERIALIZED (
  SELECT o.id,p.exact_point
    FROM public.outings o CROSS JOIN LATERAL outing_places_private.resolve_pin(o.location_name,NULL) p
    WHERE o.location IS NULL AND o.location_name IS NOT NULL
)
UPDATE public.outings o SET location=m.exact_point FROM missing_pins m WHERE o.id=m.id;

INSERT INTO outing_places_private.outing_places(outing_id, place_id, label_key, latitude, longitude)
SELECT o.id, p.place_id, p.label_key, p.latitude, p.longitude
  FROM public.outings o CROSS JOIN LATERAL outing_places_private.resolve_pin(o.location_name,o.location) p
  WHERE o.location IS NOT NULL AND o.location_name IS NOT NULL
  ON CONFLICT (outing_id) DO NOTHING;

REVOKE ALL ON ALL TABLES IN SCHEMA outing_places_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA outing_places_private FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_related_place_outings_v1(p_outing bigint)
RETURNS TABLE(id bigint, title text, start_time timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY
    SELECT o.id, o.title, o.start_time
    FROM public.outings source
    JOIN outing_places_private.outing_places origin ON origin.outing_id=source.id
    JOIN outing_places_private.outing_places nearby ON nearby.place_id=origin.place_id AND nearby.outing_id<>source.id
    JOIN public.outings o ON o.id=nearby.outing_id
    WHERE source.id=p_outing AND source.status<>'cancelled' AND public.can_open_shared_outing_v1(source.id)
      AND (source.is_private IS FALSE OR outing_access_private.can_read_roster(source.id))
      AND o.is_private IS FALSE AND o.status='upcoming' AND o.start_time>=now()
      AND outing_access_private.outing_host_available(o.host_id)
    ORDER BY o.start_time, o.id LIMIT 8;
END $$;
REVOKE ALL ON FUNCTION public.get_related_place_outings_v1(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_related_place_outings_v1(bigint) TO authenticated;
NOTIFY pgrst,'reload schema';

