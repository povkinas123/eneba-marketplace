-- +goose Up
CREATE FUNCTION catalog.normalize_search_text(input text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN btrim(regexp_replace(lower(input), '[^[:alnum:]]+', ' ', 'g'));

ALTER TABLE catalog.products ADD COLUMN search_aliases text NOT NULL DEFAULT '';
ALTER TABLE catalog.products ADD COLUMN search_text text GENERATED ALWAYS AS (
    catalog.normalize_search_text(name || ' ' || search_aliases)
) STORED NOT NULL;

CREATE INDEX products_active_search_text_trgm_idx ON catalog.products
    USING gin (search_text public.gin_trgm_ops) WHERE active;

CREATE FUNCTION catalog.product_search_rank(document text, term text) RETURNS double precision
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN 0.50 * (document ILIKE term || '%')::integer
    + 0.40 * public.word_similarity(term, document)
    + 0.10 * ts_rank(to_tsvector('simple', document), plainto_tsquery('simple', term), 32);

-- +goose Down
DROP FUNCTION catalog.product_search_rank(text, text);
DROP INDEX catalog.products_active_search_text_trgm_idx;
ALTER TABLE catalog.products DROP COLUMN search_text, DROP COLUMN search_aliases;
DROP FUNCTION catalog.normalize_search_text(text);
