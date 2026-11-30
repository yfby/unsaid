import { handleRewrite } from '../server/app';

export const maxDuration = 30;

export function POST(request: Request): Promise<Response> {
  return handleRewrite(request);
}

export function OPTIONS(request: Request): Promise<Response> {
  return handleRewrite(request);
}
