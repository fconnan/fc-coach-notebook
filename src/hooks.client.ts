import { dev } from '$app/environment';
import type { HandleClientError } from '@sveltejs/kit';

export const handleError: HandleClientError = ({ error, message }) => {
  console.error(error);
  if (!dev) return { message };
  return { message: error instanceof Error ? error.message : message };
};
