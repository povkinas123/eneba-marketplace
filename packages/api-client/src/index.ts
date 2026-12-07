import createClient, { type ClientOptions } from 'openapi-fetch';

import type { paths } from './schema.generated';

export type { components, operations, paths } from './schema.generated';

export function createApiClient(options: ClientOptions) {
  return createClient<paths>(options);
}
