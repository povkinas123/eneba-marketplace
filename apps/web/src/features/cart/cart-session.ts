import "server-only";

export type CartSession = {
  profileId: string;
  authorization: string;
};

export function resolveCartSession(): Promise<CartSession | null> {
  // Auth will supply a verified profile and its API credential here.
  return Promise.resolve(null);
}
