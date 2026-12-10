// Validate Supabase access tokens against the Auth user endpoint.
// This avoids trusting decoded JWT claims or exposing a service-role key.
import { createSupabaseRepository } from './supabase-repository.mjs';

export function createSupabaseAuthenticator({ url, publishableKey } = {}) {
  if (!url || !publishableKey) throw new Error('Supabase URL and publishable key are required');
  const base = url.replace(/\/$/, '');
  return async function authenticate(authorization) {
    if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return null;
    const accessToken = authorization.slice(7).trim();
    if (!accessToken || accessToken.length > 16_384) return null;
    try {
      const response = await fetch(base + '/auth/v1/user', {
        headers: { apikey: publishableKey, authorization: 'Bearer ' + accessToken, accept: 'application/json' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) return null;
      const user = await response.json();
      if (typeof user.id !== 'string' || !user.id) return null;
      return {
        userId: user.id,
        repository: createSupabaseRepository({ url: base, publishableKey, accessToken }),
      };
    } catch { return null; }
  };
}
