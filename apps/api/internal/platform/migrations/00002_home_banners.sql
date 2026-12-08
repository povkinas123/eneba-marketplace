-- +goose Up
CREATE TABLE home.banners (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title text NOT NULL CHECK (btrim(title) <> ''),
    image_url text NOT NULL CHECK (btrim(image_url) <> ''),
    href text NOT NULL CHECK (btrim(href) <> ''),
    position integer NOT NULL CHECK (position > 0),
    active boolean NOT NULL DEFAULT true,
    UNIQUE (position) DEFERRABLE INITIALLY IMMEDIATE
);

-- +goose Down
DROP TABLE home.banners;
