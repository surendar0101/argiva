import { forwardRequest, type EdgeEnv } from './forward';

export default {
  fetch(request: Request, env: EdgeEnv): Promise<Response> {
    return forwardRequest(request, env);
  },
};
