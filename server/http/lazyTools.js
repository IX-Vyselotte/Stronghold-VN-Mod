// Forge build tools are optional for playing: load each API only after its route is requested.
import { sendJson } from './common.js';

/**
 * @param {{ prefix: string, load: () => Promise<Function>, options?: object }} config
 * @returns {(req: any, res: any, parts: { rawPath: string, query: string }) => Promise<boolean>}
 */
export function createLazyToolRoutes({ prefix, load, options = {} }) {
  let pending;
  const handler = () => {
    if (!pending) {
      pending = Promise.resolve().then(load).then((create) => create(options)).catch((error) => {
        if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
        options.log?.warn?.(`[forge] ${prefix} unavailable: ${error.message}`);
        return (req, res) => {
          sendJson(req, res, 503, {
            ok: false,
            code: 'FORGE_UNAVAILABLE',
            error: 'This Forge is unavailable because its source dependencies are incomplete. Restore the missing module and restart the server.',
            detail: error.message,
          });
          return true;
        };
      });
    }
    return pending;
  };
  return async (req, res, parts) => {
    if (parts.rawPath !== prefix && !parts.rawPath.startsWith(`${prefix}/`)) return false;
    return (await handler())(req, res, parts);
  };
}
