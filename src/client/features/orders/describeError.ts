import { ApiError } from '@client/lib/api';

/** User-facing wording for a failed orders request. */
export function describeError(error: unknown): { title: string; detail: string } {
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_QUERY') {
      return {
        title: 'This view could not be loaded',
        detail:
          error.issues.map((issue) => `${issue.param}: ${issue.message}`).join(' · ') ||
          error.message,
      };
    }
    if (error.code === 'NETWORK_ERROR') {
      return { title: 'You appear to be offline', detail: error.message };
    }
    return { title: 'Orders could not be loaded', detail: error.message };
  }
  return { title: 'Orders could not be loaded', detail: 'An unexpected error occurred.' };
}
