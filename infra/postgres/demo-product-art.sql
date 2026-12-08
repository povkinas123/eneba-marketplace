-- Run in the sandbox Neon SQL Editor after the storefront serves the artwork.
-- The expected identities follow the committed synthetic catalog snapshot.
WITH titles (position, title, directory) AS (
    VALUES
        (1, 'Orbit Workshop', 'orbit-workshop'),
        (2, 'Mosslight Harbor', 'mosslight-harbor'),
        (3, 'Anvil Moon', 'anvil-moon'),
        (4, 'Paper Caravan', 'paper-caravan'),
        (5, 'Quiet Current', 'quiet-current'),
        (6, 'Cinder Observatory', 'cinder-observatory'),
        (7, 'Cloud Orchard', 'cloud-orchard'),
        (8, 'Amber Circuit', 'amber-circuit'),
        (9, 'Tin Comet', 'tin-comet'),
        (10, 'Tidal Library', 'tidal-library'),
        (11, 'Lantern Foundry', 'lantern-foundry'),
        (12, 'Bramble Signal', 'bramble-signal'),
        (13, 'Saltglass Station', 'saltglass-station'),
        (14, 'Last Kite', 'last-kite'),
        (15, 'Fern Assembly', 'fern-assembly'),
        (16, 'Indigo Switchyard', 'indigo-switchyard'),
        (17, 'Sundial County', 'sundial-county'),
        (18, 'Pebble Relay', 'pebble-relay'),
        (19, 'Copper Meadow', 'copper-meadow'),
        (20, 'Stillwater Atlas', 'stillwater-atlas')
), platforms (slug, name) AS (
    VALUES ('steam', 'Steam'), ('playstation', 'PlayStation'), ('xbox', 'Xbox'), ('nintendo', 'Nintendo')
), editions (position, name) AS (
    VALUES (1, 'Standard'), (2, 'Deluxe'), (3, 'Complete'), (4, 'Collector')
), denominations (position, amount) AS (
    VALUES (1, 5), (2, 10), (3, 15), (4, 20), (5, 25), (6, 30), (7, 40), (8, 50), (9, 60), (10, 75)
), artwork (slug, name, platform, kind, image_url) AS (
    SELECT 'demo-' || platforms.slug || '-' || lpad(((editions.position - 1) * 20 + titles.position)::text, 2, '0'),
        titles.title || ' · ' || editions.name, platforms.name, 'game',
        '/seed/products/' || titles.directory || '/cover.webp'
    FROM titles CROSS JOIN platforms CROSS JOIN editions
    UNION ALL
    SELECT 'demo-gift-cards-' || lpad(((titles.position - 1) * 10 + denominations.position)::text, 2, '0'),
        titles.title || ' Gift Card · €' || denominations.amount, 'Gift Card', 'gift_card',
        '/seed/products/' || titles.directory || '/gift-card.webp'
    FROM titles CROSS JOIN denominations
    WHERE titles.position <= 8
), matched AS (
    SELECT product.image_url AS previous_image, artwork.image_url AS expected_image
    FROM artwork
    JOIN catalog.products AS product USING (slug, name, platform, kind)
), updated AS (
    UPDATE catalog.products AS product
    SET image_url = artwork.image_url
    FROM artwork
    WHERE product.slug = artwork.slug
      AND product.name = artwork.name
      AND product.platform = artwork.platform
      AND product.kind = artwork.kind
      AND COALESCE(product.image_url, '') ~ '^[[:space:]]*$'
    RETURNING product.id
)
SELECT (SELECT count(*) FROM artwork) AS expected_products,
    (SELECT count(*) FROM matched) AS matched_products,
    (SELECT count(*) FROM updated) AS updated_products,
    -- The data-modifying CTE and this query see the same pre-update snapshot.
    (SELECT count(*) FROM matched WHERE previous_image = expected_image)
        + (SELECT count(*) FROM updated) AS expected_images,
    (SELECT count(*) FROM matched
        WHERE previous_image <> expected_image AND previous_image !~ '^[[:space:]]*$') AS preserved_other_images;
