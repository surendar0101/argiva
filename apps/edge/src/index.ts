import { handleRequest, type SiteEnv } from './coming-soon';

export default {
  fetch(request: Request, env: SiteEnv): Promise<Response> {
    return handleRequest(request, env);
  },
};
