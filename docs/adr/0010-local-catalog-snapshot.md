# 0010. Local catalog snapshot and seed

- **Status** Proposed
- **Date** 2026-12-08
- **Supersedes** —

## Context

Local catalog and home development need reproducible products, regional variants, offers, inventory, and editorial placement. The public store and product pages embed Apollo state in their HTML. Listing state includes a cheapest offer with a named merchant. Product detail state includes partial auction data, and the browser fetches additional offers through a separate GraphQL service. [Eneba Steam listing](https://www.eneba.com/store/steam-games) · [Eneba product detail](https://www.eneba.com/steam-stardew-valley-steam-key-global)

## Decision

Commit a versioned, normalized snapshot with 80 synthetic products each for Steam, PlayStation, Xbox, Nintendo, and gift cards. Seed migrated local PostgreSQL explicitly in a transaction. Store money in EUR cents, retain entity IDs, and use deterministic IDs for the synthetic inventory. Map home blocks to the existing home section tables and store banners in an additive home migration. [PostgreSQL ADR](0009-postgresql-storage-and-migrations.md)

Require documented rights covering collection, storage, and Git redistribution before a live capture. Use anonymous public HTML, check current robots rules, and issue at most one request per second. Keep an ignored normalized cache, follow same-origin catalog pagination, and stop on access challenges or rate limits. Keep the current snapshot when a capture fails or falls short. Exclude reviews, personal information, and artwork without applicable rights. Permission for automated requests and permission to redistribute catalog data and images require separate verification. [Eneba robots rules](https://www.eneba.com/robots.txt) · [Eneba terms](https://www.eneba.com/terms-and-conditions) · [EU Database Directive](https://eur-lex.europa.eu/eli/dir/1996/9/art_7/oj/eng)

## Alternatives

The storefront's browser GraphQL requests provide deeper auction coverage and depend on an undocumented client contract. HTML supplies the catalog fields required for this seed with fewer requests. Eneba makes an XML or CSV feed available to approved affiliates, which could provide a documented source if its license permits repository redistribution. The documented merchant API is for approved sellers. [Eneba affiliate program](https://www.eneba.com/us/become-affiliate) · [Eneba merchant API](https://api.eneba.com/documentation/)

## Consequences

Local seeding and tests can run offline against the committed dataset. Goldens model the observed HTML structure with synthetic content. Future authorized captures need current locale and parser checks. Store listings expose a subset of real offers, and cached prices record the capture time. Checkout inventory seeded by this workflow is synthetic. [Development guide](../development.md#catalog-snapshot)
