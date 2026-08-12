import environmentsConfig from '../config/environments.json';

export interface ResolvedEnvironment {
  /** Name of the resolved environment, or 'custom' when BASE_URL overrides everything. */
  name: string;
  baseUrl: string;
  /** Where the base URL came from, useful for diagnostics and README examples. */
  source: 'BASE_URL' | 'TEST_ENV' | 'config-default';
}

interface EnvironmentsConfig {
  defaultEnvironment: string;
  environments: Record<string, string>;
}

const config = environmentsConfig as EnvironmentsConfig;

/**
 * Resolves the base URL to run tests against.
 *
 * Precedence (highest to lowest):
 * 1. BASE_URL      - explicit override, used verbatim.
 * 2. TEST_ENV       - environment name from the command line / CI env var,
 *                      looked up in config/environments.json.
 * 3. defaultEnvironment from config/environments.json.
 * 4. "production"   - hardcoded fallback if the config file has no default.
 *
 * Unknown TEST_ENV values fail fast instead of silently falling back,
 * so a typo never results in tests quietly running against the wrong environment.
 */
export function resolveEnvironment(env: NodeJS.ProcessEnv = process.env): ResolvedEnvironment {
  const explicitBaseUrl = env.BASE_URL?.trim();
  if (explicitBaseUrl) {
    return { name: 'custom', baseUrl: normalizeBaseUrl(explicitBaseUrl), source: 'BASE_URL' };
  }

  const requestedEnv = env.TEST_ENV?.trim();
  if (requestedEnv) {
    const baseUrl = config.environments[requestedEnv];
    if (!baseUrl) {
      const known = Object.keys(config.environments).join(', ');
      throw new Error(
        `Unknown TEST_ENV "${requestedEnv}". Valid values are: ${known}. ` +
          `You can also bypass named environments entirely with BASE_URL.`,
      );
    }
    return { name: requestedEnv, baseUrl: normalizeBaseUrl(baseUrl), source: 'TEST_ENV' };
  }

  const defaultEnv = config.defaultEnvironment || 'production';
  const baseUrl = config.environments[defaultEnv];
  if (!baseUrl) {
    throw new Error(
      `config/environments.json declares defaultEnvironment "${defaultEnv}" but no matching URL exists ` +
        `in "environments". Fix the config file.`,
    );
  }
  return { name: defaultEnv, baseUrl: normalizeBaseUrl(baseUrl), source: 'config-default' };
}

/** Ensures the base URL ends with a trailing slash, so relative URL joining is predictable. */
function normalizeBaseUrl(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}
